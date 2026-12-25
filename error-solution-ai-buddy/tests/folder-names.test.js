import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readCodeContext } from '../cli/code-context.js';
import { ErrorListener } from '../cli/error-listener.js';

// Node.js prints the path of an ES module as a URL, where a space is "%20"
const FOLDERS = ['plain', 'my app', 'app (1)', '(shop)', 'caf\u00e9', '100% done', 'a#b'];
const PROGRAMS = {
  'an ES module': ['main.mjs', 'const user = undefined;\n\nuser.name;\n'],
  'a CommonJS file': ['main.cjs', 'const user = undefined;\n\nuser.name;\n'],
  'a function': ['main.mjs', 'const user = undefined;\nfunction show() {\n  user.name;\n}\nshow();\n'],
  'a syntax error in an ES module': ['main.mjs', 'const user = 1;\n\nuser user;\n'],
  'a syntax error in a CommonJS file': ['main.cjs', 'const user = 1;\n\nuser user;\n'],
};

describe('real Node.js errors in folders with unusual names', () => {
  let root;
  beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'folder-names-'))); });
  afterEach(() => { rmSync(root, { recursive: true, force: true }); });

  for (const [kind, [name, source]] of Object.entries(PROGRAMS)) {
    it(`finds the code of ${kind}`, () => {
      for (const folderName of FOLDERS) {
        const folder = join(root, folderName);
        mkdirSync(folder);
        writeFileSync(join(folder, name), source);
        const { stderr } = spawnSync(process.execPath, [join(folder, name)], { encoding: 'utf8' });

        const analysis = new ErrorListener().analyzeError(stderr);
        assert.strictEqual(analysis.file, join(folder, name), stderr);
        assert.strictEqual(analysis.line, '3', stderr);
        assert.match(readCodeContext(analysis, folder)?.text ?? 'no code', /^> 3 \| /m);
      }
    });
  }
});

describe('unusual stack frames', () => {
  const locate = frame => new ErrorListener().analyzeError(`TypeError: x is not a function\n    at ${frame}\n`).file;

  it('reads a file name with brackets after a method with brackets', () => {
    assert.strictEqual(locate('Object.show [as render] (/app/(shop)/page.js:3:5)'), '/app/(shop)/page.js');
  });

  it('keeps a file URL that is not a valid path as it is', () => {
    assert.strictEqual(locate('main (file:///app/100%.js:3:5)'), '/app/100%.js');
  });

  it('ignores code run with eval()', () => {
    assert.strictEqual(locate('eval (eval at main (/app/a.js:1:2), <anonymous>:1:1)\n    at main (/app/a.js:3:5)'), '/app/a.js');
  });
});
