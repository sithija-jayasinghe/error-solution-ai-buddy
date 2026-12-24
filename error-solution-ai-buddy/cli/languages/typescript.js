/**
 * TypeScript - recognizing compiler errors and reading their details
 */

import { typescriptExplanations } from './typescript-explanations.js';

// src/app.ts(3,7): error TS2322: Type 'string' is not assignable to type 'number'.
const PLAIN = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.+)$/m;
// src/app.ts:3:7 - error TS2322: ...   (tsc in a terminal, and ts-node)
const PRETTY = /^(.+?):(\d+):(\d+) - error (TS\d+): (.+)$/m;
// error TS18003: No inputs were found in config file ...
const NO_FILE = /^error (TS\d+): (.+)$/m;

export const typescript = {
  detect(text) {
    return /\berror TS\d+: /.test(text);
  },

  extract(text) {
    const located = text.match(PLAIN) ?? text.match(PRETTY);
    if (located) {
      const [, file, line, column, errorType, errorMessage] = located;
      return { errorType, errorMessage, file, line, column };
    }
    const [, errorType = null, errorMessage = null] = text.match(NO_FILE) ?? [];
    return { errorType, errorMessage };
  },

  explanations: typescriptExplanations,
};
