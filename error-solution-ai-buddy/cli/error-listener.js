/**
 * Error Listener - Detects and analyzes errors from stderr
 * 
 * This module is responsible for:
 * 1. Detecting if output contains an error (vs. just warnings/info)
 * 2. Identifying the programming language
 * 3. Extracting useful context (error type, line number, file)
 * 4. Providing pattern-based explanations (fallback when AI unavailable)
 */

import { fileURLToPath } from 'url';
import { python } from './languages/python.js';
import { shell } from './languages/shell.js';
import { typescript } from './languages/typescript.js';

/**
 * Languages with their own module: detect(text), extract(text), explanations
 *
 * Checked before the patterns below, because their formats are unmistakable
 * while names like "TypeError" exist in several languages.
 */
const LANGUAGES = { python, typescript, shell };

/**
 * Error patterns for each language
 * 
 * WHY we use patterns:
 * 1. Fast detection without AI
 * 2. Fallback when Ollama is offline
 * 3. Helps identify language for better AI prompts
 */
const ERROR_PATTERNS = {
  javascript: {
    // Pattern: matches the error type and extracts it
    patterns: [
      /^(\w*Error): (.+)$/m,                           // TypeError: message
      /^(\w*Exception): (.+)$/m,                       // ReferenceException: message
      /SyntaxError: (.+)/,                             // Syntax errors
      /Cannot find module '(.+)'/,                     // Module not found
      /is not defined/,                                // Undefined variable
      /is not a function/,                             // Calling non-function
      /Cannot read propert(?:y|ies) of (undefined|null)/, // Null/undefined access
      /ENOENT|EACCES|ECONNREFUSED/,                    // System errors
    ],
    stackTraceIndicator: /at\s+(?:\S+\s+)?\(?.*:\d+:\d+\)?/,
  },
  
  java: {
    patterns: [
      /^Exception in thread ".*" (\w+(?:\.\w+)*): (.*)$/m,  // Exception in thread "main"
      /^(\w+(?:\.\w+)*Exception): (.*)$/m,                   // NullPointerException:
      /^(\w+(?:\.\w+)*Error): (.*)$/m,                       // OutOfMemoryError:
      /^Caused by: (\w+(?:\.\w+)*): (.*)$/m,                 // Caused by:
      /cannot find symbol/,                                   // Compile error
      /error: (.+)/,                                          // Generic error
      /incompatible types/,                                   // Type mismatch
    ],
    stackTraceIndicator: /at\s+[\w.$]+\([\w.]+:\d+\)/,
    fileLinePattern: /at\s+[\w.$]+\(([\w.]+):(\d+)\)/,
  },
  
  csharp: {
    patterns: [
      /^Unhandled exception\. (\w+(?:\.\w+)*): (.*)$/m,     // Unhandled exception.
      /^(\w+(?:\.\w+)*Exception): (.*)$/m,                   // NullReferenceException:
      /error CS\d+: (.+)/,                                   // Compiler error
      /Object reference not set/,                            // NullRef
      /Index was outside the bounds/,                        // Array bounds
      /The type or namespace name .* could not be found/,    // Missing type
    ],
    stackTraceIndicator: /at\s+[\w.<>]+\(.*\)\s+in\s+.*:line\s+\d+/,
    fileLinePattern: /in\s+(.*):line\s+(\d+)/,
  }
};

/**
 * Common error explanations (used when AI is unavailable)
 * 
 * WHY we have local explanations:
 * - Works offline
 * - Instant response (no network latency)
 * - Fallback if Ollama fails
 */
const COMMON_ERRORS = {
  javascript: {
    'TypeError': {
      'Cannot read propert': {
        what: 'You tried to access a property on something that is undefined or null.',
        why: 'The variable you\'re accessing doesn\'t exist or hasn\'t been assigned a value yet.',
        fix: 'Add a null check before accessing properties.',
        example: `// Instead of: data.users.map(...)
// Do this:
if (data && data.users) {
  data.users.map(...)
}`
      },
      'is not a function': {
        what: 'You tried to call something as a function, but it\'s not a function.',
        why: 'The variable might be undefined, or you imported/accessed the wrong thing.',
        fix: 'Check the name and the import. If the value comes from an async function, add "await" before the call.',
        example: `// An async function returns a Promise, which has no .map():
const users = await loadUsers();
users.map(user => user.name);`
      },
      'Assignment to constant variable': {
        what: 'You tried to give a new value to a variable declared with const.',
        why: 'A const variable can only be set once, on the line that declares it.',
        fix: 'Declare the variable with let if its value needs to change.',
        example: `let count = 0;   // instead of: const count = 0;
count = count + 1;`
      }
    },
    'ReferenceError': {
      'is not defined': {
        what: 'You\'re using a variable that doesn\'t exist in the current scope.',
        why: 'Either the variable was never declared, or it\'s spelled wrong, or it\'s out of scope.',
        fix: 'Make sure the variable is declared (const, let, var) before using it.',
        example: `// Wrong:
console.log(myVar);

// Right:
const myVar = 'hello';
console.log(myVar);`
      }
    },
    'SyntaxError': {
      'JSON': {
        what: 'JSON.parse() or response.json() was given text that is not valid JSON.',
        why: 'The value is often undefined, empty, cut off, or an HTML error page instead of JSON.',
        fix: 'Print the value just before parsing it, then fix the place it comes from.',
        example: `console.log(text);   // is it really JSON?
const data = JSON.parse(text);`
      },
      'default': {
        what: 'Your code has a syntax mistake that JavaScript cannot understand.',
        why: 'Missing brackets, quotes, semicolons, or other syntax issues.',
        fix: 'Check the line number mentioned and look for missing or extra characters.',
        example: `// Common issues:
// - Missing closing bracket: { or }
// - Missing closing parenthesis: ( or )
// - Missing quotes: " or '
// - Extra/missing comma in arrays/objects`
      }
    },
    'ENOENT': {
      'default': {
        what: 'A file or directory you tried to access doesn\'t exist.',
        why: 'The path is wrong, or the file was deleted/moved.',
        fix: 'Check that the file path is correct and the file exists.',
        example: `// Check if file exists first:
const fs = require('fs');
if (fs.existsSync('./myfile.txt')) {
  // read file
}`
      }
    },
    'ECONNREFUSED': {
      'default': {
        what: 'Your code tried to connect to a server that refused the connection.',
        why: 'The server might not be running, wrong port, or firewall blocking.',
        fix: 'Make sure the server is running and the port/host are correct.',
        example: `// Common checks:
// 1. Is the database/server running?
// 2. Is the port correct? (e.g., 3000, 5432)
// 3. Is it localhost or 127.0.0.1?`
      }
    }
  },
  
  java: {
    'NullPointerException': {
      'default': {
        what: 'You tried to use an object that is null (doesn\'t exist).',
        why: 'A variable wasn\'t initialized, or a method returned null.',
        fix: 'Add null checks before using objects.',
        example: `// Instead of: user.getName()
// Do this:
if (user != null) {
    user.getName();
}

// Or use Optional:
Optional.ofNullable(user).map(User::getName);`
      }
    },
    'ArrayIndexOutOfBoundsException': {
      'default': {
        what: 'You tried to access an array index that doesn\'t exist.',
        why: 'Arrays are 0-indexed, so an array of size 5 has indices 0-4.',
        fix: 'Check array length before accessing an index.',
        example: `// Wrong: accessing index 5 in array of size 5
int[] arr = new int[5];
arr[5] = 10; // Error! Valid indices are 0-4

// Right:
if (index >= 0 && index < arr.length) {
    arr[index] = 10;
}`
      }
    },
    'ClassNotFoundException': {
      'default': {
        what: 'Java cannot find a class you\'re trying to use.',
        why: 'The class isn\'t in your classpath, or the name is misspelled.',
        fix: 'Check your dependencies (pom.xml/build.gradle) and class name.',
        example: `// Check:
// 1. Is the dependency in pom.xml?
// 2. Did you run 'mvn install'?
// 3. Is the class name spelled correctly?
// 4. Is the import statement correct?`
      }
    },
    'cannot find symbol': {
      'default': {
        what: 'Java compiler cannot find a variable, method, or class you\'re using.',
        why: 'Typo in name, missing import, or wrong scope.',
        fix: 'Check spelling and make sure imports are correct.',
        example: `// Common causes:
// 1. Typo: myVarible instead of myVariable
// 2. Missing import statement
// 3. Variable declared in different scope
// 4. Method doesn't exist in that class`
      }
    }
  },
  
  csharp: {
    'NullReferenceException': {
      'default': {
        what: 'You tried to use an object that is null.',
        why: 'A variable wasn\'t initialized, or a method returned null.',
        fix: 'Add null checks or use null-conditional operators.',
        example: `// Instead of: user.Name
// Use null-conditional:
var name = user?.Name;

// Or null check:
if (user != null)
{
    var name = user.Name;
}`
      }
    },
    'IndexOutOfRangeException': {
      'default': {
        what: 'You tried to access an array/list index that doesn\'t exist.',
        why: 'The index is negative or greater than the collection size.',
        fix: 'Check collection length before accessing an index.',
        example: `// Wrong:
var items = new int[5];
var x = items[5]; // Error!

// Right:
if (index >= 0 && index < items.Length)
{
    var x = items[index];
}`
      }
    },
    'CS0103': {
      'default': {
        what: 'The name you\'re using doesn\'t exist in the current context.',
        why: 'Variable not declared, typo, or missing using statement.',
        fix: 'Check variable spelling and add any missing using statements.',
        example: `// Did you forget to add:
using System.Linq;
using YourNamespace;

// Or declare the variable:
var myVariable = "value";`
      }
    },
    'CS0246': {
      'default': {
        what: 'C# cannot find a type or namespace you\'re trying to use.',
        why: 'Missing using statement, missing NuGet package, or typo.',
        fix: 'Add the using statement or install the required NuGet package.',
        example: `// Add using statement:
using Newtonsoft.Json;

// Or install package:
// dotnet add package Newtonsoft.Json`
      }
    }
  }
};

/** "at main (/app/a.js:3:5)" or "at /app/a.js:3:5". Folder names can contain brackets too. */
function javaScriptFrames(errorText) {
  return [...errorText.matchAll(/^\s+at (?:.*? \((?=.*\)\s*$)|async )?(.+?):(\d+):(\d+)\)?\s*$/gm)]
    .filter(([, file]) => !file.startsWith('node:') && !file.startsWith('eval at '));
}

/**
 * Every file an error mentions, starting with the one it is reported in
 */
export function filesInError(errorText, analysis) {
  return [...new Set([
    analysis.file,
    ...javaScriptFrames(errorText).map(([, file]) => toFilePath(file)),
    ...[...errorText.matchAll(/^\s*File "(.+?)", line \d+/gm)].map(([, file]) => file),  // Python
    ...[...errorText.matchAll(/^(.+?)(?:\(\d+,\d+\)|:\d+:\d+ -)(?::)? error TS\d+/gm)].map(([, file]) => file),
  ].filter(Boolean))];
}

/**
 * Find the line in the user's code: the first stack frame that is not inside
 * Node.js or a package. Syntax errors have no such frame, but Node.js prints
 * "/app/main.js:3" above them.
 */
function findJavaScriptLocation(errorText) {
  const frames = javaScriptFrames(errorText);
  const frame = frames.find(([, file]) => !file.includes('node_modules'));
  const header = errorText.match(/^((?:file:\/\/|\/|[A-Za-z]:\\).+?):(\d+)$/m);
  const [, file = null, line = null, column = null] = frame ?? header ?? frames[0] ?? [];
  return { file: file && toFilePath(file), line, column };
}

/**
 * ES modules are reported as URLs: "file:///C:/my%20app/a.js" is C:\my app\a.js
 */
function toFilePath(file) {
  if (!file.startsWith('file://')) return file;
  try {
    return fileURLToPath(file);
  } catch {
    return file.slice('file://'.length); // From another system, or not a valid URL
  }
}

/**
 * Look up an explanation by exact error type, then by text in the message
 */
function findExplanation(explanations, analysis) {
  const byMessage = explanations[analysis.errorType];
  if (!byMessage) return null;

  const key = Object.keys(byMessage).find(text => analysis.errorMessage?.includes(text)) ?? 'default';
  const explanation = byMessage[key] ?? null;
  return typeof explanation === 'function' ? explanation(analysis) : explanation;
}

export class ErrorListener {
  constructor() {
    this.patterns = ERROR_PATTERNS;
    this.explanations = COMMON_ERRORS;
  }

  /**
   * Quick check if text looks like an error
   * 
   * WHY: We don't want to trigger AI for every output.
   * Only analyze when there's likely an actual error.
   */
  detectError(text) {
    const errorIndicators = [
      /error/i,
      /exception/i,
      /failed/i,
      /cannot/i,
      /unable to/i,
      /not found|not recognized/i,
      /fatal/i,
      /ENOENT|EACCES|ECONNREFUSED/,
      /at\s+[\w.]+\(.*:\d+/,  // Stack trace pattern
      /^Traceback \(most recent call last\):/m,
    ];

    return errorIndicators.some(pattern => pattern.test(text));
  }

  /**
   * Analyze the error and extract useful information
   */
  analyzeError(errorText) {
    const analysis = {
      isError: false,
      language: this.detectLanguage(errorText),
      errorType: null,
      errorMessage: null,
      file: null,
      line: null,
      column: null,
      localExplanation: null,
    };

    if (!analysis.language) {
      // Try to still detect if it's an error
      analysis.isError = this.detectError(errorText);
      analysis.language = 'unknown';
      return analysis;
    }

    const module = LANGUAGES[analysis.language];
    if (module) {
      Object.assign(analysis, module.extract(errorText));
      analysis.isError = Boolean(analysis.errorType);
      analysis.localExplanation = findExplanation(module.explanations, analysis);
      return analysis;
    }

    const langPatterns = this.patterns[analysis.language];
    
    // Try to match error patterns
    for (const pattern of langPatterns.patterns) {
      const match = errorText.match(pattern);
      if (match) {
        analysis.isError = true;
        analysis.errorType = match[1] || null;
        analysis.errorMessage = match[2] || match[1] || null;
        break;
      }
    }

    // Extract file and line number
    if (analysis.language === 'javascript') {
      Object.assign(analysis, findJavaScriptLocation(errorText));
    } else if (langPatterns.fileLinePattern) {
      const fileMatch = errorText.match(langPatterns.fileLinePattern);
      if (fileMatch) {
        analysis.file = fileMatch[1];
        analysis.line = fileMatch[2];
        analysis.column = fileMatch[3] || null;
      }
    }

    // Get local explanation if available
    analysis.localExplanation = this.getLocalExplanation(analysis, errorText);

    return analysis;
  }

  /**
   * Detect programming language from error output
   */
  detectLanguage(errorText) {
    for (const [name, module] of Object.entries(LANGUAGES)) {
      if (module.detect(errorText)) return name;
    }

    // JavaScript/Node.js indicators
    if (
      /(TypeError|ReferenceError|SyntaxError)[:\s]/i.test(errorText) ||
      /at\s+\S+\s+\(.*\.js:\d+:\d+\)/.test(errorText) ||
      /at\s+.*\.js:\d+:\d+/.test(errorText) ||
      /node_modules/.test(errorText) ||
      /ENOENT|EACCES|ECONNREFUSED/.test(errorText) ||
      /Cannot find module/.test(errorText)
    ) {
      return 'javascript';
    }

    // Java indicators
    if (
      /at\s+[\w.$]+\([\w.]+\.java:\d+\)/.test(errorText) ||
      /Exception in thread/.test(errorText) ||
      /\.java:\d+:/.test(errorText) ||
      /at\s+java\./.test(errorText)
    ) {
      return 'java';
    }

    // C# indicators
    if (
      /at\s+[\w.<>]+\(.*\)\s+in\s+.*:line\s+\d+/.test(errorText) ||
      /error CS\d+/.test(errorText) ||
      /\.cs\(\d+,\d+\)/.test(errorText) ||
      /Unhandled exception\. System\./.test(errorText) ||
      /at\s+System\./.test(errorText)
    ) {
      return 'csharp';
    }

    return null;
  }

  /**
   * Get local explanation for an error (used when AI is unavailable)
   */
  getLocalExplanation(analysis, errorText) {
    if (!analysis.language || !this.explanations[analysis.language]) {
      return null;
    }

    const langExplanations = this.explanations[analysis.language];
    
    // Try to find matching explanation
    for (const [errorType, subErrors] of Object.entries(langExplanations)) {
      if (errorText.includes(errorType) || analysis.errorType?.includes(errorType)) {
        // Check for specific sub-patterns
        for (const [subPattern, explanation] of Object.entries(subErrors)) {
          if (subPattern === 'default' || errorText.includes(subPattern)) {
            return explanation;
          }
        }
        // Return default if exists
        if (subErrors.default) {
          return subErrors.default;
        }
      }
    }

    return null;
  }
}
