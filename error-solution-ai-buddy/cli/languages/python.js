/**
 * Python - recognizing errors and reading their details
 */

import { pythonExplanations } from './python-explanations.js';

// The last line of a traceback: "KeyError: 'id'", "json.decoder.JSONDecodeError: ..."
// pytest puts "E   " in front of it.
const EXCEPTION = /^(?:E {2,})?((?:\w+\.)*\w*(?:Error|Exception|Interrupt|Exit|Iteration|Warning))(?:: ?(.*))?$/gm;
const FRAME = /^\s+File "([^"]+)", line (\d+)/gm;
const PYTEST_LOCATION = /^(\S+\.py):(\d+): \w+/m;
const CANNOT_OPEN = /python[\d.]*(?:\.exe)?: can't open file '?([^':]+)'?: (.+)/i;
const LIBRARY = /site-packages|dist-packages|[\\/]lib[\\/]python[\d.]+[\\/]|^<frozen /i;

export const python = {
  detect(text) {
    return /^Traceback \(most recent call last\):/m.test(text)
      || /^\s+File "[^"]+", line \d+/m.test(text)
      || /^E {2,}\w*(?:Error|Exception)\b/m.test(text)
      || CANNOT_OPEN.test(text);
  },

  extract(text) {
    const missing = text.match(CANNOT_OPEN);
    if (missing) {
      return { errorType: 'FileNotFoundError', errorMessage: missing[2], file: missing[1], line: null };
    }

    // One error can cause another; Python prints the final one last
    const exception = [...text.matchAll(EXCEPTION)].at(-1);

    // The deepest line in your own code is more useful than one inside a library
    const frames = [...text.matchAll(FRAME)];
    const place = frames.findLast(frame => !LIBRARY.test(frame[1])) ?? frames.at(-1) ?? text.match(PYTEST_LOCATION);

    return {
      errorType: exception?.[1].split('.').at(-1) ?? null,
      errorMessage: exception?.[2] || null,
      file: place?.[1] ?? null,
      line: place?.[2] ?? null,
    };
  },

  explanations: pythonExplanations,
};
