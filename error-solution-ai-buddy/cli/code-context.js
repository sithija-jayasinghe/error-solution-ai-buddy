/**
 * Code Context - The lines of code around an error
 *
 * WHY so many limits:
 * The file name comes from the error text, and that can be a log from
 * anywhere. Only source files inside the current folder are read, never
 * hidden files or installed packages, and only a few lines of them.
 */

import { readFileSync, realpathSync, statSync } from 'fs';
import { extname, isAbsolute, relative, resolve, sep } from 'path';
import { redactSecrets } from '../backend/src/services/sanitize.js';

const SOURCE_FILES = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx', '.py', '.java', '.cs']);
const LINES_AROUND = 5;
const MAX_LINE_LENGTH = 200;
const MAX_FILE_SIZE = 1024 * 1024;

/**
 * Whether the AI may see code. A local one may, unless turned off with
 * --no-code. A cloud one may not, unless allowed with --code.
 */
export function shouldShowCode(choice, { isLocal }) {
  return choice ?? isLocal === true;
}

/** The path relative to the folder, or null if the file is not ours to read */
function allowedPath(file, folder) {
  // Real paths, so a link cannot lead outside the folder
  const path = relative(realpathSync(folder), realpathSync(resolve(folder, file)));
  if (!path || isAbsolute(path)) return null;
  // This also covers "..", which means outside the folder
  const isPrivate = path.split(sep).some(part => part.startsWith('.') || part === 'node_modules');
  return !isPrivate && SOURCE_FILES.has(extname(path).toLowerCase()) ? path : null;
}

/**
 * Read a source file of the user's project, without secrets
 * @returns {{path: string, lines: string[]} | null}
 */
export function readSourceFile(file, folder = process.cwd()) {
  try {
    const path = file && allowedPath(file, folder);
    if (!path) return null;
    const fullPath = resolve(realpathSync(folder), path);
    const stats = statSync(fullPath);
    if (!stats.isFile() || stats.size > MAX_FILE_SIZE) return null;

    const content = readFileSync(fullPath, 'utf-8');
    // A key block spans lines, so it would not be recognized line by line
    if (content.includes('PRIVATE KEY-----')) return null;
    return { path: path.split(sep).join('/'), lines: content.split(/\r?\n/).map(hidePrivate) };
  } catch {
    return null; // Moved, deleted or unreadable: go on without it
  }
}

function hidePrivate(line) {
  return redactSecrets(line).replace(/([\\/](?:Users|home)[\\/]+)[^\\/\s'"`]+/g, '$1[user]');
}

/**
 * Read the code around an error, with the failing line marked
 * @returns {{file: string, line: number, count: number, text: string} | null}
 */
export function readCodeContext({ file, line }, folder = process.cwd()) {
  const number = Number(line);
  if (!file || !Number.isInteger(number) || number < 1) return null;

  const source = readSourceFile(file, folder);
  if (!source || number > source.lines.length) return null;

  const start = Math.max(0, number - 1 - LINES_AROUND);
  const selected = source.lines.slice(start, number + LINES_AROUND);
  const text = selected.map((code, index) => {
    const current = start + index + 1;
    return `${current === number ? '>' : ' '} ${current} | ${code.slice(0, MAX_LINE_LENGTH)}`;
  }).join('\n');
  return { file: source.path, line: number, count: selected.length, text };
}
