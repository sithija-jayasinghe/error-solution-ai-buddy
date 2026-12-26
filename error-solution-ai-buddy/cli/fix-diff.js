/**
 * Fix Diff - The lines that changed between a failing and a working file
 */

// More than this is a rewrite, not a fix worth showing
const MAX_CHANGED_LINES = 12;
const MAX_COMPARED_LINES = 400;

/**
 * Compare two versions of a file. Changes to spaces and empty lines don't count,
 * except for the indentation when it has a meaning, as in Python.
 * @returns {string[] | null} lines starting with "-" or "+", or null if there are too many
 */
export function changedLines(before, after, { indentation = false } = {}) {
  const isSame = (a, b) => (indentation ? a.trimEnd() === b.trimEnd() : a.trim() === b.trim());
  let start = 0;
  while (start < before.length && start < after.length && isSame(before[start], after[start])) start++;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && isSame(before[endBefore - 1], after[endAfter - 1])) {
    endBefore--;
    endAfter--;
  }
  const old = before.slice(start, endBefore).filter(line => line.trim());
  const now = after.slice(start, endAfter).filter(line => line.trim());
  if (old.length > MAX_COMPARED_LINES || now.length > MAX_COMPARED_LINES) return null;

  // common[i][j]: how many lines old[i..] and now[j..] have in common, in order
  const common = Array.from({ length: old.length + 1 }, () => new Array(now.length + 1).fill(0));
  for (let i = old.length - 1; i >= 0; i--) {
    for (let j = now.length - 1; j >= 0; j--) {
      common[i][j] = isSame(old[i], now[j]) ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }

  const changes = [];
  let i = 0;
  let j = 0;
  while (i < old.length || j < now.length) {
    if (i < old.length && j < now.length && isSame(old[i], now[j])) {
      i++;
      j++;
    } else if (i < old.length && (j === now.length || common[i + 1][j] >= common[i][j + 1])) {
      changes.push(`-${old[i++]}`);
    } else {
      changes.push(`+${now[j++]}`);
    }
  }
  return changes.length > MAX_CHANGED_LINES ? null : changes;
}
