import { describe, it } from 'node:test';
import assert from 'node:assert';
import { ErrorListener } from '../cli/error-listener.js';
import { OutputAnalyzer, extractErrorSection } from '../cli/output-analyzer.js';

const analyzer = (streams) => {
  const output = new OutputAnalyzer(new ErrorListener());
  for (const [stream, text] of streams) output.add(stream, text);
  return output;
};

describe('OutputAnalyzer', () => {
  it('prefers the real cause on stdout over npm noise on stderr', () => {
    const found = analyzer([
      ['stdout', 'TypeError: x is not a function\n    at a.js:1:2\n'],
      ['stderr', 'npm error Lifecycle script `test` failed with error:\nnpm error code 1\n'],
    ]).findError({ failed: true });
    assert.strictEqual(found.analysis.errorType, 'TypeError');
  });

  it('recognizes coloured errors', () => {
    const found = analyzer([['stderr', '\x1b[31mReferenceError\x1b[39m: y is not defined\n']]).findError({ failed: true });
    assert.strictEqual(found.analysis.errorType, 'ReferenceError');
    assert.doesNotMatch(found.text, /\x1b/);
  });

  it('needs a stack trace, not a timestamp, while the command is healthy', () => {
    assert.strictEqual(analyzer([['stderr', 'started at 10:20:30, 0 errors\n']]).findError({ failed: false }), null);
  });

  for (const [name, text] of [
    ['Java', 'Exception in thread "main" java.lang.NullPointerException: x\n\tat App.main(App.java:5)\n'],
    ['C#', 'Unhandled exception. System.NullReferenceException: x\n   at App.Main() in /src/App.cs:line 5\n'],
    ['Next.js', ' ⨯ Error: boom\n    at Page (app/page.tsx:5:3)\n'],
  ]) {
    it(`recognizes a ${name} stack trace`, () => {
      assert.ok(analyzer([['stderr', text]]).findError({ failed: false }));
    });
  }
});

describe('extractErrorSection()', () => {
  it('finds an error after pages of progress output', () => {
    const text = 'compiling module\n'.repeat(500) + 'src/a.ts(1,7): error TS2322: bad type\n';
    const section = extractErrorSection(text);
    assert.match(section, /TS2322/);
    assert.ok(section.length <= 2000);
  });

  it('keeps the start and the end of a very long error', () => {
    const section = extractErrorSection('Error: first\n' + 'detail\n'.repeat(1000) + 'summary line');
    assert.match(section, /^Error: first/);
    assert.match(section, /summary line$/);
    assert.ok(section.length <= 2000);
  });
});
