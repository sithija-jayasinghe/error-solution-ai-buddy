import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HistoryService } from '../backend/src/services/history-service.js';

const CLI = fileURLToPath(new URL('../cli/index.js', import.meta.url));

let home;
let service;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'errbuddy-test-'));
  mkdirSync(join(home, '.errbuddy'));
  service = new HistoryService(join(home, '.errbuddy', 'history.json'));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe('findSame()', () => {
  const refused = port => ({ language: 'javascript', errorType: 'Error', errorMessage: `connect ECONNREFUSED 127.0.0.1:${port}` });

  it('ignores numbers but not the rest of the message', () => {
    service.saveError(refused(5432), null);
    assert.strictEqual(service.findSame(refused(5433)).length, 1);
    assert.strictEqual(service.findSame({ ...refused(5432), errorMessage: 'other' }).length, 0);
    assert.strictEqual(service.findSame({ ...refused(5432), language: 'java' }).length, 0);
  });

  it('matches errors with a redacted secret', () => {
    const error = { language: 'python', errorType: 'ValueError', errorMessage: 'bad password=fake-1' };
    service.saveError(error, null);
    assert.strictEqual(service.findSame(error).length, 1);
  });

  it('compares the error line when the type is unknown', () => {
    service.saveError({ language: 'unknown', fullText: 'step 1\nfatal: no repo\n' }, null);
    assert.strictEqual(service.findSame({ language: 'unknown', fullText: 'step 2\nfatal: no repo\n' }).length, 1);
    assert.strictEqual(service.findSame({ language: 'unknown', fullText: 'fatal: no remote\n' }).length, 0);
  });
});

describe("You've seen this before", () => {
  const pipe = input => spawnSync(process.execPath, [CLI, '--offline'], {
    input, encoding: 'utf-8', env: { ...process.env, HOME: home, USERPROFILE: home },
  }).stdout;
  const traceback = last => `Traceback (most recent call last):\n  File "app.py", line 3, in <module>\n${last}\n`;

  it('appears from the second time on', () => {
    assert.doesNotMatch(pipe(traceback("KeyError: 'id'")), /seen this before/);
    assert.match(pipe(traceback("KeyError: 'id'")), /seen this before: once, last just now[\s\S]*history --id 1/);
    assert.match(pipe(traceback("KeyError: 'id'")), /seen this before: 2 times[\s\S]*history --id 2/);
    assert.doesNotMatch(pipe(traceback("KeyError: 'name'")), /seen this before/);
  });

  it('reuses a saved explanation when there is no other', () => {
    service.saveError({ language: 'python', errorType: 'BillingError', errorMessage: 'card declined' },
      { what: 'Saved what.', why: 'Saved why.', fix: 'Saved fix.' }, 'python app.py');
    const output = pipe(traceback('BillingError: card declined'));
    for (const text of ['Saved what.', 'Saved why.', 'Saved fix.']) assert.ok(output.includes(text), text);
  });
});
