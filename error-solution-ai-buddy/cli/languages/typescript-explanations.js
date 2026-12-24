/**
 * TypeScript - built-in explanations, used when no AI is available
 *
 * Error code -> text found in the message -> explanation ('default' otherwise).
 * An explanation can be a function of the error.
 */

const unknownName = {
  what: 'TypeScript does not know this name.',
  why: 'It is misspelled, not imported, or the type definitions that describe it are not installed.',
  fix: 'Import or define it. For Node.js or test globals, install their type definitions.',
  example: `npm install --save-dev @types/node   # process, Buffer, require
npm install --save-dev @types/jest   # describe, it, expect`,
};

const wrongType = {
  what: 'A value of one type is used where a different type is required.',
  why: 'The two types in the message do not match. The first is what you have, the second is what is expected.',
  fix: 'Convert the value, or correct the declared type if it is wrong.',
  example: `const age: number = Number(input);   // input is a string`,
};

const unknownProperty = {
  what: 'This type does not have the property you used.',
  why: 'The name is misspelled, missing from the type, or exists on only some members of a union.',
  fix: 'Check the spelling, add the property to the type, or narrow a union first.',
  example: `if ("email" in contact) {
  send(contact.email);
}`,
};

const maybeMissing = {
  what: 'This value could be null or undefined.',
  why: 'Something like find() or an optional property may give no value, and strict mode makes you handle that.',
  fix: 'Check it first, or use ?. with a fallback.',
  example: `const user = users.find(u => u.id === id);
if (!user) throw new Error("User not found");
console.log(user.name);

const city = user.address?.city ?? "unknown";`,
};

const missingModule = ({ errorMessage }) => {
  const module = errorMessage?.match(/module '([^']+)'/)?.[1] ?? 'package-name';
  if (/^[./]/.test(module)) {
    return {
      what: `TypeScript cannot find the file "${module}".`,
      why: 'The path is wrong, the upper or lower case differs, or the file does not exist.',
      fix: 'Check the path relative to the file that imports it.',
      example: 'import { helper } from "../utils/helper";',
    };
  }
  // "@scope/name/part" -> "@scope/name", "name/part" -> "name"
  const name = module.split('/').slice(0, module.startsWith('@') ? 2 : 1).join('/');
  return {
    what: `TypeScript cannot find the package "${name}" or its type definitions.`,
    why: 'It is not installed, or it does not include types.',
    fix: 'Install the package. If it is already installed, look for its types.',
    example: `npm install ${name}
npm install --save-dev @types/${name.replace(/^@/, '').replace('/', '__')}   # only if it has no types`,
  };
};

export const typescriptExplanations = {
  TS1005: {
    default: {
      what: 'TypeScript expected a different character here.',
      why: 'A bracket, comma or semicolon is missing or extra, often on the line before.',
      fix: 'Check this line and the one above it for unclosed brackets or quotes.',
      example: 'const point = { x: 1, y: 2 };   // comma between, } at the end',
    },
  },
  TS2304: { default: unknownName },
  TS2580: { default: unknownName },
  TS2582: { default: unknownName },
  TS2591: { default: unknownName },
  TS2593: { default: unknownName },
  TS2307: { default: missingModule },
  TS7016: { default: missingModule },
  TS2322: { default: wrongType },
  TS2345: {
    default: {
      ...wrongType,
      what: 'You passed a value of the wrong type to a function.',
      example: `function double(n: number) { return n * 2; }
double(Number(input));   // input is a string`,
    },
  },
  TS2339: { default: unknownProperty },
  TS2551: { default: unknownProperty },
  TS2531: { default: maybeMissing },
  TS2532: { default: maybeMissing },
  TS18047: { default: maybeMissing },
  TS18048: { default: maybeMissing },
  TS2554: {
    default: {
      what: 'The function was called with the wrong number of arguments.',
      why: 'An argument is missing or extra compared with the function definition.',
      fix: 'Match the definition, or make the parameter optional.',
      example: 'function greet(name: string, title?: string) {}   // title is optional',
    },
  },
  TS2741: {
    default: {
      what: 'The object is missing a required property.',
      why: 'The type says the property must be there. The message names it.',
      fix: 'Add the property, or mark it optional in the type.',
      example: `interface User {
  name: string;
  phone?: string;   // optional
}`,
    },
  },
  TS2769: {
    default: {
      what: 'None of the ways to call this function match your arguments.',
      why: 'The function accepts several argument combinations, and at least one argument has the wrong type in each.',
      fix: 'Read the last lines of the message first; they usually name the argument at fault.',
      example: 'Hover over the function in your editor to see every accepted combination.',
    },
  },
  TS7006: {
    default: {
      what: 'This parameter has no type.',
      why: 'TypeScript cannot work it out, and strict mode does not allow guessing.',
      fix: 'Add a type to the parameter.',
      example: 'function greet(name: string) {}',
    },
  },
  TS18003: {
    default: {
      what: 'TypeScript found no files to compile.',
      why: 'The "include" or "files" setting in tsconfig.json does not match any .ts file.',
      fix: 'Correct the folder in tsconfig.json.',
      example: '{ "include": ["src/**/*"] }',
    },
  },
};
