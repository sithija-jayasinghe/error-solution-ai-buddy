/**
 * History View - Turns saved errors into text for the "history" command
 */

import chalk from 'chalk';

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
  return `🔁 You've seen this before: ${times}, last ${timeAgo(last.timestamp, now)}.\n`
    + `   Look back with: ${commandName} history --id ${last.id}`;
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
