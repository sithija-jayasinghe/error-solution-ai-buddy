import { describe, it } from 'node:test';
import assert from 'node:assert';
import { ErrorListener } from '../cli/error-listener.js';

const analyze = text => new ErrorListener().analyzeError(text);

describe('command not found', () => {
  for (const [name, text] of [
    ['zsh', 'zsh: command not found: foo\n'],
    ['bash', 'bash: foo: command not found\n'],
    ['a bash script', './run.sh: line 3: x\n/bin/bash: line 3: foo: command not found\n'],
    ['sh', 'sh: foo: command not found\n'],
    ['dash', '/bin/sh: 1: foo: not found\n'],
    ['cmd.exe', "'foo' is not recognized as an internal or external command,\noperable program or batch file.\n"],
    ['PowerShell', "foo : The term 'foo' is not recognized as the name of a cmdlet, function, script file\n"],
  ]) {
    it(`is recognized from ${name}`, () => {
      const result = analyze(text);
      assert.deepStrictEqual([result.language, result.isError, result.errorMessage], ['shell', true, 'foo']);
      assert.ok(result.localExplanation.what.includes('"foo"'));
    });
  }

  it('suggests the right next step', () => {
    assert.match(analyze('zsh: command not found: python\n').localExplanation.fix, /python3/);
    assert.match(analyze('sh: vite: command not found\n').localExplanation.example, /npm install\nnpx vite/);
  });

  it('does not take over errors from programs', () => {
    assert.strictEqual(analyze('TypeError: x is not a function\n    at a (/a.js:1:2)\n').language, 'javascript');
    assert.strictEqual(analyze('fatal: repository not found\n').language, 'unknown');
  });
});
