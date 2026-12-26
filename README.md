<div align="center">

# error-solution-ai-buddy

**Plain-English explanations for errors, right in your terminal.**

Stop copying stack traces into a browser. Prefix your command with `error-solution-ai-buddy` and get *what* went wrong, *why*, and *how to fix it* — from an AI model that runs on your own machine.

[![npm version](https://img.shields.io/npm/v/error-solution-ai-buddy?color=cb3837&logo=npm)](https://www.npmjs.com/package/error-solution-ai-buddy)
[![npm downloads](https://img.shields.io/npm/dm/error-solution-ai-buddy)](https://www.npmjs.com/package/error-solution-ai-buddy)
[![GitHub release](https://img.shields.io/github/v/release/sithija-jayasinghe/error-solution-ai-buddy?logo=github)](https://github.com/sithija-jayasinghe/error-solution-ai-buddy/releases)
![Node](https://img.shields.io/badge/node-%3E%3D18-339933?logo=node.js&logoColor=white)
![AI](https://img.shields.io/badge/AI-local%20via%20Ollama-black)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/sithija-jayasinghe/error-solution-ai-buddy/blob/main/error-solution-ai-buddy/LICENSE)

</div>

<p align="center">
  <img src="https://raw.githubusercontent.com/sithija-jayasinghe/error-solution-ai-buddy/main/error-solution-ai-buddy/docs/demo.gif" alt="errbuddy --provider gemini node app.js: a TypeError appears, Gemini is asked for an explanation, and a box explains what went wrong, why, and how to fix it" width="760">
</p>

## Why error-solution-ai-buddy

When an error shows up, most of us copy it, open a browser, paste it into a search engine or chatbot, read, switch back, and lose our train of thought. error-solution-ai-buddy removes every one of those steps.

- **Zero context switching.** The explanation appears right under the error.
- **Private by default.** The AI runs locally through [Ollama](https://ollama.com). Your code and errors never leave your computer.
- **No room for a local model? Use the cloud.** Bring a free [Gemini](https://aistudio.google.com/apikey) API key instead. Opt-in only.
- **Free.** Both AI options are free. No accounts with error-solution-ai-buddy, no usage limits from us.
- **Works offline, and without AI.** Common errors have a built-in explanation, which is always shown first. An AI answer is added below it, and is marked as one that can be wrong.
- **Drop-in.** Your program runs exactly as before: same output, same input, same exit code.

## Quick start

```bash
npm install -g error-solution-ai-buddy
error-solution-ai-buddy node app.js
```

Prefer something shorter? `errbuddy` is a built-in alias for the same command: `errbuddy node app.js`.

That's it. You'll get pattern-based explanations straight away.

### Turn on AI explanations (optional)

Pick whichever suits your machine:

| | **Local: Ollama** (default) | **Cloud: Gemini** |
|---|---|---|
| Privacy | Errors never leave your computer | Sanitized errors are sent to Google |
| Needs | ~1 GB disk + a few GB of RAM | Internet + a free API key |
| Works offline | Yes | No |

**Option A: Local with Ollama**

1. Install Ollama from [ollama.com/download](https://ollama.com/download)
2. Download the default model (about 1 GB):
   ```bash
   ollama pull qwen2.5-coder:1.5b
   ```
   Short on space or RAM? `ollama pull qwen2.5-coder:0.5b` is about 400 MB, but its answers are often wrong.
3. Make sure Ollama is running: open the Ollama app, or run `ollama serve`

The next time you run `error-solution-ai-buddy`, it detects Ollama automatically. If the default model isn't installed but another one is, error-solution-ai-buddy uses that instead.

**Option B: Cloud with Gemini**

1. Create a free API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey)
2. Save it in your shell (add this line to `~/.zshrc` or `~/.bashrc` to keep it):
   ```bash
   export GEMINI_API_KEY="your-key"
   ```
3. Run with the Gemini provider:
   ```bash
   error-solution-ai-buddy --provider gemini node app.js
   ```

To make Gemini your default, also set `export ERRBUDDY_PROVIDER=gemini`. The free tier has rate limits; if you hit one, error-solution-ai-buddy falls back to pattern matching and tells you why.

## Usage

Put `error-solution-ai-buddy` in front of the command you normally run:

```bash
error-solution-ai-buddy node app.js        # instead of: node app.js
error-solution-ai-buddy npm start          # instead of: npm start
error-solution-ai-buddy python app.py      # instead of: python app.py
error-solution-ai-buddy java MyApp         # instead of: java MyApp
error-solution-ai-buddy dotnet run         # instead of: dotnet run
```

Or send it the output of another command, or a log file:

```bash
npm run build 2>&1 | error-solution-ai-buddy
error-solution-ai-buddy < error.log
```

With a pipe, the exit code of the first command is lost, so put `error-solution-ai-buddy` in front instead when a script or CI job depends on it.

### Explain the last failure

Forgot to put it in front? Set up the `why` command once, for zsh or bash:

```bash
error-solution-ai-buddy init
```

This prints one line to add to your shell's startup file. After that, type `why` when a command fails:

```text
$ node app.js
TypeError: Cannot read properties of undefined (reading 'name')
$ why
This runs the command again to read its error:
  node app.js
Run it? [y/N]
```

Terminals don't keep the output of a command, so `why` has to run it again. It always asks first: say no if running it twice could do harm, such as a deploy. A "command not found" error is explained without running anything.

### Look back at past errors

```bash
error-solution-ai-buddy history              # the latest errors
error-solution-ai-buddy history KeyError     # only errors containing this text
error-solution-ai-buddy history --id 12      # one error with its explanation
error-solution-ai-buddy history --stats      # your most common errors
```

When an error comes back, you're told how often you've seen it before, and what you changed when you fixed it:

```text
🔁 You've seen this before: once, last 3 days ago.
   What you changed when you fixed it:
   src/orders.js
     - const orders = loadOrders();
     + const orders = await loadOrders();
```

No AI is needed for this. It works when a command fails and the same command later works again in the same folder, run with `error-solution-ai-buddy` or explained with `why`. It shows what you changed, so an unrelated edit can appear too. Nothing is shown after a large change, or when the fix was outside the files named in the error, such as an `npm install`. See [Privacy](#privacy) for what is saved and how to turn it off.

### Options

| Option | What it does |
|---|---|
| `--provider <name>` | `ollama` (local, default) or `gemini` (cloud, needs `GEMINI_API_KEY`) |
| `--model <name>` | Use a different model, e.g. `--model llama3.2` for Ollama or `--model gemini-3.8-flash` for Gemini |
| `--offline` | Skip AI and use built-in pattern matching only |
| `--no-code` | Don't show the AI the lines of code around the error |
| `--code` | Let a cloud AI see those lines too (off by default) |
| `--no-ai` | Show errors without any explanation |
| `-V, --version` | Show the installed version |
| `-h, --help` | Show help |

| Command | What it does |
|---|---|
| `error-solution-ai-buddy init [shell]` | Set up the `why` command for zsh or bash |
| `error-solution-ai-buddy history [words]` | List, search or open past errors |
| `error-solution-ai-buddy examples` | Show usage examples |
| `error-solution-ai-buddy config` | Show the current provider, model and whether an API key is set |

| Environment variable | What it does |
|---|---|
| `GEMINI_API_KEY` | Your Gemini API key (only needed for `--provider gemini`) |
| `ERRBUDDY_PROVIDER` | Default provider when `--provider` isn't given (`ollama` or `gemini`) |
| `ERRBUDDY_SAVE_FIXES` | Set to `off` to stop saving and showing what fixed an error |

> Put error-solution-ai-buddy's own options **before** your command: `error-solution-ai-buddy --model llama3.2 node app.js`. Anything after the command is passed straight through to it.

## Supported languages

| Language | Detected errors include |
|---|---|
| JavaScript / Node.js | `TypeError`, `ReferenceError`, `SyntaxError`, missing modules |
| TypeScript | `TSxxxx` compiler errors from `tsc` and `ts-node` |
| Python | `ModuleNotFoundError`, `TypeError`, `KeyError`, `IndentationError` and other tracebacks, pytest failures |
| Java | `NullPointerException`, `ArrayIndexOutOfBoundsException`, `ClassNotFoundException`, compile errors |
| C# / .NET | `NullReferenceException`, `IndexOutOfRangeException`, `CSxxxx` compiler errors |

With AI enabled, error-solution-ai-buddy can explain other errors too; pattern matching covers the cases above.

## How it works

```text
error-solution-ai-buddy node app.js
        │
        ▼
 Runs your command ──► output is shown as normal, and a copy is checked
        │
        ▼
 Error detector ──► finds the language, error type, file and line
        │
        ▼
 Sanitizer ──► strips file paths and anything that looks like a secret
        │
        ├── AI available? ──► Ollama (local) or Gemini (cloud) explains
        │                     WHAT / WHY / FIX / EXAMPLE
        └── Not available? ──► built-in pattern explanation
        │
        ▼
 Formatted explanation printed under the error, then your exit code is returned
```

Want the design reasoning? See [architecture](https://github.com/sithija-jayasinghe/error-solution-ai-buddy/blob/main/error-solution-ai-buddy/docs/architecture.md) and [design decisions](https://github.com/sithija-jayasinghe/error-solution-ai-buddy/blob/main/error-solution-ai-buddy/docs/decisions.md).

## Privacy

- By default the AI runs **100% locally** through Ollama. Nothing is sent to the cloud.
- A local AI also sees up to 11 lines of code around the error, so it can explain your actual code. Only source files inside the current folder are read, never hidden files or `node_modules`, and anything that looks like a secret is removed. Turn this off with `--no-code`.
- A cloud AI never gets your code unless you add `--code`. This includes models that Ollama runs in its own cloud, with names ending in `cloud`.
- The cloud provider is **opt-in only**: error-solution-ai-buddy talks to Gemini only when you pass `--provider gemini` or set `ERRBUDDY_PROVIDER=gemini`. In that mode the sanitized error text is sent to Google's Gemini API and is handled under [Google's terms](https://ai.google.dev/gemini-api/terms) (on the free tier, Google may use it to improve its products).
- Your API key is read from `GEMINI_API_KEY` and sent in a request header, never in a URL or command-line argument.
- Before an error reaches the model, absolute file paths (`/Users/...`, `C:\Users\...`) are replaced with `[path]` and values that look like API keys, tokens or passwords are replaced with `[REDACTED]`.
- No telemetry, no analytics, no account.
- A local history of errors and explanations is kept in `~/.errbuddy/history.json`, with passwords, tokens and keys removed. Delete that file at any time to clear it.
- To show what fixed an error, up to 3 of your source files named in it are copied to `~/.errbuddy/pending-fixes.json`. Once the command works again, only the changed lines are kept, in the history file, and the copies are deleted. Copies older than 7 days are deleted the next time you use the tool. The same rules apply as for a local AI: only source files inside the current folder, never hidden files or `node_modules`, and with secrets removed. None of this is ever sent to an AI. Turn it off with `export ERRBUDDY_SAVE_FIXES=off`. Fixes saved earlier are then hidden, but stay in the history file until you delete it.

## VS Code extension

The repo also includes an Error Buddy extension for VS Code that explains errors from the integrated terminal or from selected text. It isn't on the Marketplace yet. To try it, install [`error-buddy-1.0.0.vsix`](https://github.com/sithija-jayasinghe/error-solution-ai-buddy/tree/main/error-solution-ai-buddy/extension) with **Extensions → … → Install from VSIX**.

Commands: *Explain Selected Error*, *Explain Last Terminal Error*, *Toggle Auto-Explain*, *Open Error Buddy Terminal*, *Show Error History*.

## Troubleshooting

**"Ollama not detected"**
1. Open the Ollama app, or run `ollama serve`
2. Check it responds: `curl http://localhost:11434/api/tags`
3. Make sure you have a model: `ollama pull qwen2.5-coder:1.5b`

**"GEMINI_API_KEY is not set"**
Create a key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and run `export GEMINI_API_KEY="your-key"` in the same terminal. Check with `error-solution-ai-buddy config`.

**"Gemini rejected the API key" / "rate limit reached"**
Double-check the key (no extra spaces or quotes). Rate limits on the free tier reset after a minute.

**The AI explanation timed out**
Your machine may be busy or the model too large. Try the smaller one (`ollama pull qwen2.5-coder:0.5b`, then add `--model qwen2.5-coder:0.5b`), or run with `--offline`.

**`error-solution-ai-buddy: command not found`**
Restart your terminal. If it still fails, check that npm's global bin folder is on your `PATH` (`npm prefix -g` shows where it is).

## Development

```bash
git clone https://github.com/sithija-jayasinghe/error-solution-ai-buddy.git
cd error-solution-ai-buddy/error-solution-ai-buddy
npm install
npm test          # 259 tests, Node's built-in test runner
npm link          # use your local copy as the global command
```

```text
error-solution-ai-buddy/
├── cli/
│   ├── index.js            # CLI entry: runs the command, wires everything together
│   ├── run-child.js        # starts the wrapped command
│   ├── output-analyzer.js  # decides whether there is an error to explain
│   ├── error-listener.js   # language detection and error patterns
│   ├── languages/          # Python, TypeScript and shell: detection and explanations
│   ├── history-view.js     # output of the history command
│   ├── code-context.js     # reads the code around an error
│   ├── fix-memory.js       # remembers what fixed an error
│   ├── fix-diff.js         # finds the changed lines
│   ├── shell-init.js       # the "why" command for zsh and bash
│   └── formatter.js        # terminal output
├── backend/src/
│   ├── ai/prompt.js                    # shared prompt + response parsing
│   ├── ai/ollama-service.js            # local provider (Ollama)
│   ├── ai/gemini-service.js            # cloud provider (Gemini)
│   ├── services/sanitize.js            # removes secrets and paths
│   └── services/history-service.js     # local error history
├── extension/              # VS Code extension (TypeScript)
├── docs/                   # architecture and design decisions
└── tests/
```

### Releasing

Every version is listed in [CHANGELOG.md](https://github.com/sithija-jayasinghe/error-solution-ai-buddy/blob/main/error-solution-ai-buddy/CHANGELOG.md) and on the [Releases page](https://github.com/sithija-jayasinghe/error-solution-ai-buddy/releases).

1. Move the notes under `## [Unreleased]` in `CHANGELOG.md` into a new `## [x.y.z] - YYYY-MM-DD` section.
2. Bump the version: `npm version patch` (or `minor` / `major`) inside `error-solution-ai-buddy/`.
3. Commit, tag and push: `git commit -am "x.y.z" && git tag vx.y.z && git push && git push origin vx.y.z`
4. Publish to npm: `npm publish`

Pushing the tag runs the tests and creates the GitHub Release automatically, using that version's CHANGELOG section as the release notes.

## Roadmap

- [x] Python and TypeScript error patterns
- [ ] Go and Rust error patterns
- [x] Optional cloud model (bring your own Gemini API key) for people who can't run Ollama
- [ ] More cloud providers (OpenAI, Claude)
- [x] `why` command that explains the last failure
- [x] Explanations that use the failing lines of your code
- [x] Shows what fixed an error the last time
- [ ] `why` for fish and PowerShell
- [x] `error-solution-ai-buddy history` command to search past errors
- [ ] Publish the VS Code extension to the Marketplace

## Contributing

Issues and pull requests are welcome. If error-solution-ai-buddy explained something badly, [open an issue](https://github.com/sithija-jayasinghe/error-solution-ai-buddy/issues) with the error text so the patterns and prompts can improve.

## License

[MIT](https://github.com/sithija-jayasinghe/error-solution-ai-buddy/blob/main/error-solution-ai-buddy/LICENSE) © Sithija Harshana Jayasinghe
