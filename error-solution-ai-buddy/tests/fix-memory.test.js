import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatFix } from '../cli/history-view.js';
import { FixMemory, savesFixes } from '../cli/fix-memory.js';

const CLI = fileURLToPath(new URL('../cli/index.js', import.meta.url));
const DAY = 24 * 60 * 60 * 1000;
let root, folder, home;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'fix-memory-')));
  folder = join(root, 'my app');
  home = join(root, 'home');
  mkdirSync(folder);
  mkdirSync(home);
});
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

const write = (name, text) => writeFileSync(join(folder, name), text);
const pendingFile = () => join(home, '.errbuddy', 'pending-fixes.json');
const saved = () => JSON.parse(readFileSync(join(home, '.errbuddy', 'history.json'), 'utf-8')).errors;

function run(args = [process.execPath, 'main.js'], { env = {}, cwd = folder } = {}) {
  return spawnSync(process.execPath, [CLI, '--offline', ...args], {
    cwd, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, ERRBUDDY_SAVE_FIXES: '', FORCE_COLOR: '0', ...env },
  });
}

describe('saving what fixed an error', () => {
  it('saves the changed lines of every file in the error, and deletes the copies', () => {
    write('load.js', 'module.exports = data => {\n  return data.name;\n};\n');
    write('main.js', "const load = require('./load.js');\nconst data = undefined;\nload(data);\n");
    run();
    assert.ok(existsSync(pendingFile()));

    write('main.js', "const load = require('./load.js');\nconst data = { name: 'a' };\nload(data);\n");
    run();
    assert.deepStrictEqual(saved()[0].fix, {
      folder, files: [{ path: 'main.js', changes: ['-const data = undefined;', "+const data = { name: 'a' };"] }],
    });
    assert.ok(!existsSync(pendingFile()));
  });

  it('compares with the last failing version', () => {
    write('main.js', 'null.a;\n');
    run();
    write('main.js', 'const tried = 1;\nnull.a;\n');
    run();
    write('main.js', 'const tried = 1;\n');
    run();
    assert.deepStrictEqual(saved().map(e => e.fix?.files[0].changes), [undefined, ['-null.a;']]);
  });

  it('waits for the same command in the same folder', () => {
    write('main.js', 'null.a;\n');
    run();
    write('main.js', '1;\n');
    run([process.execPath, '-e', '1']);
    run([process.execPath, 'main.js'], { cwd: (mkdirSync(join(root, 'b')), writeFileSync(join(root, 'b', 'main.js'), ''), join(root, 'b')) });
    assert.strictEqual(saved()[0].fix, undefined);
    run();
    assert.ok(saved()[0].fix);
  });

  it('saves nothing when no code changed', () => {
    write('main.js', "if (!require('fs').existsSync('ready')) null.a;\n");
    run();
    write('ready', '');
    run();
    assert.strictEqual(saved()[0].fix, undefined);
    assert.ok(!existsSync(pendingFile()));
  });

  it('keeps secrets and hidden files out, and the copies private', () => {
    write('.secret.js', 'module.exports = () => null.a;\n');
    write('main.js', "const password = 'hunter2hunter2';\nrequire('./.secret.js')();\n");
    run();
    const copies = readFileSync(pendingFile(), 'utf-8');
    assert.deepStrictEqual(JSON.parse(copies)[0].files.map(f => f.path), ['main.js']);
    assert.doesNotMatch(copies, /hunter2/);
    if (process.platform !== 'win32') assert.strictEqual(statSync(pendingFile()).mode & 0o777, 0o600);

    write('main.js', "const password = 'correcthorse';\n");
    run();
    assert.doesNotMatch(JSON.stringify(saved()), /hunter2|correcthorse/);
    assert.deepStrictEqual(saved()[0].fix.files[0].changes, ["-require('./.secret.js')();"]);
  });

  it('can be turned off, which also deletes the copies', () => {
    write('main.js', 'null.a;\n');
    run();
    run(undefined, { env: { ERRBUDDY_SAVE_FIXES: 'off' } });
    assert.ok(!existsSync(pendingFile()));
    write('main.js', '1;\n');
    run();
    assert.ok(saved().every(e => !e.fix));
    assert.deepStrictEqual(['off', 'OFF', '0', 'false', 'no', '', undefined, 'on'].map(v => savesFixes({ ERRBUDDY_SAVE_FIXES: v })),
      [false, false, false, false, false, true, true, true]);
  });
});

describe('showing what fixed an error', () => {
  const failAndFix = () => {
    write('main.js', 'function show(user) {\n  return user.name;\n}\nshow();\n');
    run();
    write('main.js', 'function show(user) {\n  return user?.name;\n}\nshow();\n');
    run();
  };

  it('appears when the error comes back', () => {
    failAndFix();
    write('main.js', '\n\nfunction other(user) { return user.name; }\nother();\n');
    const { stdout } = run();
    assert.match(stdout, /What you changed when you fixed it:\n   main\.js\n     - return user\.name;\n     \+ return user\?\.name;\n/);
    assert.match(stdout, /history --id 1/);
    assert.match(run(['history', '--id', '1']).stdout, /Changed when it was fixed: \n   main\.js/);
  });

  it('is hidden when turned off, also for fixes saved earlier', () => {
    failAndFix();
    write('main.js', 'undefined.name;\n');
    const off = { env: { ERRBUDDY_SAVE_FIXES: 'off' } };
    const { stdout } = run(undefined, off);
    assert.match(stdout, /You've seen this before/);
    assert.doesNotMatch(stdout, /What you changed/);
    assert.doesNotMatch(run(['history', '--id', '1'], off).stdout, /Changed when it was fixed/);
    assert.match(run(['history', '--id', '1']).stdout, /Changed when it was fixed/);
  });

  it('names the project when it was fixed in another one', () => {
    failAndFix();
    const cwd = join(root, 'other');
    mkdirSync(cwd);
    writeFileSync(join(cwd, 'main.js'), 'undefined.name;\n');
    assert.match(run(undefined, { cwd }).stdout, /   my app\/main\.js\n/);
  });

  it('leaves out control characters', () => {
    const text = formatFix({ folder: '/a', files: [{ path: 'a.js', changes: ['+  a\x1b[2Jb'] }] }, '/a');
    assert.ok(text.includes('+ a[2Jb'), text);
  });
});

describe('FixMemory', () => {
  it('forgets copies after a week', () => {
    const memory = new FixMemory(join(home, 'pending.json'));
    memory.remember({ id: 1, key: 'k', command: 'c', files: [{ path: 'a.js', lines: ['a'] }] }, folder);
    assert.strictEqual(memory.load(Date.now() + 6 * DAY).length, 1);
    assert.strictEqual(memory.load(Date.now() + 8 * DAY).length, 0);
  });

  it('survives a damaged file', () => {
    writeFileSync(join(home, 'pending.json'), '{"not": "a list"');
    assert.deepStrictEqual(new FixMemory(join(home, 'pending.json')).resolve('c', folder), []);
  });
});
