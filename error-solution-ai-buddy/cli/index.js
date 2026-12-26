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
import { StringDecoder } from 'string_decoder';
import { ErrorListener } from './error-listener.js';
import { readCodeContext, shouldShowCode } from './code-context.js';
import { copyFiles, FixMemory, savesFixes } from './fix-memory.js';
import { Formatter } from './formatter.js';
import { OutputAnalyzer, errorSignature } from './output-analyzer.js';
import { formatEntry, formatList, formatSeenBefore, formatStats, savedExplanation } from './history-view.js';
import { initInstructions, initScript, isValidName, SHELLS } from './shell-init.js';
import { spawnCommand, toExitCode } from './run-child.js';
import { AIService } from '../backend/src/ai/ollama-service.js';
import { GeminiService, GEMINI_DEFAULT_MODEL, GEMINI_KEY_URL } from '../backend/src/ai/gemini-service.js';
import { HistoryService, keyOf } from '../backend/src/services/history-service.js';
import { sanitizeError } from '../backend/src/services/sanitize.js';
import chalk from 'chalk';
import { createRequire } from 'module';
import { basename } from 'path';

const { version } = createRequire(import.meta.url)('../package.json');

const program = new Command();

const PROVIDERS = ['ollama', 'gemini'];

// Configuration
const CONFIG = {
  aiEnabled: true,
  ollamaModel: 'qwen2.5-coder:1.5b',  // Smallest model that gave useful answers in our tests
  ollamaUrl: 'http://localhost:11434',
  provider: process.env.ERRBUDDY_PROVIDER || 'ollama',  // 'ollama' (local) or 'gemini' (cloud)
  showSpinner: true,
  maxErrorLength: 2000,  // Truncate very long errors
  liveQuietMs: 1000,     // Explain a running command's error once output pauses this long
  liveMaxWaitMs: 10000,  // ...or after this long, if the output never pauses
  repeatAfterMs: 5 * 60 * 1000,  // Don't explain the same error again within this time
};

program
  .name('error-solution-ai-buddy')
  .description('AI-powered error explanations directly in your terminal')
  .version(version)
  .enablePositionalOptions()
  .passThroughOptions()
  .argument('[command]', 'Command to run (node, npm, python, java, dotnet, etc.)')
  .argument('[args...]', 'Arguments to pass to the command')
  .option('--no-ai', 'Disable AI explanations (show errors only)')
  .option('--provider <name>', `AI provider: ollama (local, default) or gemini (cloud, needs GEMINI_API_KEY)`)
  .option('--model <model>', `Model to use (default: qwen2.5-coder:1.5b for Ollama, ${GEMINI_DEFAULT_MODEL} for Gemini)`)
  .option('--offline', 'Force offline mode (pattern matching only)')
  .option('--code', 'Let a cloud AI see the lines of code around the error (a local AI always does)')
  .option('--no-code', 'Do not show any AI the code around the error')
  .option('--from-command <text>', 'With piped input: the failed command it came from')
  .action(async (command, args, options) => {
    if (command) {
      await runCommand(command, args, options);
    } else if (process.stdin.isTTY) {
      program.help({ error: true });
    } else {
      await explainInput(options);
    }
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
    console.log('  ' + chalk.green('npm run build 2>&1 | error-solution-ai-buddy'));
    console.log('  ' + chalk.gray('→ Explain an error from another command or a log file\n'));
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
    console.log(`  Save fixes:    ${savesFixes() ? chalk.green('Yes') : chalk.red('No')}${chalk.gray(' (ERRBUDDY_SAVE_FIXES)')}`);
    console.log('');
  });

// Shell setup command
program
  .command('init')
  .description('Set up the "why" command, which explains your last failed command')
  .argument('[shell]', `Print the setup code for: ${SHELLS.join(', ')}`)
  .option('--name <name>', 'Use another name instead of "why"', 'why')
  .action((shell, options) => {
    if (!shell) {
      const current = basename(process.env.SHELL ?? '');
      console.log(initInstructions(SHELLS.includes(current) ? current : 'bash', program.name()));
      return;
    }
    // Errors go to stderr: stdout is run by the user's shell
    if (!SHELLS.includes(shell)) {
      console.error(chalk.red(`❌ "${shell}" is not supported. Use one of: ${SHELLS.join(', ')}`));
      process.exitCode = 1;
    } else if (!isValidName(options.name)) {
      console.error(chalk.red('❌ --name can only contain letters, numbers, "-" and "_".'));
      process.exitCode = 1;
    } else {
      console.log(initScript(shell, options.name));
    }
  });

// Used by the "why" command: an explained command works again
program
  .command('mark-fixed', { hidden: true })
  .argument('<command>')
  .action(command => saveFixes(command));

// History command
program
  .command('history')
  .description('List, search or open past errors')
  .argument('[words...]', 'Only errors containing this text')
  .option('-n, --limit <count>', 'How many errors to list', '10')
  .option('--id <number>', 'Show one error with its explanation')
  .option('--stats', 'Show your most common errors')
  .action((words, options) => {
    const history = new HistoryService();
    const fail = (message) => {
      console.error(chalk.red(`❌ ${message}`));
      process.exitCode = 1;
    };

    if (options.stats) {
      console.log(formatStats(history.getStats(), language => new Formatter().formatLanguage(language)));
      return;
    }

    if (options.id !== undefined) {
      const entry = history.getById(Number(options.id));
      if (!entry) return fail(`No saved error with the number ${options.id}.`);
      console.log(formatEntry(entry));
      return;
    }

    const limit = Number(options.limit);
    if (!Number.isInteger(limit) || limit < 1) return fail('--limit must be a whole number above 0.');

    const query = words.join(' ');
    const entries = query ? history.search(query, limit) : history.getRecent(limit);
    if (entries.length === 0) {
      console.log(query ? `No saved errors contain "${query}".` : 'No saved errors yet.');
      return;
    }
    console.log(formatList(entries));
    console.log(chalk.gray(`\nOpen one with: ${program.name()} history --id ${entries[0].id}`));
  });

/**
 * Check the chosen AI provider and return the function that explains an error:
 * it prints the explanation and saves it to the history
 */
async function createExplainer(options) {
  const formatter = new Formatter();
  const history = new HistoryService();
  const fixes = new FixMemory();
  fixes.cleanUp();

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

  return async ({ text, analysis }, command) => {
    console.log(''); // Blank line for readability

    const error = { ...analysis, fullText: text };
    const earlier = history.findSame(error);
    const files = copyFiles(text, analysis);

    let explanation = analysis.localExplanation;
    if (aiAvailable) {
      explanation = await explainWithAI(text, analysis, aiService, formatter, options);
    } else {
      // Without AI or a built-in explanation, one saved earlier is the best help
      explanation ??= savedExplanation(earlier);
      formatter.printPatternExplanation({ ...analysis, localExplanation: explanation });
    }
    if (earlier.length > 0) {
      console.log(chalk.magenta(formatSeenBefore(earlier, program.name())) + '\n');
    }
    try {
      const id = history.saveError(error, explanation, command);
      fixes.remember({ id, key: keyOf(error), command, files });
    } catch {}
  };
}

/**
 * A command works again: save what changed since it failed
 */
function saveFixes(command) {
  if (!savesFixes()) return;
  try {
    const history = new HistoryService();
    for (const { id, fix } of new FixMemory().resolve(command)) history.saveFix(id, fix);
  } catch {}  // Never in the way of the user's command
}

/**
 * Explain an error piped in from another command or a file:
 *   npm run build 2>&1 | error-solution-ai-buddy
 */
async function explainInput(options) {
  const output = new OutputAnalyzer(new ErrorListener());

  // Pass everything on as it arrives, so the other command stays visible
  const decoder = new StringDecoder('utf8');
  for await (const data of process.stdin) {
    process.stdout.write(data);
    output.add('stderr', decoder.write(data));
  }

  // If the command is known to have failed, less certain errors count too
  const command = options.fromCommand ?? null;
  const found = command ? output.findError({ failed: true }) : output.findErrorInInput();
  if (!found) {
    console.error(chalk.gray('No error found in the input.'));
    return;
  }
  const explainError = await createExplainer(options);
  await explainError(found, command);
}

/**
 * Main function that runs the wrapped command
 *
 * WHY we use spawn() instead of exec():
 * - spawn() streams output in real-time (better UX)
 * - exec() buffers everything (user waits too long)
 */
async function runCommand(command, args, options) {
  const output = new OutputAnalyzer(new ErrorListener());
  const explainError = await createExplainer(options);

  // stdio: ['inherit', 'pipe', 'pipe'] means:
  // - stdin: inherited (user can type input)
  // - stdout and stderr: piped (we forward them right away and keep a copy)
  const child = spawnCommand(command, args, {
    stdio: ['inherit', 'pipe', 'pipe'],
    env: { FORCE_COLOR: '1' }  // Preserve colors
  });

  const fullCommand = [command, ...args].join(' ');
  const explainedAt = new Map();   // error signature -> when it was explained
  let explaining = Promise.resolve();  // explanations are printed one at a time
  let quietTimer = null;
  let waitingSince = null;
  let interrupted = false;
  let finished = false;

  const explain = async (found) => {
    const signature = errorSignature(found);
    const last = explainedAt.get(signature);
    if (last !== undefined && Date.now() - last < CONFIG.repeatAfterMs) return;
    explainedAt.set(signature, Date.now());

    await explainError(found, fullCommand);
  };

  // Servers and watchers never exit, so explain their errors while they run,
  // once the output pauses and the whole stack trace has arrived
  const checkWhileRunning = () => {
    waitingSince = null;
    if (finished || interrupted) return;
    const found = output.findError({ failed: false });
    if (!found) return;
    output.reset();
    explaining = explaining.then(() => explain(found));
  };

  const forward = (stream, target) => {
    const decoder = new StringDecoder('utf8');  // characters can be split across chunks
    child[stream].on('data', (data) => {
      // Always show the original output first
      target.write(data);
      output.add(stream, decoder.write(data));

      waitingSince ??= Date.now();
      const wait = Math.min(CONFIG.liveQuietMs, Math.max(0, waitingSince + CONFIG.liveMaxWaitMs - Date.now()));
      clearTimeout(quietTimer);
      quietTimer = setTimeout(checkWhileRunning, wait);
    });
  };
  forward('stdout', process.stdout);
  forward('stderr', process.stderr);

  // Ctrl+C reaches the command too, so let it shut down cleanly and then exit
  // with its code. Outside a terminal the signal must be passed on.
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      if (finished) process.exit(toExitCode(null, signal));
      interrupted = true;
      if (signal === 'SIGTERM' || !process.stdin.isTTY) child.kill(signal);
    });
  }

  // When the command ends, explain what is left
  child.on('close', async (code, signal) => {
    finished = true;
    clearTimeout(quietTimer);
    const exitCode = toExitCode(code, signal);

    if (!interrupted) {
      await explaining;
      const found = output.findError({ failed: exitCode !== 0 });
      // After a live explanation, "npm error Lifecycle script failed" and
      // similar closing lines are not a new error
      const isNew = found && (explainedAt.size === 0 || output.hasStackTrace(found.text));
      if (isNew) await explain(found);
      if (exitCode === 0 && explainedAt.size === 0) saveFixes(fullCommand);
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
    
    // Same codes a shell uses: 127 = not found, 126 = not allowed to run
    process.exit({ ENOENT: 127, EACCES: 126 }[err.code] ?? 1);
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
async function explainWithAI(errorText, analysis, aiService, formatter, options) {
  const name = aiService.name || 'AI';
  // Code leaves this computer only when the user asks for it
  const code = shouldShowCode(options.code, aiService) ? readCodeContext(analysis) : null;
  if (code && !aiService.isLocal) {
    const lines = code.count === 1 ? '1 line' : `${code.count} lines`;
    console.log(chalk.gray(`Sending ${lines} of ${code.file} to ${name}.`));
  }
  // A small model is often wrong, so its answer never replaces the built-in one
  const hasBuiltIn = Boolean(analysis.localExplanation);
  if (hasBuiltIn) formatter.printPatternExplanation(analysis, { offline: false });

  const ora = (await import('ora')).default;
  const spinner = ora({
    text: `Asking ${name} for an explanation...`,
    color: 'cyan'
  }).start();

  try {
    // Sanitize the error before sending to AI
    const sanitizedError = sanitizeError(errorText, CONFIG.maxErrorLength);
    
    const explanation = await aiService.explainError(sanitizedError, analysis.language, code);
    spinner.stop();
    
    formatter.printAIExplanation(explanation);
    return explanation;
  } catch (err) {
    spinner.stop();
    console.log(chalk.yellow('⚠️  AI explanation failed.'));
    if (err && err.message) console.log(chalk.gray(`   ${err.message}`));
    if (!hasBuiltIn) formatter.printGenericHelp(analysis);
    return analysis.localExplanation;
  }
}

// Run the CLI
program.parse();
