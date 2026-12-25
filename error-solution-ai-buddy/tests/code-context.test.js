import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readCodeContext, shouldShowCode } from '../cli/code-context.js';

describe('shouldShowCode()', () => {
  it('is on for local AI and opt-in for the cloud', () => {
    const [local, cloud] = [{ isLocal: true }, { isLocal: false }];
    assert.deepStrictEqual([undefined, true, false].map(choice => shouldShowCode(choice, local)), [true, true, false]);
    assert.deepStrictEqual([undefined, true, false].map(choice => shouldShowCode(choice, cloud)), [false, true, false]);
    assert.strictEqual(shouldShowCode(undefined, {}), false);
  });
});

describe('readCodeContext()', () => {
  let root;
  let project;
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const read = (file, line = 1) => readCodeContext({ file, line }, project);

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'errbuddy-test-'));
    project = join(root, 'project');
    write('project/src/app.js', Array.from({ length: 30 }, (_, i) => `line${i + 1}();`).join('\n'));
    write('outside.js', 'outside();');
    for (const file of ['.env', '.hidden/a.js', 'node_modules/x/a.js', 'notes.txt', 'config.json']) write(`project/${file}`, 'private');
  });
  after(() => rmSync(root, { recursive: true, force: true }));

  it('marks the failing line and takes a few around it', () => {
    const code = read('src/app.js', '10');
    assert.deepStrictEqual([code.file, code.line, code.count], ['src/app.js', 10, 11]);
    assert.match(code.text, /^ {2}5 \| line5\(\);[\s\S]*^> 10 \| line10\(\);[\s\S]*^ {2}15 \| line15\(\);$/m);
    assert.doesNotMatch(code.text, /line4\(|line16\(/);
  });

  it('accepts full paths and lines at the edges', () => {
    assert.strictEqual(read(join(project, 'src/app.js'), 1).count, 6);
    assert.strictEqual(read('src/app.js', 30).count, 6);
  });

  it('reads nothing outside the folder, hidden, installed or not source code', () => {
    for (const file of ['../outside.js', join(root, 'outside.js'), '.env', '.hidden/a.js', 'node_modules/x/a.js', 'notes.txt', 'config.json', 'src']) {
      assert.strictEqual(read(file), null, file);
    }
  });

  it('does not follow a link out of the folder', { skip: process.platform === 'win32' }, () => {
    symlinkSync(join(root, 'outside.js'), join(project, 'link.js'));
    assert.strictEqual(read('link.js'), null);
  });

  it('gives up quietly without a usable place', () => {
    for (const [file, line] of [[null, 1], ['src/app.js', null], ['src/app.js', 0], ['src/app.js', 99], ['gone.js', 1]]) {
      assert.strictEqual(read(file, line), null);
    }
  });

  it('removes secrets and user names, and skips files with a private key', () => {
    write('project/secret.py', 'SECRET_KEY = "fake-value"\nopen("/Users/someone/a.txt")\n' + 'x'.repeat(5000));
    const { text } = read('secret.py');
    assert.doesNotMatch(text, /fake-value|someone/);
    assert.ok(text.includes('open("/Users/[user]/a.txt")'));
    assert.ok(text.length < 400);
    write('project/key.js', '`-----BEGIN PRIVATE KEY-----\nfake\n`;\nboom();');
    assert.strictEqual(read('key.js', 4), null);
  });
});
