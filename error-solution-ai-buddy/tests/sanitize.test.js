import { describe, it } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, writeFileSync, readFileSync, statSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { redactSecrets, sanitizeError } from '../backend/src/services/sanitize.js';
import { HistoryService } from '../backend/src/services/history-service.js';

// All values are made up. The token shapes are built from parts so that
// secret scanners don't flag this file.
const fake = (prefix, length = 36) => prefix + 'x1'.repeat(length / 2);

describe('redactSecrets()', () => {
  for (const [name, text, secret] of [
    ['key=value', 'DB_PASSWORD=hunter2', 'hunter2'],
    ['quoted value with spaces', 'password: "two words"', 'words'],
    ['JSON', '{"api_key": "abc123"}', 'abc123'],
    ['URL credentials', 'connect postgres://admin:hunter2@db.local/app', 'hunter2'],
    ['bearer token', 'Authorization: Bearer abcdefgh12345678', 'abcdefgh12345678'],
    ['command-line flag', 'mytool --password hunter2 run', 'hunter2'],
    ['GitHub token', `push failed for ${fake('ghp_')}`, fake('ghp_')],
    ['npm token', `using ${fake('npm_')}`, fake('npm_')],
  ]) {
    it(`removes: ${name}`, () => {
      const result = redactSecrets(text);
      assert.ok(!result.includes(secret), result);
      assert.match(result, /\[REDACTED\]/);
    });
  }

  it('leaves ordinary errors alone', () => {
    for (const text of [
      "SyntaxError: Unexpected token: '}'",
      'SyntaxError: Unexpected token } in JSON at position 4',
      'connect ECONNREFUSED 127.0.0.1:5432',
      'at main (/Users/me/app.js:1:2)',
      'GET http://localhost:3000/a@b failed',
    ]) assert.strictEqual(redactSecrets(text), text);
  });

  it('passes through values that are not text', () => {
    assert.strictEqual(redactSecrets(null), null);
    assert.strictEqual(redactSecrets(5), 5);
  });
});

describe('sanitizeError()', () => {
  it('also removes paths and limits the length', () => {
    assert.strictEqual(sanitizeError('at /Users/me/app.js:1:2'), 'at [path]:1:2');
    assert.match(sanitizeError('x'.repeat(50), 10), /^x{10}\n\.\.\. \(truncated\)$/);
  });
});

describe('HistoryService shared by several runs', () => {
  it('keeps errors saved by another run since this one started', () => {
    const dir = mkdtempSync(join(tmpdir(), 'errbuddy-test-'));
    try {
      const file = join(dir, 'history.json');
      const server = new HistoryService(file);
      new HistoryService(file).saveError({ errorType: 'FromOtherRun' }, null);
      server.saveError({ errorType: 'FromServer' }, null);
      const { errors } = JSON.parse(readFileSync(file, 'utf-8'));
      assert.deepStrictEqual(errors.map(e => [e.id, e.errorType]), [[1, 'FromOtherRun'], [2, 'FromServer']]);
      assert.deepStrictEqual(readdirSync(dir), ['history.json']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('HistoryService secrets', () => {
  it('redacts new and old entries and keeps the file private', () => {
    const dir = mkdtempSync(join(tmpdir(), 'errbuddy-test-'));
    try {
      const file = join(dir, 'history.json');
      writeFileSync(file, JSON.stringify({ nextId: 2, errors: [{ id: 1, errorFull: 'password=old-secret', helpful: null }] }));
      const history = new HistoryService(file);
      history.saveError({ fullText: 'token=new-secret' }, { fix: 'use password=other-secret' }, 'run --token cmd-secret');
      const saved = readFileSync(file, 'utf-8');
      assert.doesNotMatch(saved, /(old|new|other|cmd)-secret/);
      assert.deepStrictEqual(history.data.errors.map(e => e.id), [1, 2]);
      if (process.platform !== 'win32') assert.strictEqual(statSync(file).mode & 0o777, 0o600);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
