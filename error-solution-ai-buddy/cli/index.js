#!/usr/bin/env node

/**
 * Error Solution AI Buddy - CLI Entry Point
 * 
 * This is the main entry point for the CLI tool.
 * It wraps commands (node, npm, java, dotnet) and intercepts errors.
 * 
 * Usage: error-solution-ai-buddy <command> [args]
 * Example: error-solution-ai-buddy node app.js
 *          error-solution-ai-buddy npm start
 *          error-solution-ai-buddy java MyApp
 *          error-solution-ai-buddy dotnet run
 */

import { Command } from 'commander';
import { spawn } from 'child_process';
import { ErrorListener } from './error-listener.js';
import { Formatter } from './formatter.js';
import { AIService } from '../backend/src/ai/ollama-service.js';
import { GeminiService, GEMINI_DEFAULT_MODEL, GEMINI_KEY_URL } from '../backend/src/ai/gemini-service.js';
import { HistoryService } from '../backend/src/services/history-service.js';
import chalk from 'chalk';
import { createRequire } from 'module';

const { version } = createRequire(import.meta.url)('../package.json');

const program = new Command();

const PROVIDERS = ['ollama', 'gemini'];

// Configuration
const CONFIG = {
  aiEnabled: true,
  ollamaModel: 'qwen2.5:0.5b',  // Small model that works on low-RAM systems
  ollamaUrl: 'http://localhost:11434',
  provider: process.env.ERRBUDDY_PROVIDER || 'ollama',  // 'ollama' (local) or 'gemini' (cloud)
  showSpinner: true,
  maxErrorLength: 2000,  // Truncate very long errors
};

program
  .name('error-solution-ai-buddy')
  .description('AI-powered error explanations directly in your terminal')
  .version(version)
  .enablePositionalOptions()
  .passThroughOptions()
  .argument('<command>', 'Command to run (node, npm, java, dotnet, etc.)')
  .argument('[args...]', 'Arguments to pass to the command')
  .option('--no-ai', 'Disable AI explanations (show errors only)')
  .option('--provider <name>', `AI provider: ollama (local, default) or gemini (cloud, needs GEMINI_API_KEY)`)
  .option('--model <model>', `Model to use (default: qwen2.5:0.5b for Ollama, ${GEMINI_DEFAULT_MODEL} for Gemini)`)
  .option('--offline', 'Force offline mode (pattern matching only)')
  .action(async (command, args, options) => {
    await runCommand(command, args, options);
  });

// Help command with examples
program
  .command('examples')
  .description('Show usage examples')
  .action(() => {
    console.log(chalk.cyan('\n📚 Error Buddy Examples:\n'));
    console.log('  ' + chalk.green('error-solution-ai-buddy node app.js'));
    console.log('  ' + chalk.gray('→ Run Node.js app and explain any errors\n'));
    console.log('  ' + chalk.green('error-solution-ai-buddy npm start'));
    console.log('  ' + chalk.gray('→ Run npm script with error explanations\n'));
    console.log('  ' + chalk.green('error-solution-ai-buddy java MyClass'));
    console.log('  ' + chalk.gray('→ Run Java program with error explanations\n'));
    console.log('  ' + chalk.green('error-solution-ai-buddy dotnet run'));
    console.log('  ' + chalk.gray('→ Run .NET project with error explanations\n'));
    console.log('  ' + chalk.green('error-solution-ai-buddy --provider gemini node app.js'));
    console.log('  ' + chalk.gray('→ Use Gemini in the cloud instead of a local model (needs GEMINI_API_KEY)\n'));
    console.log('  ' + chalk.green('error-solution-ai-buddy --no-ai node app.js'));
    console.log('  ' + chalk.gray('→ Run without AI (pattern matching only)\n'));
  });

// Config command
program
  .command('config')
  .description('Show current configuration')
  .action(() => {
    console.log(chalk.cyan('\n⚙️  Current Configuration:\n'));
    const provider = CONFIG.provider.toLowerCase();
    console.log(`  AI Enabled:    ${CONFIG.aiEnabled ? chalk.green('Yes') : chalk.red('No')}`);
    console.log(`  Provider:      ${chalk.yellow(provider)}${process.env.ERRBUDDY_PROVIDER ? chalk.gray(' (from ERRBUDDY_PROVIDER)') : ''}`);
    if (provider === 'gemini') {
      console.log(`  Gemini Model:  ${chalk.yellow(GEMINI_DEFAULT_MODEL)}`);
      console.log(`  API Key:       ${process.env.GEMINI_API_KEY ? chalk.green('set (GEMINI_API_KEY)') : chalk.red('not set - create one at ' + GEMINI_KEY_URL)}`);
    } else {
      console.log(`  Ollama Model:  ${chalk.yellow(CONFIG.ollamaModel)}`);
      console.log(`  Ollama URL:    ${chalk.gray(CONFIG.ollamaUrl)}`);
    }
    console.log('');
  });

/**
 * Sanitize error text before sending to AI
 * 
 * WHY: Privacy protection - we don't want to leak:
 * - File paths (might contain project names, usernames)
 * - Environment variables
 * - API keys that might appear in errors
 */
function sanitizeError(errorText) {
  let sanitized = errorText;
  
  // Remove Windows-style absolute paths (C:\Users\...)
  sanitized = sanitized.replace(/[A-Za-z]:\\(?:[^\\/:*?"<>|\r\n]+\\)*/g, '[path]\\');
  
  // Remove Unix-style absolute paths (/home/user/...)
  sanitized = sanitized.replace(/\/(?:home|Users|var|usr|opt)\/[^\s:]+/g, '[path]');
  
  // Remove common secret patterns
  sanitized = sanitized.replace(/(?:api[_-]?key|secret|password|token)\s*[:=]\s*['"]?[^'"\s]+['"]?/gi, '[REDACTED]');
  
  // Truncate if too long
  if (sanitized.length > CONFIG.maxErrorLength) {
    sanitized = sanitized.substring(0, CONFIG.maxErrorLength) + '\n... (truncated)';
  }
  
  return sanitized;
}

/**
 * Main function that runs the wrapped command
 * 
 * WHY we use spawn() instead of exec():
 * - spawn() streams output in real-time (better UX)
 * - exec() buffers everything (user waits too long)
 */
async function runCommand(command, args, options) {
  const formatter = new Formatter();
  const errorListener = new ErrorListener();
  const history = new HistoryService();

  const provider = (options.provider || CONFIG.provider).toLowerCase();
  if (!PROVIDERS.includes(provider)) {
    console.error(chalk.red(`❌ Unknown provider "${provider}". Use one of: ${PROVIDERS.join(', ')}`));
    process.exit(1);
  }
  const aiService = createAIService(provider, options.model);

  // Check if the AI provider is available (non-blocking)
  let aiAvailable = false;
  if (!options.offline && options.ai !== false) {
    aiAvailable = await aiService.checkConnection();
    if (!aiAvailable) {
      printSetupHelp(provider, options.model);
    }
  }

  // Spawn the child process
  // stdio: ['inherit', 'pipe', 'pipe'] means:
  // - stdin: inherited (user can type input)
  // - stdout: piped (we capture and forward it)
  // - stderr: piped (we capture, analyze, then forward it)
  // 
  // We join command + args into a single shell string to avoid Node.js 24+
  // DEP0190 warning ("Passing args to a child process with shell option true
  // can lead to security vulnerabilities"). This is safe here because the
  // user controls the input (they typed the command themselves).
  const fullCommand = [command, ...args].join(' ');
  const child = spawn(fullCommand, [], {
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: true,  // Required for Windows compatibility
    env: { ...process.env, FORCE_COLOR: '1' }  // Preserve colors
  });

  let stderrBuffer = '';
  let errorDetected = false;

  // Forward stdout immediately (no delay)
  child.stdout.on('data', (data) => {
    process.stdout.write(data);
  });

  // Capture and analyze stderr
  child.stderr.on('data', (data) => {
    const text = data.toString();
    
    // Always show the original error first
    process.stderr.write(data);
    
    // Buffer stderr for analysis
    stderrBuffer += text;
    
    // Check if this looks like an error
    if (errorListener.detectError(text)) {
      errorDetected = true;
    }
  });

  // When process ends, analyze collected errors
  child.on('close', async (exitCode) => {
    if (errorDetected && stderrBuffer.trim()) {
      // Analyze the error
      const analysis = errorListener.analyzeError(stderrBuffer);
      
      if (analysis.isError) {
        console.log(''); // Blank line for readability
        
        // Try AI explanation if available
        if (aiAvailable && options.ai !== false) {
          const explanation = await explainWithAI(stderrBuffer, analysis, aiService, formatter);
          try { history.saveError({ ...analysis, fullText: stderrBuffer }, explanation, `${command} ${args.join(' ')}`); } catch {}
        } else {
          // Fall back to pattern-based explanation
          formatter.printPatternExplanation(analysis);
          try { history.saveError({ ...analysis, fullText: stderrBuffer }, analysis.localExplanation, `${command} ${args.join(' ')}`); } catch {}
        }
      }
    }
    
    // Exit with the same code as the child process
    process.exit(exitCode);
  });

  // Handle spawn errors (command not found, etc.)
  child.on('error', (err) => {
    console.error(chalk.red(`\n❌ Failed to run command: ${command}`));
    console.error(chalk.gray(`   ${err.message}`));
    
    if (err.code === 'ENOENT') {
      console.error(chalk.yellow(`\n💡 Tip: Make sure "${command}" is installed and in your PATH.`));
    }
    
    process.exit(1);
  });
}

/**
 * Create the AI service for the chosen provider
 */
function createAIService(provider, model) {
  if (provider === 'gemini') {
    return new GeminiService({ model: model || GEMINI_DEFAULT_MODEL });
  }
  return new AIService(CONFIG.ollamaUrl, model || CONFIG.ollamaModel);
}

/**
 * Tell the user how to turn on AI explanations for their provider
 */
function printSetupHelp(provider, model) {
  if (provider === 'gemini') {
    console.log(chalk.yellow('⚠️  GEMINI_API_KEY is not set. Using pattern matching only.'));
    console.log(chalk.gray('   To use Gemini (free key, explanations are generated in the cloud):'));
    console.log(chalk.gray(`     1. Create a key:  ${GEMINI_KEY_URL}`));
    console.log(chalk.gray('     2. Set it:        export GEMINI_API_KEY="your-key"\n'));
    return;
  }
  console.log(chalk.yellow('⚠️  Ollama not detected. Using pattern matching only.'));
  console.log(chalk.gray('   For AI explanations (free, runs locally):'));
  console.log(chalk.gray('     1. Install Ollama:   https://ollama.com/download'));
  console.log(chalk.gray(`     2. Download a model: ollama pull ${model || CONFIG.ollamaModel}`));
  console.log(chalk.gray('     3. Start it:         ollama serve'));
  console.log(chalk.gray('   No room for a local model? Use the cloud instead: error-solution-ai-buddy --provider gemini ...\n'));
}

/**
 * Get AI explanation for an error
 */
async function explainWithAI(errorText, analysis, aiService, formatter) {
  const ora = (await import('ora')).default;
  const spinner = ora({
    text: `Asking ${aiService.name || 'AI'} for an explanation...`,
    color: 'cyan'
  }).start();

  try {
    // Sanitize the error before sending to AI
    const sanitizedError = sanitizeError(errorText);
    
    const explanation = await aiService.explainError(sanitizedError, analysis.language);
    spinner.stop();
    
    formatter.printAIExplanation(explanation);
    return explanation;
  } catch (err) {
    spinner.stop();
    console.log(chalk.yellow('⚠️  AI explanation failed. Showing pattern-based help:'));
    if (err && err.message) console.log(chalk.gray(`   ${err.message}`));
    formatter.printPatternExplanation(analysis);
    return analysis.localExplanation;
  }
}

// Run the CLI
program.parse();
