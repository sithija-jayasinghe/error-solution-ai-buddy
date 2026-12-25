/**
 * Output Analyzer - Decides whether a command's output holds an error worth
 * explaining, and which part of the output describes it
 *
 * WHY look at stdout as well as stderr:
 * Compilers and test runners (tsc, many test tools) print errors on stdout.
 *
 * WHY the exit code matters:
 * "0 errors, build ok" contains the word "error" but nothing went wrong. When
 * a command succeeds, or is still running, only a real stack trace counts.
 */

import { stripVTControlCharacters } from 'util';

// Long-running commands can print forever, so only recent output is kept
const MAX_BUFFER = 256 * 1024;

// "    at main (app.js:1:2)", "    at App.main(App.java:5)", "   at Foo() in x.cs:line 5"
// '  File "app.py", line 3, in main'
const STACK_FRAME = /^\s+at\s+.+:(?:line )?\d+(?::\d+)?\)?\s*$|^\s+File ".+", line \d+/m;

const ERROR_LINE = /\b\w*(?:Error|Exception)\b|\berror\b|\bfailed\b|\bfatal\b|\bcannot\b|\bunable to\b|\bcommand not found\b|^Traceback/i;

const GOOD_SUMMARY = /\b(?:0|no|without)\s+(?:errors?|failed|failures?|exceptions?)\b|\b(?:errors?|failed|failures?)\s*[:=]\s*0\b/i;

export class OutputAnalyzer {
  constructor(errorListener) {
    this.errorListener = errorListener;
    this.reset();
  }

  /** Forget everything seen so far */
  reset() {
    this.stdout = '';
    this.stderr = '';
    this.combined = '';
  }

  /** Record a piece of output ('stdout' or 'stderr') */
  add(stream, text) {
    this[stream] = (this[stream] + text).slice(-MAX_BUFFER);
    this.combined = (this.combined + text).slice(-MAX_BUFFER);
  }

  /**
   * Find the error in the output recorded so far
   *
   * @param {boolean} failed - true if the command exited with a failure
   * @returns {{text: string, analysis: object} | null}
   */
  findError({ failed }) {
    const stderr = stripVTControlCharacters(this.stderr);

    if (!failed) {
      return this.hasStackTrace(stderr) ? this.describe(stderr) : null;
    }

    // Prefer the stream holding an error we recognize. For a failing
    // "npm test", stderr only says that npm failed; the cause is on stdout.
    for (const text of [stderr, stripVTControlCharacters(this.stdout)]) {
      const analysis = this.errorListener.analyzeError(text);
      if (analysis.isError && analysis.language !== 'unknown') {
        return this.describe(text, analysis);
      }
    }

    const combined = stripVTControlCharacters(this.combined);
    return this.errorListener.detectError(combined) ? this.describe(combined) : null;
  }

  /**
   * Find the error in piped input, where the exit code is unknown
   *
   * A recognized error counts. Otherwise a line has to look like an error and
   * not like a summary of a good run ("0 errors", "no failures").
   */
  findErrorInInput() {
    const text = stripVTControlCharacters(this.combined);
    const analysis = this.errorListener.analyzeError(text);
    if (analysis.isError && analysis.language !== 'unknown') return this.describe(text, analysis);

    const hasErrorLine = text.split('\n').some(line => ERROR_LINE.test(line) && !GOOD_SUMMARY.test(line));
    return hasErrorLine ? this.describe(text, analysis) : null;
  }

  /** True if the text has an error with a stack trace, not just the word "error" */
  hasStackTrace(text) {
    return STACK_FRAME.test(text) && this.errorListener.detectError(text);
  }

  describe(text, analysis = this.errorListener.analyzeError(text)) {
    return { text: extractErrorSection(text), analysis: { ...analysis, isError: true } };
  }
}

/**
 * Identify an error, so the same one isn't explained again and again
 */
export function errorSignature({ text, analysis }) {
  if (analysis.errorType) {
    return [analysis.errorType, analysis.errorMessage, analysis.file, analysis.line].join('|');
  }
  return text.split('\n').find(line => ERROR_LINE.test(line))?.trim() ?? text;
}

/**
 * Cut long output down to the part around the first error
 *
 * WHY: only a limited amount of text goes to the AI. A build can print pages
 * of progress first, and cutting from the start would lose the error itself.
 */
export function extractErrorSection(text, maxLength = 2000) {
  if (text.length <= maxLength) return text;

  const lines = text.split('\n');
  const errorIndex = lines.findIndex(line => ERROR_LINE.test(line));
  const section = errorIndex === -1
    ? text
    : lines.slice(Math.max(0, errorIndex - 3)).join('\n');
  if (section.length <= maxLength) return section;

  // Keep the start (the error) and the end (usually the summary)
  const marker = '\n... (truncated)\n';
  const tailLength = Math.floor(maxLength * 0.25);
  return section.slice(0, maxLength - tailLength - marker.length) + marker + section.slice(-tailLength);
}
