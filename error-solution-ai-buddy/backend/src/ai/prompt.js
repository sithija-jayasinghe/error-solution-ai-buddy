/**
 * Shared prompt + response parsing for every AI provider.
 *
 * WHY a separate module:
 * Ollama and Gemini must give answers in the same WHAT / WHY / FIX / EXAMPLE
 * shape so the formatter can print them the same way. Keeping the prompt and
 * the parser in one place means a prompt improvement helps every provider.
 */

/**
 * System prompt for error explanation
 *
 * WHY this short:
 * The default model is very small. It follows a few direct rules better than
 * many, so tips for other languages are left out (see LANGUAGE_TIPS).
 */
export const SYSTEM_PROMPT = `You explain programming errors to developers in simple language.

Answer in exactly this format, with nothing before or after it:
WHAT: The name of the error and what it means, in one sentence.
WHY: The exact mistake that causes it, in one or two sentences.
FIX: The change that removes the mistake, in one or two sentences.
EXAMPLE: Only the corrected lines of code.

RULES:
1. If you are given code, find the mistake in that code and use its real names.
2. The mistake is often on an earlier line than the error: a misspelled name, a missing "await", a function without "return", or a wrong key, value or type.
3. Fix the mistake itself. Do not only add a check that hides it.
4. The EXAMPLE must be different from the broken code.
5. Suggest installing a package only if the error says that a module or package was not found.
6. Never make up information. If the cause is not certain, say what to check.`;

const LANGUAGE_TIPS = {
  java: '"not a statement" often means a line with only a variable, such as "x;". Do not mention Spring unless the error does.',
  typescript: 'Do not suggest "any" or @ts-ignore.',
};

/**
 * Build the prompt for the AI
 * @param code - The code around the error, from readCodeContext(), if any
 */
export function buildPrompt(errorText, language, code = null) {
  const langName = {
    javascript: 'JavaScript/Node.js',
    java: 'Java',
    csharp: 'C#/.NET',
    python: 'Python',
    typescript: 'TypeScript',
    shell: 'terminal',
    unknown: 'programming'
  }[language] || language;

  return [
    `Explain this ${langName} error to a developer:\n\n\`\`\`\n${errorText}\n\`\`\``,
    LANGUAGE_TIPS[language],
    code && codeSection(code),
    'Remember to use the format: WHAT, WHY, FIX, EXAMPLE',
  ].filter(Boolean).join('\n\n');
}

function codeSection({ file, line, text }) {
  return `The code in ${file}. The error was reported at line ${line}, marked with ">":

\`\`\`
${text}
\`\`\`

Read the code line by line and find the mistake that leads to line ${line}. Use the real names from this code.`;
}

/**
 * Parse the AI response into structured format
 */
export function parseResponse(response) {
  const result = {
    what: null,
    why: null,
    fix: null,
    example: null,
    raw: response
  };

  // Small models often write headings as Markdown: "**WHAT**:" or "### FIX:"
  response = response.replace(/^[ \t]*(?:#+[ \t]*)?\**(WHAT|WHY|FIX|EXAMPLE)\**[ \t]*:\**/gim, '$1:');

  // Try to extract structured parts
  const whatMatch = response.match(/WHAT:\s*(.+?)(?=WHY:|FIX:|EXAMPLE:|$)/is);
  const whyMatch = response.match(/WHY:\s*(.+?)(?=WHAT:|FIX:|EXAMPLE:|$)/is);
  const fixMatch = response.match(/FIX:\s*(.+?)(?=WHAT:|WHY:|EXAMPLE:|$)/is);
  const exampleMatch = response.match(/EXAMPLE:\s*(.+?)(?=WHAT:|WHY:|FIX:|$)/is);

  if (whatMatch) result.what = whatMatch[1].trim();
  if (whyMatch) result.why = whyMatch[1].trim();
  if (fixMatch) result.fix = fixMatch[1].trim();
  if (exampleMatch) result.example = exampleMatch[1].trim();

  // If structured parsing failed, try to make sense of the response
  if (!result.what && !result.why && !result.fix) {
    // Split by sentences and assign
    const sentences = response.split(/[.!]\s+/).filter(s => s.trim());
    if (sentences.length >= 1) result.what = sentences[0].trim() + '.';
    if (sentences.length >= 2) result.why = sentences[1].trim() + '.';
    if (sentences.length >= 3) result.fix = sentences.slice(2).join('. ').trim();
  }

  // Extract code blocks for example
  if (!result.example) {
    const codeMatch = response.match(/```[\w]*\n?([\s\S]+?)```/);
    if (codeMatch) {
      result.example = codeMatch[1].trim();
    }
  }

  // Models often wrap the example in Markdown fences (```javascript ... ```).
  // Terminals don't render Markdown, so print the code without them.
  if (result.example) {
    // Leave out remarks after the code: "``` In this example, ..."
    const block = result.example.match(/^```[^\n]*\n[\s\S]*?\n[ \t]*```/);
    result.example = stripLineNumbers(stripCodeFences(block ? block[0] : result.example));
  }

  return result;
}

/**
 * Remove line numbers ("> 4 | "), which models copy from the code they are shown
 */
function stripLineNumbers(code) {
  const number = /^[> ]*\d+ \|(?: |$)/;
  const lines = code.split('\n');
  return lines.every(line => !line.trim() || number.test(line))
    ? lines.map(line => line.replace(number, '')).join('\n').trim()
    : code;
}

/**
 * Remove a surrounding ```lang ... ``` fence from a code example
 */
export function stripCodeFences(code) {
  return code
    .replace(/^\s*```[\w+#.-]*[ \t]*\n?/, '')
    .replace(/\n?[ \t]*```\s*$/, '')
    .trim();
}
