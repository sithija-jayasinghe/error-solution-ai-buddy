# Changelog

All notable changes to error-solution-ai-buddy are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.6.1] - 2026-12-26

### Fixed
- `ERRBUDDY_SAVE_FIXES=off` now also hides fixes that were saved before it was turned off.

## [1.6.0] - 2026-12-26

### Added
- When an error comes back, you see what you changed the last time you fixed it. This works without AI, and also with `why`. To do this, the files named in an error are copied to `~/.errbuddy` until the command works again (7 days at most), and only the changed lines are kept. Secrets are removed, and nothing is sent anywhere. Turn it off with `ERRBUDDY_SAVE_FIXES=off`.

## [1.5.0] - 2026-12-26

### Changed
- The built-in explanation is now always shown first, with the AI answer below it, so a wrong AI answer can't hide a correct explanation.
- The default local model is now `qwen2.5-coder:1.5b` (about 1 GB). It gave useful answers for about half of our test errors, while the old one gave almost none. If you only have another model, that one is still used. To switch: `ollama pull qwen2.5-coder:1.5b`.
- Local AI now has 60 seconds to answer instead of 30, for slower computers.
- AI answers are shorter and arrive faster, in about half the time with `qwen2.5-coder:1.5b` in our tests.
- New or better built-in explanations for changing a `const`, invalid JSON, and a missing `await`.

### Fixed
- AI answers with Markdown headings, such as `**WHAT**:`, are now shown in the right sections.
- Line numbers no longer show up in the AI's code examples.
- Having only another size of the chosen model, such as `qwen2.5-coder:3b`, no longer makes the AI fail. That size is used instead.

## [1.4.1] - 2026-12-25

### Fixed
- Local AI now also sees your code when a folder name contains a space, brackets or another special character. On Windows, this was missing for every error in an ES module.

## [1.4.0] - 2026-12-25

### Added
- Local AI now sees the few lines of code around the error, so it can explain your actual code. Only source files in the current folder are read, and secrets are removed. Turn it off with `--no-code`. Gemini never gets code unless you add `--code`.
- Type `why` after a command fails to have it explained, without a prefix. Set it up for zsh or bash with `errbuddy init`. It asks before running the command again.
- "Command not found" errors are explained offline, with the right next step for common tools such as `python`, `tsc` and `docker`.

### Fixed
- Secrets with names like `SECRET_KEY`, `access_key` and `private_key` are now removed from AI requests and the history file.

## [1.3.0] - 2026-12-24

### Added
- Pipe input: `npm run build 2>&1 | errbuddy` or `errbuddy < error.log` explains the error in the text.
- When an error comes back, you're told how often you've seen it and how to open the last one. Without AI, an explanation saved earlier is shown again.
- `errbuddy history` lists past errors. Add words to search, `--id 12` to open one, or `--stats` for your most common errors.
- Python errors are recognized, including chained tracebacks and pytest failures, with built-in explanations for 20 common error types. A missing module shows its real install name, such as `opencv-python` for `cv2`.
- TypeScript compiler errors are recognized, in both formats that `tsc` prints, with built-in explanations for 21 common error codes.
- Built-in explanations show the file and line of the error in your own code.

### Fixed
- The file and line of JavaScript errors were always saved as blank in the history.

## [1.2.2] - 2026-12-24

### Fixed
- Commands running at the same time no longer overwrite each other's saved errors in the history file.

## [1.2.1] - 2026-12-24

### Added
- Errors from servers and watchers are explained while they are still running. The same error isn't explained again for five minutes.

### Fixed
- Arguments with quotes, spaces or shell characters now reach your command unchanged, for example `errbuddy node -e "console.log('a b')"`.
- Errors printed on stdout, as `tsc` and many test runners do, are now explained when the command fails.
- A successful command that only mentions errors ("0 errors") no longer gets an explanation. One that logs a real stack trace still does.
- Long output is cut around the error instead of after the first 2000 characters, which could drop the error itself.
- Ctrl+C lets your command shut down cleanly, a killed command no longer reports success, and a missing command exits with 127.

### Security
- Passwords, tokens and keys are removed before an error is saved to `~/.errbuddy/history.json`, and only your user can read the file. Existing entries are cleaned the next time an error is saved.
- More kinds of secrets are removed before an error is sent to an AI: credentials in URLs, bearer tokens, private keys, and common token formats.

## [1.2.0] - 2026-12-24

### Added
- `error-solution-ai-buddy` now works as a command, matching the npm package name. `errbuddy` keeps working as a short alias.

### Changed
- The project now uses one name everywhere: `error-solution-ai-buddy`. The GitHub repository was renamed to match (github.com/sithija-jayasinghe/error-solution-ai-buddy). Old links redirect automatically.

## [1.1.1] - 2026-10-27

### Changed
- The GitHub repository is now named `errbuddy` (github.com/sithija-jayasinghe/errbuddy). Old links redirect automatically.
- Cleaned up the `bin` entry in `package.json` so npm no longer warns when publishing.

## [1.1.0] - 2026-10-27

### Added
- **Gemini as an optional cloud AI provider** for machines that can't run a local model. Use `--provider gemini` (or set `ERRBUDDY_PROVIDER=gemini`) with a free `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/apikey). Ollama stays the default, and the cloud is only used when you ask for it.
- `errbuddy config` now shows the active provider, the model, and whether an API key is set.
- When Ollama isn't found, errbuddy now suggests the cloud option alongside the Ollama setup steps.

### Fixed
- `errbuddy --version` always printed `1.0.0`; it now shows the installed version.
- AI answers with numbered steps or bullet points lost their line breaks and wrapped in odd places.
- Code examples from the AI showed Markdown fences such as ` ```javascript `.

### Changed
- Ollama and Gemini share one prompt and one response parser, so prompt improvements apply to both.

## [1.0.2] - 2026-10-25

### Changed
- The README on npm now includes the demo GIF.

## [1.0.1] - 2026-10-25

### Changed
- Rewrote the README: quick start, options, supported languages, privacy and troubleshooting.
- Removed documentation for a `~/.errbuddy/config.json` file that errbuddy never read.

## [1.0.0] - 2026-10-25

First release on npm.

### Added
- `errbuddy <command>` runs any command and explains its errors, with support for JavaScript/Node.js, Java and C#/.NET.
- Local AI explanations through Ollama (default model `qwen2.5:0.5b`), with built-in pattern matching when Ollama isn't running.
- File paths and anything that looks like a secret are removed before an error reaches the AI.
- Local error history in `~/.errbuddy/history.json`.
- Options `--model`, `--offline` and `--no-ai`, and the `examples` and `config` commands.

[Unreleased]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.6.1...HEAD
[1.6.1]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.4.1...v1.5.0
[1.4.1]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.2.2...v1.3.0
[1.2.2]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/sithija-jayasinghe/error-solution-ai-buddy/releases/tag/v1.0.0
