import { describe, it } from 'node:test';
import assert from 'node:assert';
import { changedLines } from '../cli/fix-diff.js';
import { ErrorListener, filesInError } from '../cli/error-listener.js';

describe('changedLines()', () => {
  for (const [name, before, after, expected] of [
    ['a changed line', ['a', 'b', 'c'], ['a', 'B', 'c'], ['-b', '+B']],
    ['an added line', ['a', 'c'], ['a', '  b', 'c'], ['+  b']],
    ['a removed line', ['a', 'b', 'c'], ['a', 'c'], ['-b']],
    ['changes in two places', ['a', 'b', 'c', 'd'], ['A', 'b', 'c', 'D'], ['-a', '+A', '-d', '+D']],
    ['repeated lines', ['x', 'x'], ['x', 'x', 'x'], ['+x']],
    ['nothing', ['a'], ['a'], []],
    ['spaces and empty lines only', ['a', 'b'], ['  a', '', 'b '], []],
    ['an empty file', [''], ['a'], ['+a']],
  ]) {
    it(`finds ${name}`, () => assert.deepStrictEqual(changedLines(before, after), expected));
  }

  it('sees indentation when it matters', () => {
    assert.deepStrictEqual(changedLines(['if a:', 'b'], ['if a:', '  b'], { indentation: true }), ['-b', '+  b']);
  });

  it('gives up on a rewrite', () => {
    const lines = (count, text) => Array.from({ length: count }, (_, i) => `${text}${i}`);
    assert.strictEqual(changedLines(lines(7, 'a'), lines(7, 'b')), null);
    assert.strictEqual(changedLines(lines(5000, 'a'), lines(5000, 'b')), null);
  });
});

describe('filesInError()', () => {
  const files = text => filesInError(text, new ErrorListener().analyzeError(text));

  it('lists every file of a JavaScript stack trace once', () => {
    assert.deepStrictEqual(
      files('TypeError: x\n    at a (/app/a.js:1:2)\n    at b (/app/b.js:3:4)\n    at c (/app/a.js:5:6)\n    at node:internal/x:1:1\n'),
      ['/app/a.js', '/app/b.js']);
  });

  it('starts with the failing file of a Python traceback', () => {
    assert.deepStrictEqual(
      files('Traceback (most recent call last):\n  File "main.py", line 2, in <module>\n    run()\n  File "lib.py", line 5, in run\n    x\nNameError: name \'x\' is not defined\n'),
      ['lib.py', 'main.py']);
  });

  it('lists the files of TypeScript errors in both formats', () => {
    assert.deepStrictEqual(files('a.ts(1,2): error TS2322: x\nb.ts(1,2): error TS2322: y\n'), ['a.ts', 'b.ts']);
    assert.deepStrictEqual(files('a.ts:1:2 - error TS2322: x\n\nb.ts:1:2 - error TS2322: y\n'), ['a.ts', 'b.ts']);
  });
});
