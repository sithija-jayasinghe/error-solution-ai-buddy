/**
 * Starting the wrapped command
 *
 * WHY not join everything into one shell string:
 * The user's shell has already removed the quotes, so `node -e "a('b c')"`
 * arrives here as separate arguments. Joining them and handing them to a shell
 * again splits them in the wrong places. cross-spawn passes each argument
 * through untouched, and also handles npm.cmd and friends on Windows.
 */

import spawn from 'cross-spawn';
import { existsSync } from 'fs';
import { constants } from 'os';

export function spawnCommand(command, args, options = {}) {
  const env = { ...process.env, ...options.env };
  const words = [command, ...args];

  // Allow `error-solution-ai-buddy PORT=3000 node app.js`, like a shell does
  while (words.length > 1 && /^[A-Za-z_]\w*=/.test(words[0])) {
    const [assignment] = words.splice(0, 1);
    const split = assignment.indexOf('=');
    env[assignment.slice(0, split)] = assignment.slice(split + 1);
  }

  // A whole command line in one quoted argument ("npm run build && npm test")
  // is the one case that really needs a shell
  const isCommandLine = words.length === 1 && /[\s|&;<>]/.test(words[0]) && !existsSync(words[0]);

  return spawn(words[0], words.slice(1), { ...options, env, shell: isCommandLine });
}

/**
 * Exit code to report for a finished command (128 + signal number if killed)
 */
export function toExitCode(code, signal) {
  if (code !== null) return code;
  return 128 + (constants.signals[signal] ?? 0);
}
