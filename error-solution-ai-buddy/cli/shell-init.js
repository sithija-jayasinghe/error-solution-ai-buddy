/**
 * Shell Init - Shell code that adds the "why" command
 *
 * The user adds one line to their shell's startup file:
 *   eval "$(error-solution-ai-buddy init zsh)"
 *
 * WHY run the command again:
 * Shells don't keep the output of a command. Running it again is the only way
 * to read its error, and that is not always safe (think of a deploy), so "why"
 * shows the command and asks first. A command that doesn't exist is explained
 * without running anything.
 */

// Ctrl+C, stopped with kill, or paused with Ctrl+Z: not errors to explain
const NOT_FAILURES = '130|143|146|147|148';

/**
 * Remember the command if it failed; forget it once it works. If it was
 * explained, save what fixed it, in the background so the prompt doesn't wait.
 */
const remember = `
  case "$cmd" in ''|NAME|'NAME '*) return $code ;; esac
  case "$code" in
    0) if [ "$cmd" = "$__errbuddy_failed" ]; then __errbuddy_failed=''; fi
       if [ "$cmd" = "$__errbuddy_explained" ]; then
         __errbuddy_explained=''
         (command error-solution-ai-buddy mark-fixed "$cmd" </dev/null >/dev/null 2>&1 &)
       fi ;;
    ${NOT_FAILURES}) ;;
    *) __errbuddy_failed=$cmd; __errbuddy_code=$code ;;
  esac
  return $code`;

const why = notFoundFormat => `
NAME() {
  local first answer
  if [ -z "$__errbuddy_failed" ]; then
    echo 'NAME: no failed command to explain yet.'
    return 1
  fi
  first=\${__errbuddy_failed%%[[:space:]]*}
  case "$first" in
    *=*) ;;
    *) if [ "$__errbuddy_code" = 127 ] && ! command -v -- "$first" >/dev/null 2>&1; then
         printf '${notFoundFormat}\\n' "$first" | command error-solution-ai-buddy --from-command "$__errbuddy_failed" "$@"
         return
       fi ;;
  esac
  printf 'This runs the command again to read its error:\\n  %s\\nRun it? [y/N] ' "$__errbuddy_failed"
  read -r answer
  case "$answer" in
    y|Y|yes|Yes) __errbuddy_explained=$__errbuddy_failed
      eval "$__errbuddy_failed" 2>&1 | command error-solution-ai-buddy --from-command "$__errbuddy_failed" "$@" ;;
    *) echo 'Not run.' ;;
  esac
}
`;

const SCRIPTS = {
  zsh: `
__errbuddy_preexec() { __errbuddy_running=\${1:-$3}; }
__errbuddy_precmd() {
  local code=$? cmd=$__errbuddy_running
  __errbuddy_running=''${remember}
}
autoload -Uz add-zsh-hook
add-zsh-hook preexec __errbuddy_preexec
add-zsh-hook precmd __errbuddy_precmd
${why('zsh: command not found: %s')}`,

  bash: `
__errbuddy_prompt() {
  local code=$? cmd number
  cmd=$(HISTTIMEFORMAT= builtin history 1)
  cmd=\${cmd#"\${cmd%%[![:space:]]*}"}
  number=\${cmd%%[!0-9]*}
  cmd=\${cmd#"$number"}
  cmd=\${cmd#\\*}
  cmd=\${cmd#"\${cmd%%[![:space:]]*}"}
  # The newest entry at the first prompt is from an earlier session
  if [ -z "$__errbuddy_start" ]; then __errbuddy_start=\${number:-0}; fi
  if [ "\${number:-0}" = "$__errbuddy_start" ]; then return $code; fi${remember}
}
case "$PROMPT_COMMAND" in
  *__errbuddy_prompt*) ;;
  *) PROMPT_COMMAND="__errbuddy_prompt\${PROMPT_COMMAND:+; $PROMPT_COMMAND}" ;;
esac
${why('bash: %s: command not found')}`,
};

export const SHELLS = Object.keys(SCRIPTS);

const STARTUP_FILES = { zsh: '~/.zshrc', bash: '~/.bashrc' };

export function isValidName(name) {
  return /^[A-Za-z_][\w-]*$/.test(name);
}

/** Shell code for the user's startup file */
export function initScript(shell, name = 'why') {
  return SCRIPTS[shell].replaceAll('NAME', name).trimStart();
}

/** How to set it up, for someone who runs "init" by hand */
export function initInstructions(shell, commandName) {
  return `Add this line to the end of ${STARTUP_FILES[shell]}, then open a new terminal:

  eval "$(${commandName} init ${shell})"

After that, type "why" when a command fails.`;
}
