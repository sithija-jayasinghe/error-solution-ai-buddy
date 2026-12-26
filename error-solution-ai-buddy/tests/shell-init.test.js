import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initScript, isValidName, SHELLS } from '../cli/shell-init.js';

const CLI = fileURLToPath(new URL('../cli/index.js', import.meta.url));
const available = shell => process.platform !== 'win32' && spawnSync(shell, ['-c', 'exit 0']).status === 0;

// Do what an interactive shell does when a command finishes
const finish = {
  zsh: (cmd, code) => `__errbuddy_preexec ${cmd}; (exit ${code}); __errbuddy_precmd`,
  bash: (cmd, code) => `history -s ${cmd}; (exit ${code}); __errbuddy_prompt`,
};
const setup = { zsh: '', bash: 'set -o history; history -s old; __errbuddy_prompt' };

for (const shell of SHELLS) {
  describe(`${shell} setup`, { skip: !available(shell) && `${shell} is not installed` }, () => {
    let home;
    before(() => {
      home = mkdtempSync(join(tmpdir(), 'errbuddy-test-'));
      writeFileSync(join(home, 'error-solution-ai-buddy'), `#!/bin/sh\nexec "${process.execPath}" "${CLI}" --offline "$@"\n`, { mode: 0o755 });
    });
    after(() => rmSync(home, { recursive: true, force: true }));

    const run = (code, input = '') => {
      const flags = shell === 'zsh' ? ['-f'] : ['--norc', '--noprofile'];
      const result = spawnSync(shell, [...flags, '-c', `${initScript(shell)}\n${setup[shell]}\n${code}`], {
        input, encoding: 'utf-8', cwd: home,
        env: { ...process.env, HOME: home, PATH: home + delimiter + process.env.PATH },
      });
      return result.stdout + result.stderr;
    };

    it('has nothing to explain at first', () => {
      assert.match(run('why'), /no failed command to explain yet/);
    });

    it('runs the failed command again after a yes', () => {
      const output = run(`${finish[shell](`'echo ran >> log; echo "fatal: odd" >&2; false'`, 1)}\nwhy`, 'y\n');
      assert.match(output, /runs the command again[\s\S]*fatal: odd[\s\S]*Error Detected/);
      assert.strictEqual(readFileSync(join(home, 'log'), 'utf-8'), 'ran\n');
    });

    it('runs nothing without a yes', () => {
      const output = run(`${finish[shell](`'touch should-not-exist'`, 1)}\nwhy`, '\n');
      assert.match(output, /Not run/);
      assert.ok(!existsSync(join(home, 'should-not-exist')));
    });

    it('explains a missing command without running anything', () => {
      const output = run(`${finish[shell](`'no-such-tool --x'`, 127)}\nwhy`);
      assert.match(output, /cannot find a command called/);
      assert.doesNotMatch(output, /Run it\?/);
    });

    it('ignores Ctrl+C, its own name, and commands that work now', () => {
      const show = 'echo "[$__errbuddy_failed]"';
      assert.match(run(`${finish[shell]('sleep', 130)}\n${show}`), /\[\]/);
      assert.match(run(`${finish[shell]('make', 2)}\n${finish[shell]('why', 1)}\n${finish[shell]('ls', 0)}\n${show}`), /\[make\]/);
      assert.match(run(`${finish[shell]('make', 2)}\n${finish[shell]('make', 0)}\n${show}`), /\[\]/);
    });

    it('saves what fixed an explained command, once it works', () => {
      writeFileSync(join(home, 'app.js'), 'null.name;\n');
      const command = `'node "app.js"'`;
      const output = run([
        finish[shell](command, 1), 'why',
        `echo '"fixed";' > app.js`,
        finish[shell](command, 0), 'echo "[$__errbuddy_explained]"',
        // Saved in the background, so wait for it
        'for i in $(seq 50); do grep -q \'"fix"\' .errbuddy/history.json && break; sleep 0.1; done',
      ].join('\n'), 'y\n');
      assert.match(output, /\[\]/);
      const { errors } = JSON.parse(readFileSync(join(home, '.errbuddy', 'history.json'), 'utf-8'));
      assert.deepStrictEqual(errors.at(-1).fix?.files, [{ path: 'app.js', changes: ['-null.name;', '+"fixed";'] }], output);
    });

    it('keeps the exit code for the rest of the prompt', () => {
      assert.match(run(`${finish[shell]('make', 3)}; echo "code $?"`), /code 3/);
    });
  });
}

describe('init command', () => {
  const init = (...args) => spawnSync(process.execPath, [CLI, 'init', ...args], { encoding: 'utf-8', env: { ...process.env, SHELL: '/bin/zsh' } });

  it('prints the setup line, or the code for a shell', () => {
    assert.match(init().stdout, /~\/\.zshrc[\s\S]*eval "\$\(error-solution-ai-buddy init zsh\)"/);
    assert.match(init('bash').stdout, /PROMPT_COMMAND/);
    assert.match(init('zsh', '--name', 'huh').stdout, /^huh\(\) \{/m);
  });

  it('rejects unknown shells and unsafe names', () => {
    for (const args of [['tcsh'], ['zsh', '--name', 'a; rm x']]) {
      const result = init(...args);
      assert.strictEqual(result.status, 1);
      assert.strictEqual(result.stdout, '');
    }
    assert.ok(!isValidName('$(x)'));
  });
});
