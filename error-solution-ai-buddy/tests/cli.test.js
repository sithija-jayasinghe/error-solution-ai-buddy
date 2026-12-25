/**
 * End-to-end tests: run the real CLI around small programs
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../cli/index.js', import.meta.url));
const NODE = process.execPath;
const BOX = /Quick Explanation|Error Detected/;

let home;

function start(args, homeDir = home, input = null) {
  // A temporary home folder keeps the tests out of the real history file
  const child = spawn(NODE, [CLI, '--offline', ...args], {
    env: { ...process.env, HOME: homeDir, USERPROFILE: homeDir },
    stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  });
  if (input !== null) child.stdin.end(input);
  const run = { child, stdout: '', stderr: '' };
  child.stdout.on('data', d => { run.stdout += d; });
  child.stderr.on('data', d => { run.stderr += d; });
  run.done = new Promise(resolve => child.on('close', (code, signal) => resolve({ ...run, code, signal })));
  return run;
}

const run = (...args) => start(args).done;

function script(name, code) {
  const file = join(home, name);
  writeFileSync(file, code);
  return file;
}

async function waitFor(check, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > deadline) return false;
    await new Promise(r => setTimeout(r, 50));
  }
  return true;
}

describe('CLI', { concurrency: true }, () => {
  before(() => { home = mkdtempSync(join(tmpdir(), 'errbuddy-test-')); });
  after(() => { rmSync(home, { recursive: true, force: true }); });

  describe('arguments', () => {
    it('keeps quotes, spaces and shell characters intact', async () => {
      const args = ["it's", 'a b', '$HOME', '*.js', '"x"', '(y)', 'a;b', 'c && d', ''];
      const result = await run(NODE, '-e', 'console.log(JSON.stringify(process.argv.slice(1)))', '--', ...args);
      assert.deepStrictEqual(JSON.parse(result.stdout), args);
      assert.strictEqual(result.code, 0);
    });

    it('still runs a whole command line given as one argument', async () => {
      const result = await run('echo one && echo two');
      assert.match(result.stdout, /one\s+two/);
    });

    it('accepts variables before the command', async () => {
      const result = await run('GREETING=a=b', NODE, '-e', 'console.log(process.env.GREETING)');
      assert.strictEqual(result.stdout.trim(), 'a=b');
    });

    it('reports a missing command with exit code 127', async () => {
      const result = await run('no-such-command-here', 'x');
      assert.match(result.stderr, /Failed to run command: no-such-command-here/);
      assert.strictEqual(result.code, 127);
    });
  });

  describe('when to explain', () => {
    it('explains errors printed on stdout', async () => {
      const file = script('tsc.js', 'console.log("src/a.ts(1,7): error TS2322: Type string is not assignable to type number."); process.exitCode = 2;');
      const result = await run(NODE, file);
      assert.match(result.stdout, BOX);
      assert.strictEqual(result.code, 2);
    });

    it('stays quiet when a successful command mentions errors', async () => {
      const file = script('ok.js', 'console.error("0 errors, build ok"); console.log("failed: 0");');
      const result = await run(NODE, file);
      assert.doesNotMatch(result.stdout, BOX);
      assert.strictEqual(result.code, 0);
    });

    it('stays quiet when a command fails without an error message', async () => {
      const result = await run(NODE, '-e', 'process.exit(1)');
      assert.doesNotMatch(result.stdout, BOX);
      assert.strictEqual(result.code, 1);
    });

    it('explains a logged stack trace even when the exit code is 0', async () => {
      const result = await run(NODE, '-e', 'console.error(new TypeError("x is not a function"))');
      assert.match(result.stdout, /Quick Explanation/);
      assert.strictEqual(result.code, 0);
    });

    it('explains a crash once', async () => {
      const result = await run(NODE, script('crash.js', 'null.x'));
      assert.strictEqual(result.stdout.match(/Quick Explanation/g)?.length, 1);
      assert.strictEqual(result.code, 1);
    });
  });

  describe('piped input', () => {
    const pipe = input => start([], home, input).done;

    it('shows the text and explains its error', async () => {
      const text = "Traceback (most recent call last):\n  File \"app.py\", line 3, in <module>\nKeyError: 'id'\n";
      const result = await pipe(text);
      assert.ok(result.stdout.startsWith(text));
      assert.match(result.stdout, /Quick Explanation[\s\S]*KeyError[\s\S]*app\.py:3/);
      assert.strictEqual(result.code, 0);
    });

    it('explains an error it does not recognize', async () => {
      assert.match((await pipe('step 1 ok\nfatal: something odd happened\n')).stdout, BOX);
    });

    it('says so when there is no error', async () => {
      for (const text of ['Compiled with 0 errors\nfailed: 0\n', '']) {
        const result = await pipe(text);
        assert.strictEqual(result.stdout, text);
        assert.match(result.stderr, /No error found/);
      }
    });

    it('saves the command the input came from', async () => {
      const ownHome = mkdtempSync(join(home, 'from-command-'));
      await start(['--from-command', 'make all'], ownHome, 'fatal: odd\n').done;
      const { errors } = JSON.parse(readFileSync(join(ownHome, '.errbuddy', 'history.json'), 'utf-8'));
      assert.deepStrictEqual(errors.map(e => e.command), ['make all']);
    });

    it('still gives a command its own input', async () => {
      const result = await start([NODE, '-e', 'process.stdin.pipe(process.stdout)'], home, 'TypeError: x\n').done;
      assert.strictEqual(result.stdout, 'TypeError: x\n');
    });
  });

  describe('long-running commands', () => {
    it('explains an error while the command is still running, once', async () => {
      const file = script('server.js', `
        const oops = () => { try { null.x } catch (err) { console.error(err) } };
        oops();
        setTimeout(oops, 2000);
        setInterval(() => {}, 1000);
        process.on('SIGTERM', () => process.exit(0));
      `);
      const server = start([NODE, file]);
      const explained = await waitFor(() => /Quick Explanation/.test(server.stdout));
      const stillRunning = server.child.exitCode === null;
      await waitFor(() => server.stderr.match(/^TypeError/gm)?.length === 2);
      await new Promise(r => setTimeout(r, 1500));
      server.child.kill('SIGTERM');
      const result = await server.done;
      assert.ok(explained && stillRunning, 'explained before exit');
      assert.strictEqual(result.stdout.match(/Quick Explanation/g).length, 1);
    });

    it('lets the command shut down cleanly and keeps its exit code', { skip: process.platform === 'win32' }, async () => {
      const file = script('graceful.js', `
        process.on('SIGINT', () => { console.log('cleaned up'); process.exit(7); });
        setInterval(() => {}, 1000);
        console.log('ready');
      `);
      const server = start([NODE, file]);
      await waitFor(() => /ready/.test(server.stdout));
      server.child.kill('SIGINT');
      const result = await server.done;
      assert.match(result.stdout, /cleaned up/);
      assert.strictEqual(result.code, 7);
    });

    it('does not report success when the command is killed', { skip: process.platform === 'win32' }, async () => {
      const result = await run(NODE, '-e', 'process.kill(process.pid, "SIGKILL")');
      assert.strictEqual(result.code, 137);
    });
  });

  it('keeps secrets out of the history file', async () => {
    // Its own home folder: the other tests run at the same time
    const ownHome = mkdtempSync(join(home, 'secrets-'));
    const crash = script('secret.js', 'throw new TypeError("login failed: password=fake-value-123")');
    await start([NODE, crash, '--token', 'fake-token-456'], ownHome).done;
    const file = join(ownHome, '.errbuddy', 'history.json');
    assert.ok(existsSync(file));
    const saved = readFileSync(file, 'utf-8');
    assert.match(saved, /secret\.js/);
    assert.doesNotMatch(saved, /fake-value-123|fake-token-456/);
  });
});
