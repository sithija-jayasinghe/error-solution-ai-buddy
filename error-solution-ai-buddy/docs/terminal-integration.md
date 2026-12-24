# Terminal Integration Guide

This document explains how Error Buddy integrates with different terminals and shells.

## How Terminal Output Works

### Understanding stdout vs stderr

Every program has three standard streams:

```
┌─────────────────────────────────────────────────────────────┐
│                         Program                              │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│   stdin (0)  ← User input (keyboard)                        │
│   stdout (1) → Normal output (console.log, System.out)      │
│   stderr (2) → Error output (exceptions, warnings)          │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

Error Buddy checks **stderr** first, because that's where errors usually go. If a command fails, it also checks **stdout**, because compilers such as `tsc` and many test runners print errors there.

## Process Spawning

### How We Run Your Command

```javascript
const child = spawn(command, args, {  // from cross-spawn
  stdio: ['inherit', 'pipe', 'pipe'],
  env: { ...process.env, FORCE_COLOR: '1' }
});
```

Breaking this down:

| Option | Value | Meaning |
|--------|-------|---------|
| `stdio[0]` | `'inherit'` | You can type input normally |
| `stdio[1]` | `'pipe'` | We capture stdout, then forward it |
| `stdio[2]` | `'pipe'` | We capture stderr for analysis |
| `FORCE_COLOR` | `'1'` | Preserve colored output |

Your shell has already handled quotes and wildcards, so arguments are passed on exactly as received. A shell is used only when you give a whole command line as one argument, such as `"npm run build && npm test"`.

### Why `shell: true`?

Without it, commands like `npm start` fail on Windows because `npm` is actually `npm.cmd`.

With `shell: true`:
- Windows: Uses `cmd.exe`
- macOS/Linux: Uses `/bin/sh`

## Terminal Compatibility

### Tested Terminals

| Terminal | Platform | Status | Notes |
|----------|----------|--------|-------|
| Windows Terminal | Windows | ✅ | Full emoji support |
| PowerShell | Windows | ✅ | Works great |
| CMD | Windows | ⚠️ | Limited emoji |
| iTerm2 | macOS | ✅ | Full support |
| Terminal.app | macOS | ✅ | Full support |
| GNOME Terminal | Linux | ✅ | Full support |
| VS Code Terminal | All | ✅ | Native support |

### Color Support

We use [chalk](https://github.com/chalk/chalk) for colors, which auto-detects:
- If terminal supports colors
- 256 color vs 16 color
- True color (16 million colors)

```javascript
// chalk automatically handles this:
chalk.cyan('text')  // → Works in all color terminals
```

## Shell-Specific Tips

### PowerShell (Windows)

```powershell
# Create an alias for faster typing
function eb { error-solution-ai-buddy $args }

# Add to your $PROFILE for persistence
notepad $PROFILE
# Add: function eb { error-solution-ai-buddy $args }
```

### Bash (macOS/Linux)

```bash
# Create an alias
alias eb='error-solution-ai-buddy'

# Add to ~/.bashrc or ~/.zshrc for persistence
echo "alias eb='error-solution-ai-buddy'" >> ~/.bashrc
source ~/.bashrc
```

### Zsh (macOS default)

```zsh
# Add to ~/.zshrc
alias eb='error-solution-ai-buddy'

# Or create a function that wraps common commands
node() { error-solution-ai-buddy node "$@" }
npm() { error-solution-ai-buddy npm "$@" }
```

## Exit Codes

Error Buddy preserves exit codes from your command:

```bash
$ error-solution-ai-buddy node working-app.js
# Output here
$ echo $?
0

$ error-solution-ai-buddy node broken-app.js
# Error + explanation here
$ echo $?
1
```

This means:
- CI/CD pipelines still work
- Scripts can check for failure
- Your existing workflow isn't broken

## Environment Variables

### Passed Through

All your environment variables are passed to the child process:
- `PATH` - So commands work
- `HOME` - So configs load
- `NODE_ENV` - So your app runs correctly
- Everything else - Your .env files work

### Added by Error Buddy

| Variable | Value | Purpose |
|----------|-------|---------|
| `FORCE_COLOR` | `'1'` | Keep colored output |

## Signal Handling

Your terminal sends `Ctrl+C` to your program as well as to Error Buddy. Error Buddy waits for your program to finish shutting down, then exits with the same code. Outside a terminal, it passes `SIGINT` and `SIGTERM` on to your program.

This means:
- `Ctrl+C` stops both Error Buddy and your program
- `Ctrl+Z` suspends correctly (Unix)
- Your program can handle signals normally

## Performance Impact

### Overhead Measurements

| Metric | Without Error Buddy | With Error Buddy | Overhead |
|--------|---------------------|------------------|----------|
| Startup | 0ms | ~100ms | 100ms |
| stdout latency | 0ms | <1ms | Negligible |
| stderr latency | 0ms | <5ms | Minimal |
| Memory | 0MB | ~50MB | Node.js runtime |

The ~100ms startup is Node.js loading. For long-running processes (servers, build tools), this is negligible.

## Troubleshooting

### "Command not found"

```bash
# Check if error-solution-ai-buddy is installed
which error-solution-ai-buddy  # Unix
where error-solution-ai-buddy  # Windows

# If not found, reinstall:
npm link  # In the project directory
```

### Colors not showing

```bash
# Force color mode
error-solution-ai-buddy --color node app.js

# Or set environment variable
FORCE_COLOR=1 error-solution-ai-buddy node app.js
```

### Output is garbled

Some programs detect they're not in a real TTY and change output format. Try:

```bash
# Force TTY mode (if available in your terminal)
script -q /dev/null error-solution-ai-buddy node app.js  # Unix
```

### Interactive programs not working

If a program needs interactive input (like `npm init`):

```bash
# This should work (stdin is inherited)
error-solution-ai-buddy npm init

# If issues, run without error-solution-ai-buddy for interactive setup
npm init
```

## Advanced: Creating Shell Integration

For shells that support it, you can auto-wrap commands:

### Zsh (preexec hook)

```zsh
# Add to ~/.zshrc
preexec() {
  # Only wrap certain commands
  case "$1" in
    node*|npm*|java*|dotnet*)
      eval "error-solution-ai-buddy $1"
      return 1  # Don't run original
      ;;
  esac
}
```

### PowerShell (Set-PSReadLineKeyHandler)

```powershell
# Experimental: Override Enter key
Set-PSReadLineKeyHandler -Key Enter -ScriptBlock {
  $line = $null
  [Microsoft.PowerShell.PSConsoleReadLine]::GetBufferState([ref]$line, [ref]$null)
  
  if ($line -match '^(node|npm|java|dotnet)') {
    [Microsoft.PowerShell.PSConsoleReadLine]::RevertLine()
    [Microsoft.PowerShell.PSConsoleReadLine]::Insert("error-solution-ai-buddy $line")
  }
  [Microsoft.PowerShell.PSConsoleReadLine]::AcceptLine()
}
```

⚠️ **Warning:** Auto-wrapping can have unintended side effects. The explicit `error-solution-ai-buddy` prefix is recommended.
