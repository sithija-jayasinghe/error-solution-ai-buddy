import { describe, it } from 'node:test';
import assert from 'node:assert';
import { typescriptExplanations } from '../cli/languages/typescript-explanations.js';
import { ErrorListener } from '../cli/error-listener.js';

const analyze = text => new ErrorListener().analyzeError(text);

describe('TypeScript detection', () => {
  const expected = { language: 'typescript', errorType: 'TS2322', file: 'src/app.ts', line: '3', column: '7' };
  const pick = ({ language, errorType, file, line, column }) => ({ language, errorType, file, line, column });

  it('reads the plain format used in CI', () => {
    const result = analyze("src/app.ts(3,7): error TS2322: Type 'string' is not assignable to type 'number'.\n");
    assert.deepStrictEqual(pick(result), expected);
    assert.strictEqual(result.errorMessage, "Type 'string' is not assignable to type 'number'.");
    assert.ok(result.isError);
  });

  it('reads the format used in terminals', () => {
    const text = "src/app.ts:3:7 - error TS2322: Type 'string' is not assignable to type 'number'.\n\n3 const a: number = 'x';\n        ~\n\nFound 1 error in src/app.ts:3\n";
    assert.deepStrictEqual(pick(analyze(text)), expected);
  });

  it('starts with the first of several errors', () => {
    const result = analyze("a.ts(1,1): error TS2304: Cannot find name 'x'.\nb.ts(2,2): error TS2322: Type.\n");
    assert.deepStrictEqual([result.file, result.errorType], ['a.ts', 'TS2304']);
  });

  it('reads configuration errors, which have no file', () => {
    const result = analyze("error TS18003: No inputs were found in config file 'tsconfig.json'.\n");
    assert.deepStrictEqual([result.errorType, result.file], ['TS18003', null]);
  });

  it('is not confused with JavaScript or C#', () => {
    assert.strictEqual(analyze("node_modules/x/index.d.ts(1,1): error TS1005: ';' expected.\n").language, 'typescript');
    assert.strictEqual(analyze("App.cs(3,7): error CS0103: The name 'x' does not exist\n").language, 'csharp');
  });
});

describe('TypeScript explanations', () => {
  const missing = module =>
    analyze("a.ts(1,1): error TS2307: Cannot find module '" + module + "' or its corresponding type declarations.").localExplanation;

  it('suggests installing a package, but not a file', () => {
    assert.match(missing('express').example, /npm install express\n.*@types\/express /);
    assert.match(missing('@scope/tool/part').example, /npm install @scope\/tool\n.*@types\/scope__tool /);
    assert.doesNotMatch(missing('./utils').example, /npm install/);
  });

  it('is complete for every known code', () => {
    for (const [code, { default: entry }] of Object.entries(typescriptExplanations)) {
      const explanation = typeof entry === 'function' ? entry({ errorMessage: '' }) : entry;
      for (const field of ['what', 'why', 'fix', 'example']) assert.ok(explanation[field], code + ' ' + field);
    }
  });
});
