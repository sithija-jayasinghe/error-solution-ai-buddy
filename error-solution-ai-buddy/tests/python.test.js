import { describe, it } from 'node:test';
import assert from 'node:assert';
import { ErrorListener } from '../cli/error-listener.js';
import { pythonExplanations } from '../cli/languages/python-explanations.js';
import { OutputAnalyzer } from '../cli/output-analyzer.js';

const analyze = text => new ErrorListener().analyzeError(text);

const traceback = (last, file = '/app/main.py') =>
  `Traceback (most recent call last):\n  File "${file}", line 7, in <module>\n    run()\n${last}\n`;

describe('Python explanations', () => {
  const explain = last => analyze(traceback(last)).localExplanation;

  it('gives the install name of a missing package', () => {
    assert.match(explain("ModuleNotFoundError: No module named 'cv2'").example, /pip install opencv-python/);
    assert.match(explain("ModuleNotFoundError: No module named 'requests.auth'").example, /pip install requests\n/);
  });

  it('picks the explanation that fits the message', () => {
    assert.match(explain("TypeError: 'NoneType' object is not subscriptable").what, /None/);
    assert.match(explain('TypeError: can only concatenate str (not "int") to str').what, /wrong type/);
    assert.match(explain('json.decoder.JSONDecodeError: Expecting value: line 1 column 1 (char 0)').what, /JSON/);
  });

  it('has none for errors it does not know', () => {
    assert.strictEqual(explain('MyCustomError: boom'), null);
  });

  it('is complete for every known error', () => {
    for (const [type, messages] of Object.entries(pythonExplanations)) {
      assert.ok(messages.default, type);
      for (const entry of Object.values(messages)) {
        const explanation = typeof entry === 'function' ? entry({ errorMessage: '' }) : entry;
        for (const field of ['what', 'why', 'fix', 'example']) assert.ok(explanation[field], type + ' ' + field);
      }
    }
  });
});

describe('Python detection', () => {
  it('reads the type, message, file and line', () => {
    const result = analyze(traceback("KeyError: 'id'"));
    assert.strictEqual(result.language, 'python');
    assert.ok(result.isError);
    assert.strictEqual(result.errorType, 'KeyError');
    assert.strictEqual(result.errorMessage, "'id'");
    assert.strictEqual(result.file, '/app/main.py');
    assert.strictEqual(result.line, '7');
  });

  it('is not mistaken for JavaScript when the names match', () => {
    assert.strictEqual(analyze(traceback("TypeError: 'NoneType' object is not callable")).language, 'python');
    const js = "TypeError: x is not a function\n    at main (/app/a.js:1:2)\n";
    assert.strictEqual(analyze(js).language, 'javascript');
  });

  it('uses the final error of a chain', () => {
    const text = traceback("KeyError: 'id'")
      + '\nDuring handling of the above exception, another exception occurred:\n\n'
      + traceback('ValueError: bad user');
    assert.strictEqual(analyze(text).errorType, 'ValueError');
  });

  it('points at your code instead of a library', () => {
    const text = 'Traceback (most recent call last):\n  File "/app/main.py", line 3, in <module>\n    get()\n'
      + '  File "/venv/lib/python3.13/site-packages/requests/api.py", line 73, in get\n    x()\n'
      + 'requests.exceptions.ConnectionError: refused\n';
    const result = analyze(text);
    assert.strictEqual(result.errorType, 'ConnectionError');
    assert.deepStrictEqual([result.file, result.line], ['/app/main.py', '3']);
  });

  it('handles syntax errors, which have no traceback header', () => {
    const result = analyze('  File "app.py", line 2\n    if x\n        ^\nSyntaxError: expected \':\'\n');
    assert.deepStrictEqual([result.language, result.errorType, result.line], ['python', 'SyntaxError', '2']);
  });

  it('handles pytest failures', () => {
    const result = analyze('    def test_add():\n>       assert add(1, 1) == 3\nE       AssertionError: assert 2 == 3\n\ntests/test_add.py:5: AssertionError\n');
    assert.deepStrictEqual([result.errorType, result.file, result.line], ['AssertionError', 'tests/test_add.py', '5']);
  });

  it('handles a missing script', () => {
    const result = analyze("/usr/bin/python3: can't open file '/app/nope.py': [Errno 2] No such file or directory\n");
    assert.deepStrictEqual([result.errorType, result.file], ['FileNotFoundError', '/app/nope.py']);
  });

  it('is explained while a server is still running', () => {
    const output = new OutputAnalyzer(new ErrorListener());
    output.add('stderr', traceback("KeyError: 'id'"));
    assert.strictEqual(output.findError({ failed: false }).analysis.errorType, 'KeyError');
  });
});
