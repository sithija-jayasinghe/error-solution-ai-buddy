/**
 * History View - Turns saved errors into text for the "history" command
 */

import chalk from 'chalk';
import { basename } from 'path';
import { savesFixes } from './fix-memory.js';

const UNITS = [['year', 365 * 86400], ['month', 30 * 86400], ['day', 86400], ['hour', 3600], ['minute', 60]];

/** "3 days ago" */
export function timeAgo(timestamp, now = Date.now()) {
  const seconds = (now - new Date(timestamp).getTime()) / 1000;
  const [unit, size] = UNITS.find(([, unitSize]) => seconds >= unitSize) ?? [];
  if (!unit) return 'just now';
  const count = Math.floor(seconds / size);
  return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}

/** One line that says what went wrong */
export function describeEntry(entry) {
  if (entry.errorType) {
    const showMessage = entry.errorMessage && entry.errorMessage !== entry.errorType;
    return showMessage ? `${entry.errorType}: ${entry.errorMessage}` : entry.errorType;
  }
  return entry.errorFull?.split('\n').find(line => /error|exception|fail|fatal/i.test(line))?.trim() ?? 'Unknown error';
}

function shorten(text, maxLength) {
  return text.length > maxLength ? text.slice(0, maxLength - 1) + '…' : text;
}

function location(entry) {
  if (!entry.filePath) return '';
  return entry.lineNumber ? `${entry.filePath}:${entry.lineNumber}` : entry.filePath;
}

/** The changed lines that fixed an error, file by file */
export function formatFix({ folder, files }, currentFolder = process.cwd()) {
  // The same error can come from another project
  const prefix = folder === currentFolder ? '' : `${basename(folder)}/`;
  return files.map(({ path, changes }) => {
    const indent = Math.min(...changes.map(line => line.slice(1).search(/\S|$/)));
    const lines = changes.map(line => {
      // Code can contain control characters, which a terminal would obey
      const text = `${line[0]} ${line.slice(1 + indent)}`.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
      return `     ${line[0] === '+' ? chalk.green(text) : chalk.red(text)}`;
    });
    return `   ${prefix}${path}\n${lines.join('\n')}`;
  }).join('\n');
}

/** The list of errors, newest first */
export function formatList(entries, now = Date.now()) {
  return entries.map(entry => {
    const details = [timeAgo(entry.timestamp, now), entry.command && shorten(entry.command, 60)].filter(Boolean);
    return `${chalk.cyan(`#${entry.id}`)}  ${shorten(describeEntry(entry), 90)}\n    ${chalk.gray(details.join('  ·  '))}`;
  }).join('\n');
}

/** Everything saved about one error */
export function formatEntry(entry, now = Date.now()) {
  const rows = [
    ['When', timeAgo(entry.timestamp, now)],
    ['Command', entry.command],
    ['At', location(entry)],
    ['What', entry.explanationWhat],
    ['Why', entry.explanationWhy],
    ['Fix', entry.explanationFix],
    ['Example', entry.explanationExample && `\n${entry.explanationExample}`],
    ['Changed when it was fixed', savesFixes() && entry.fix && `\n${formatFix(entry.fix)}`],
    ['Output', entry.errorFull && `\n${entry.errorFull.trimEnd()}`],
  ].filter(([, value]) => value);
  return [
    `${chalk.cyan(`#${entry.id}`)}  ${chalk.bold(describeEntry(entry))}`,
    ...rows.map(([label, value]) => `${chalk.yellow(`${label}:`)} ${value}`),
  ].join('\n');
}

/** "You've seen this before", for an error with earlier entries (newest first) */
export function formatSeenBefore(earlier, commandName, now = Date.now()) {
  const [last] = earlier;
  const times = earlier.length === 1 ? 'once' : `${earlier.length} times`;
  const fixed = savesFixes() && earlier.find(entry => entry.fix);
  return `🔁 You've seen this before: ${times}, last ${timeAgo(last.timestamp, now)}.\n`
    + (fixed ? `   What you changed when you fixed it:\n${chalk.reset(formatFix(fixed.fix))}\n` : '')
    + `   Look back with: ${commandName} history --id ${(fixed || last).id}`;
}

/** The newest explanation saved with these entries, if any */
export function savedExplanation(entries) {
  const entry = entries.find(e => e.explanationWhat && e.explanationWhy && e.explanationFix);
  if (!entry) return null;
  return {
    what: entry.explanationWhat,
    why: entry.explanationWhy,
    fix: entry.explanationFix,
    example: entry.explanationExample,
  };
}

/** The most common errors and languages */
export function formatStats(stats, formatLanguage) {
  const table = rows => rows.map(([label, count]) => `  ${String(count).padStart(4)}  ${label}`).join('\n');
  const sections = [`${stats.total} saved error${stats.total === 1 ? '' : 's'}`];
  if (stats.topErrors.length) {
    sections.push(`${chalk.yellow('Most common errors')}\n${table(stats.topErrors.map(e => [e.errorType, e.count]))}`);
  }
  if (stats.byLanguage.length) {
    sections.push(`${chalk.yellow('Languages')}\n${table(stats.byLanguage.map(l => [formatLanguage(l.language), l.count]))}`);
  }
  return sections.join('\n\n');
}
