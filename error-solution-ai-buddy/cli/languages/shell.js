/**
 * Shell - commands that could not be found
 */

const NOT_FOUND = [
  /^(?:zsh|-zsh): command not found: (\S+)/m,                         // zsh
  /^(?:\S*\/)?-?(?:ba|da|k|a)?sh: (?:line \d+: |\d+: )?(\S+): (?:command )?not found/m,  // bash, sh, dash
  /'([^'\n]+)' is not recognized as an internal or external command/,  // cmd.exe
  /The term '([^'\n]+)' is not recognized as/,                         // PowerShell
];

const HOW_TO_INSTALL = {
  python: 'On macOS and many Linux systems the command is called "python3".',
  pip: 'Use "python3 -m pip" instead. It always matches your Python.',
  node: 'Install Node.js from https://nodejs.org.',
  npm: 'npm comes with Node.js: https://nodejs.org.',
  npx: 'npx comes with Node.js: https://nodejs.org.',
  java: 'Install a JDK, for example from https://adoptium.net.',
  javac: 'Install a JDK, for example from https://adoptium.net.',
  dotnet: 'Install the .NET SDK from https://dotnet.microsoft.com/download.',
  docker: 'Install Docker, and start Docker Desktop if you use it.',
  brew: 'Install Homebrew from https://brew.sh.',
};

// Tools that usually come from a project's own node_modules
const PROJECT_TOOLS = ['tsc', 'vite', 'next', 'jest', 'vitest', 'eslint', 'prettier', 'webpack', 'nodemon', 'ts-node', 'tsx', 'react-scripts', 'ng'];

function commandNotFound({ errorMessage: command }) {
  const isProjectTool = PROJECT_TOOLS.includes(command);
  return {
    what: `Your terminal cannot find a command called "${command}".`,
    why: 'It is misspelled, not installed, or installed in a folder that is not on your PATH.',
    fix: isProjectTool
      ? `"${command}" usually belongs to a project. Install the project's packages, then run it with npx.`
      : HOW_TO_INSTALL[command] ?? 'Check the spelling. If you just installed it, open a new terminal and try again.',
    example: isProjectTool
      ? `npm install\nnpx ${command}`
      : `command -v ${command}   # prints nothing if it cannot be found\necho $PATH`,
  };
}

export const shell = {
  detect(text) {
    return NOT_FOUND.some(pattern => pattern.test(text));
  },

  extract(text) {
    const match = NOT_FOUND.map(pattern => text.match(pattern)).find(Boolean);
    return { errorType: 'command not found', errorMessage: match?.[1] ?? null };
  },

  explanations: { 'command not found': { default: commandNotFound } },
};
