import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeEntry, timeAgo } from '../cli/history-view.js';
import { HistoryService } from '../backend/src/services/history-service.js';

const CLI = fileURLToPath(new URL('../cli/index.js', import.meta.url));

describe('timeAgo()', () => {
  const now = Date.parse('2026-01-10T12:00:00Z');
  for (const [timestamp, expected] of [
    ['2026-01-10T11:59:30Z', 'just now'],
    ['2026-01-10T11:59:00Z', '1 minute ago'],
    ['2026-01-10T09:00:00Z', '3 hours ago'],
    ['2026-01-08T11:00:00Z', '2 days ago'],
    ['2024-12-01T00:00:00Z', '1 year ago'],
  ]) it(expected, () => assert.strictEqual(timeAgo(timestamp, now), expected));
});

describe('describeEntry()', () => {
  it('uses the type and message, or the first line about the error', () => {
    assert.strictEqual(describeEntry({ errorType: 'KeyError', errorMessage: "'id'" }), "KeyError: 'id'");
    assert.strictEqual(describeEntry({ errorType: 'boom', errorMessage: 'boom' }), 'boom');
    assert.strictEqual(describeEntry({ errorFull: 'step 1\n  fatal: no repo\n' }), 'fatal: no repo');
    assert.strictEqual(describeEntry({}), 'Unknown error');
  });
});

describe('history command', () => {
  let home;
  const history = (...args) => {
    const result = spawnSync(process.execPath, [CLI, 'history', ...args], {
      encoding: 'utf-8',
      env: { ...process.env, HOME: home, USERPROFILE: home, NO_COLOR: '1', FORCE_COLOR: '0' },
    });
    return { ...result, all: result.stdout + result.stderr };
  };

  before(() => {
    home = mkdtempSync(join(tmpdir(), 'errbuddy-test-'));
    mkdirSync(join(home, '.errbuddy'));
    const service = new HistoryService(join(home, '.errbuddy', 'history.json'));
    service.saveError({ language: 'python', errorType: 'KeyError', errorMessage: "'id'", file: 'app.py', line: '3' }, { what: 'No such key.', fix: 'Use get().' }, 'python app.py');
    service.saveError({ language: 'javascript', errorType: 'TypeError', errorMessage: 'x is not a function' }, null, 'npm test');
    service.saveError({ language: 'python', errorType: 'KeyError', errorMessage: "'name'" }, null, 'python other.py');
  });
  after(() => rmSync(home, { recursive: true, force: true }));

  it('lists the newest errors first', () => {
    assert.match(history().stdout, /#3[\s\S]*#2[\s\S]*#1/);
    assert.doesNotMatch(history('-n', '1').stdout, /#2/);
  });

  it('searches messages and commands', () => {
    const { stdout } = history('npm', 'test');
    assert.match(stdout, /#2/);
    assert.doesNotMatch(stdout, /#[13]\b/);
    assert.match(history('nothing-like-this').stdout, /No saved errors contain/);
  });

  it('opens one error', () => {
    const { stdout } = history('--id', '1');
    for (const text of ["KeyError: 'id'", 'app.py:3', 'No such key.', 'Use get().']) assert.ok(stdout.includes(text), text);
  });

  it('counts the most common errors', () => {
    assert.match(history('--stats').stdout, /3 saved errors[\s\S]*2 {2}KeyError[\s\S]*2 {2}Python/);
  });

  it('explains wrong options', () => {
    for (const args of [['--id', '99'], ['-n', '0'], ['-n', 'x']]) {
      const result = history(...args);
      assert.strictEqual(result.status, 1);
      assert.match(result.stderr, /❌/);
    }
  });
});
