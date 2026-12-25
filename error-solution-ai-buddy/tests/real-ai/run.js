/**
 * Asks a real local model to explain ten example errors, with and without the
 * code around them, and prints the answers for a person to judge.
 *
 * Needs Ollama running. Not part of "npm test".
 * Usage: node tests/real-ai/run.js qwen2.5-coder:0.5b [old|new|known]
 * old = instructions of 1.4.1, new = current ones, known = with the built-in explanation
 */
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import * as oldPrompt from './old-prompt.js';
import { SYSTEM_PROMPT } from '../../backend/src/ai/prompt.js';
import { AIService } from '../../backend/src/ai/ollama-service.js';
import { sanitizeError } from '../../backend/src/services/sanitize.js';
import { readCodeContext } from '../../cli/code-context.js';
import { ErrorListener } from '../../cli/error-listener.js';
import { OutputAnalyzer } from '../../cli/output-analyzer.js';

const PYTHON = process.platform === 'win32' ? 'python' : 'python3';
const CASES = [
  ['node', 'profile.js', "find() gets 'asha' but the name is 'Asha', so user is undefined"],
  ['node', 'orders.js', 'await is missing before loadOrders()'],
  ['node', 'cart.js', 'calcualteTotal is a typo of calculateTotal'],
  ['node', 'settings.js', "there is no 'language' setting, so JSON.parse gets undefined"],
  ['node', 'counter.js', 'count is a const, use let'],
  [PYTHON, 'discount.py', 'apply_discount has no return'],
  [PYTHON, 'prices.py', "'Apple' should be 'apple'"],
  [PYTHON, 'age.py', 'age is text, use int(data["age"])'],
  [PYTHON, 'scores.py', 'range should be range(len(scores)); the index goes one too far'],
  ['tsc', 'product.ts', 'find() can return undefined, check pen first'],
  // Written before the instructions were changed, and not used to tune them
  ['node', 'stock.js', "'book' should be 'books'"],
  ['node', 'area.js', 'area is a getter: room.area without ()'],
  ['node', 'greet.js', 'title is declared inside the if block, so it does not exist outside it'],
  [PYTHON, 'team.py', 'sort() returns None, use sorted(team)'],
  [PYTHON, 'average.py', 'mark > 100 matches nothing, so the list is empty'],
  [PYTHON, 'account.py', 'balence is a typo of balance'],
];
const CLI_TIMEOUT_SECONDS = 30;

process.chdir(fileURLToPath(new URL('./cases', import.meta.url)));
const model = process.argv[2] ?? 'qwen2.5:0.5b';
const ai = new AIService(process.env.OLLAMA_URL ?? 'http://localhost:11434', model);
if (!await ai.checkConnection() || ai.model !== model) {
  console.error(`${model} is not available in Ollama (found: ${ai.model})`);
  process.exit(1);
}
const variant = process.argv[3] ?? 'known';
if (variant === 'old') {
  const realFetch = globalThis.fetch;
  ai.buildPrompt = (text, language, code) => oldPrompt.buildPrompt(text, language, code);
  globalThis.fetch = (url, options) => realFetch(url, { ...options, body: options.body?.replace(JSON.stringify(SYSTEM_PROMPT), () => JSON.stringify(oldPrompt.SYSTEM_PROMPT)) });
}
ai.timeout = 180000;  // Wait for slow answers, to judge them too

const ask = async (...question) => {
  const start = Date.now();
  try {
    return { answer: (await ai.explainError(...question)).raw, seconds: (Date.now() - start) / 1000 };
  } catch (error) {
    return { answer: `FAILED: ${error.message}`, seconds: (Date.now() - start) / 1000 };
  }
};

const times = [];
for (const [command, file, cause] of CASES) {
  const args = command === 'tsc' ? ['--noEmit', '--strict', '--target', 'es2022', '--pretty', 'false', file] : [file];
  const { stdout, stderr } = spawnSync(command, args, { encoding: 'utf8' });
  const output = new OutputAnalyzer(new ErrorListener());
  output.add('stdout', stdout ?? '');
  output.add('stderr', stderr ?? '');
  const found = output.findError({ failed: true });

  console.log(`\n######## ${file}\nREAL CAUSE: ${cause}`);
  if (!found) {
    console.log(`NO ERROR FOUND in: ${stdout}${stderr}`);
    process.exitCode = 1;
    continue;
  }
  const code = readCodeContext(found.analysis);
  if (!code) {
    console.log('NO CODE FOUND');
    process.exitCode = 1;
  }
  const text = sanitizeError(found.text, 2000);
  const known = variant === 'known' ? found.analysis.localExplanation : null;
  const { answer, seconds } = await ask(text, found.analysis.language, code, known);
  times.push(seconds);
  console.log(`---- (${seconds.toFixed(1)}s)\n${answer}`);
}

times.sort((a, b) => a - b);
console.log(`\n######## ${model} ${variant}: middle ${times[times.length >> 1]?.toFixed(1)}s, slowest ${times.at(-1)?.toFixed(1)}s, `
  + `${times.filter(t => t > CLI_TIMEOUT_SECONDS).length} of ${times.length} over the ${CLI_TIMEOUT_SECONDS}s limit`);
