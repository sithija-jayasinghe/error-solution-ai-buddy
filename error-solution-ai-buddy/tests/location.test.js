import { describe, it } from 'node:test';
import assert from 'node:assert';
import { join, resolve } from 'node:path';
import { ErrorListener } from '../cli/error-listener.js';
import { Formatter } from '../cli/formatter.js';

const locate = text => {
  const { file, line } = new ErrorListener().analyzeError(text);
  return [file, line];
};

describe('JavaScript locations', () => {
  for (const [name, frame] of [
    ['a named function', '    at main (/app/a.js:3:5)'],
    ['an anonymous function', '    at /app/a.js:3:5'],
    ['an ES module', '    at async file:///app/a.js:3:5'],
    ['a method', '    at Object.<anonymous> (/app/a.js:3:5)'],
  ]) {
    it(`reads ${name}`, () => {
      assert.deepStrictEqual(locate(`TypeError: x is not a function\n${frame}\n`), ['/app/a.js', '3']);
    });
  }

  it('skips Node.js and package code', () => {
    const text = 'TypeError: x is not a function\n    at node:internal/x:1:1\n    at y (/app/node_modules/y/i.js:2:2)\n    at main (/app/my file.js:3:5)\n';
    assert.deepStrictEqual(locate(text), ['/app/my file.js', '3']);
  });

  it('reads the line above a syntax error', () => {
    const text = '/app/a.js:3\nconst = 1\n      ^\n\nSyntaxError: Unexpected token \'=\'\n    at wrapSafe (node:internal/modules/cjs/loader:1464:18)\n';
    assert.deepStrictEqual(locate(text), ['/app/a.js', '3']);
  });

  it('leaves the location empty when there is none', () => {
    assert.deepStrictEqual(locate('TypeError: x is not a function\n'), [null, null]);
  });
});

describe('formatLocation()', () => {
  const formatter = new Formatter();

  it('shortens files in the current folder only', () => {
    assert.strictEqual(formatter.formatLocation({ file: resolve('src/a.js'), line: '3' }), `${join('src', 'a.js')}:3`);
    const outside = resolve('..', 'other', 'a.js');
    assert.strictEqual(formatter.formatLocation({ file: outside, line: null }), outside);
    assert.strictEqual(formatter.formatLocation({ file: 'App.java', line: '5' }), 'App.java:5');
  });
});
