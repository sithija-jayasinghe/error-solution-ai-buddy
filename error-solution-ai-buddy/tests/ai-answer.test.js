/**
 * What is printed when an AI answers: the real CLI with a stand-in for Ollama
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CLI = fileURLToPath(new URL('../cli/index.js', import.meta.url));
const KNOWN = 'null.name';                          // has a built-in explanation
const UNKNOWN = 'throw new RangeError("too far")';  // has none

let home;

function run(code, reply) {
  // Loaded before the CLI, so no real Ollama is needed or used
  const standIn = join(home, `stand-in-${Math.random()}.mjs`);
  writeFileSync(standIn, `globalThis.fetch = async url => String(url).endsWith('/api/tags')
    ? Response.json({ models: [{ name: 'any' }] })
    : Response.json(${JSON.stringify(reply)});`);
  const child = spawn(process.execPath, ['--import', pathToFileURL(standIn).href, CLI, process.execPath, '-e', code], {
    env: { ...process.env, HOME: home, USERPROFILE: home, ERRBUDDY_PROVIDER: 'ollama' },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  let output = '';
  child.stdout.on('data', data => { output += data; });
  return new Promise(resolve => child.on('close', () => resolve(output)));
}

describe('with an AI', { concurrency: true }, () => {
  before(() => { home = mkdtempSync(join(tmpdir(), 'errbuddy-ai-')); });
  after(() => { rmSync(home, { recursive: true, force: true }); });

  const answer = { response: 'WHAT: ai-what\nWHY: ai-why\nFIX: ai-fix' };

  it('shows the built-in explanation first, then the AI answer', async () => {
    const output = await run(KNOWN, answer);
    const builtIn = output.indexOf('Quick Explanation');
    const ai = output.indexOf('ai-what');
    assert.ok(builtIn !== -1 && ai > builtIn, output);
    assert.match(output, /can be wrong/);
    assert.doesNotMatch(output, /Offline mode/);
  });

  it('shows only the AI answer when there is no built-in explanation', async () => {
    const output = await run(UNKNOWN, answer);
    assert.match(output, /ai-what/);
    assert.doesNotMatch(output, /Quick Explanation|Error Detected/);
  });

  it('does not repeat the built-in explanation when the AI fails', async () => {
    const output = await run(KNOWN, { error: 'model broke' });
    assert.match(output, /AI explanation failed/);
    assert.match(output, /model broke/);
    assert.strictEqual(output.split('Quick Explanation').length, 2, output);
  });

  it('still shows help when the AI fails and there is no built-in explanation', async () => {
    assert.match(await run(UNKNOWN, { error: 'model broke' }), /Error Detected/);
  });
});
