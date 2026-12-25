/**
 * Sanitizing - Keeps private data out of AI requests and the history file
 *
 * WHY two levels:
 * - redactSecrets(): removes credentials only. Used for the local history file,
 *   where file paths are useful but a password must never be stored.
 * - sanitizeError(): also removes file paths. Used before text goes to an AI.
 */

const REDACTED = '[REDACTED]';

const SECRET_PATTERNS = [
  // Private key blocks
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, REDACTED],

  // Credentials inside a URL: postgres://user:pass@host
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s:/@]*:[^\s/@]+@/gi, `$1${REDACTED}@`],

  // Authorization: Bearer <token>
  [/\b(Bearer|Basic)\s+[A-Za-z0-9+/_=.~-]{8,}/gi, `$1 ${REDACTED}`],

  // Well-known token formats (OpenAI, GitHub, npm, Slack, AWS, Google, JWT)
  [/\b(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|npm_\w{20,}|xox[a-z]-[\w-]{10,}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[\w-]{30,}|eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*)/g, REDACTED],

  // Command-line flags: --password hunter2
  [/(--?[\w-]*(?:(?:api|access|secret|private)[_-]?key|secret|password|passwd|token))(?:\s+|=)(?!-)(?:"[^"\r\n]*"|'[^'\r\n]*'|\S+)/gi, `$1 ${REDACTED}`],

  // key=value, key: value and "key": "value"
  // ("Unexpected token: x" is a syntax error, not a secret)
  [/(?<!unexpected )(?:(?:api|access|secret|private)[_-]?key|secret|password|passwd|token)["']?\s*[:=]\s*(?:"[^"\r\n]*"|'[^'\r\n]*'|[^'"\s]+)/gi, REDACTED],
];

/**
 * Remove passwords, tokens and keys from text
 */
export function redactSecrets(text) {
  if (typeof text !== 'string') return text;
  return SECRET_PATTERNS.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);
}

/**
 * Remove secrets and absolute file paths, and limit the length
 */
export function sanitizeError(errorText, maxLength = 2000) {
  let sanitized = redactSecrets(errorText);

  // Remove Windows-style absolute paths (C:\Users\...)
  sanitized = sanitized.replace(/[A-Za-z]:\\(?:[^\\/:*?"<>|\r\n]+\\)*/g, '[path]\\');

  // Remove Unix-style absolute paths (/home/user/...)
  sanitized = sanitized.replace(/\/(?:home|Users|var|usr|opt)\/[^\s:]+/g, '[path]');

  if (sanitized.length > maxLength) {
    sanitized = sanitized.substring(0, maxLength) + '\n... (truncated)';
  }

  return sanitized;
}
