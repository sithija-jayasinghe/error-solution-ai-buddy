/**
 * Fix Memory - Remembers what fixed an error
 *
 * When a command fails, the user's files named in the error are copied to
 * ~/.errbuddy/pending-fixes.json. When the same command works again, the
 * copies are compared with the files, only the changed lines are saved in the
 * history, and the copies are deleted.
 *
 * Copies never contain secrets, are never sent to an AI, and are deleted
 * after a week. ERRBUDDY_SAVE_FIXES=off turns all of this off.
 */

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { dirname, join } from 'path';
import { readSourceFile } from './code-context.js';
import { filesInError } from './error-listener.js';
import { changedLines } from './fix-diff.js';

const MAX_FILES = 3;
const MAX_PENDING = 20;
const MAX_FILE_LENGTH = 200 * 1024;
const MAX_LINE_LENGTH = 200;
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export function savesFixes(env = process.env) {
  return !['off', '0', 'false', 'no'].includes(env.ERRBUDDY_SAVE_FIXES?.trim().toLowerCase());
}

/**
 * Copy the user's files named in an error. Do this as soon as the error
 * appears: an AI answer takes a while, and the user may start fixing already.
 */
export function copyFiles(errorText, analysis, folder = process.cwd()) {
  if (!savesFixes()) return [];
  const files = new Map();
  for (const name of filesInError(errorText, analysis)) {
    const source = readSourceFile(name, folder);
    if (source && source.lines.join('\n').length <= MAX_FILE_LENGTH) files.set(source.path, source);
    if (files.size === MAX_FILES) break;
  }
  return [...files.values()];
}

export class FixMemory {
  constructor(filePath = join(homedir(), '.errbuddy', 'pending-fixes.json')) {
    this.filePath = filePath;
  }

  /** Copies still waiting for a fix. Old ones are left out, and so deleted on the next save. */
  load(now = Date.now()) {
    try {
      const items = JSON.parse(readFileSync(this.filePath, 'utf-8'));
      return items.filter(item => now - item.time < KEEP_MS);
    } catch {
      return [];
    }
  }

  save(items) {
    try {
      if (items.length === 0) {
        rmSync(this.filePath, { force: true });
        return;
      }
      mkdirSync(dirname(this.filePath), { recursive: true });
      // Swapped in when complete, and only readable by the current user
      const tempPath = `${this.filePath}.${process.pid}.tmp`;
      writeFileSync(tempPath, JSON.stringify(items), { mode: 0o600 });
      renameSync(tempPath, this.filePath);
    } catch {
      // Not critical
    }
  }

  /** Delete copies that are too old, or all of them when this is turned off */
  cleanUp() {
    const keep = savesFixes() ? this.load() : [];
    // Usually nothing to do: don't get in the way of another run
    if (keep.length < this.load(0).length) this.save(keep);
  }

  /** Keep the copies of a failing command. A repeated error replaces its older copies. */
  remember({ id, key, command, files }, folder = process.cwd()) {
    if (!command || files.length === 0) return;
    const others = this.load().filter(item => !(item.key === key && item.command === command && item.folder === folder));
    this.save([...others, { id, key, command, folder, time: Date.now(), files }].slice(-MAX_PENDING));
  }

  /**
   * The command works again: find what changed since it failed
   * @returns {{id: number, fix: {folder: string, files: object[]}}[]}
   */
  resolve(command, folder = process.cwd()) {
    const items = this.load();
    const isFixed = item => item.command === command && item.folder === folder;
    this.save(items.filter(item => !isFixed(item)));

    return items.filter(isFixed).flatMap(({ id, files }) => {
      const changed = [];
      for (const { path, lines } of files) {
        const now = readSourceFile(path, folder);
        if (!now) continue;
        const changes = changedLines(lines, now.lines, { indentation: path.endsWith('.py') });
        if (!changes) return [];  // A rewrite: nobody can tell which part was the fix
        if (changes.length) changed.push({ path, changes: changes.map(line => line.slice(0, MAX_LINE_LENGTH)) });
      }
      return changed.length ? [{ id, fix: { folder, files: changed } }] : [];
    });
  }
}
