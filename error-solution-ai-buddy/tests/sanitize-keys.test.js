import { describe, it } from 'node:test';
import assert from 'node:assert';
import { redactSecrets } from '../backend/src/services/sanitize.js';

describe('redactSecrets() key names', () => {
  for (const text of ['SECRET_KEY = "fake-value"', 'aws_secret_access_key=fake-value', '{"privateKey": "fake-value"}', '--access-key fake-value']) {
    it(text.replace('fake-value', '...'), () => assert.ok(!redactSecrets(text).includes('fake-value')));
  }

  it('leaves other keys alone', () => {
    for (const text of ["KeyError: 'id'", 'primary_key=True', 'key = 5']) assert.strictEqual(redactSecrets(text), text);
  });
});
