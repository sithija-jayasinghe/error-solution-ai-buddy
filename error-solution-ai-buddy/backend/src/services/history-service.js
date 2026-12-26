/**
 * Error History Service - Stores and retrieves past errors
 * 
 * WHY JSON file instead of SQLite:
 * 1. No native compilation needed (works on all systems without Visual Studio)
 * 2. Simple to understand and debug
 * 3. Good enough for local history
 * 4. Can be upgraded to SQLite later if needed
 * 
 * This service allows:
 * - Saving errors and their explanations for later reference
 * - Searching past errors ("have I seen this before?")
 * - Learning which errors are most common
 */

import { join } from 'path';
import { homedir } from 'os';
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from 'fs';
import { redactSecrets } from './sanitize.js';

/**
 * Remove passwords, tokens and keys from every text field of an entry
 */
function redactEntry(entry) {
  return Object.fromEntries(Object.entries(entry).map(([key, value]) => [key, redactSecrets(value)]));
}

/**
 * What makes two errors the same: language, type and message. Numbers are
 * ignored, so a different port, line or id is still the same error.
 */
function errorKey({ language, errorType, errorMessage, errorFull }) {
  const message = errorType
    ? errorMessage ?? ''
    : errorFull?.split('\n').find(line => /error|exception|fail|fatal/i.test(line))?.trim();
  if (message === undefined) return null;
  return [language, errorType, message.replace(/\d+/g, '#')].join('|');
}

/** The key of an error that is not saved yet. Saved text is redacted, so this is too. */
export function keyOf(error) {
  return errorKey(redactEntry({ ...error, errorFull: error.fullText }));
}

export class HistoryService {
  constructor(filePath = null) {
    // Default location: ~/.errbuddy/history.json
    if (!filePath) {
      const errbuddyDir = join(homedir(), '.errbuddy');
      if (!existsSync(errbuddyDir)) {
        mkdirSync(errbuddyDir, { recursive: true });
      }
      filePath = join(errbuddyDir, 'history.json');
    }

    this.filePath = filePath;
    this.data = this.load();
  }

  /**
   * Load history from file
   */
  load() {
    try {
      if (existsSync(this.filePath)) {
        const content = readFileSync(this.filePath, 'utf-8');
        const data = JSON.parse(content);
        // Versions before 1.2.1 stored errors unredacted, so clean old entries
        // too. They are written back the next time an error is saved.
        data.errors = data.errors.map(redactEntry);
        return data;
      }
    } catch (err) {
      // Silently fail and use default
    }
    
    // Return default structure
    return {
      errors: [],
      nextId: 1
    };
  }

  /**
   * Save history to file
   */
  save() {
    try {
      // Write a new file and swap it in, so another run never reads a
      // half-written one. Only the current user can read it.
      const tempPath = `${this.filePath}.${process.pid}.tmp`;
      writeFileSync(tempPath, JSON.stringify(this.data, null, 2), { mode: 0o600 });
      renameSync(tempPath, this.filePath);
    } catch (err) {
      // Silently fail - history is not critical
    }
  }

  /**
   * Save an error and its explanation
   */
  saveError(error, explanation, command = null) {
    // Other runs may have saved errors since this one started (a server can
    // run all day), so add to the latest file instead of overwriting it
    this.data = this.load();

    const fullText = redactSecrets(error.fullText) || null;
    const entry = redactEntry({
      id: this.data.nextId++,
      timestamp: new Date().toISOString(),
      language: error.language || null,
      errorType: error.errorType || null,
      errorMessage: error.errorMessage || null,
      errorFull: fullText && fullText.length > 2000 ? fullText.substring(0, 2000) + '... (truncated)' : fullText,
      filePath: error.file || null,
      lineNumber: error.line || null,
      explanationWhat: explanation?.what || null,
      explanationWhy: explanation?.why || null,
      explanationFix: explanation?.fix || null,
      explanationExample: explanation?.example || null,
      command: command,
      helpful: null
    });

    this.data.errors.push(entry);
    
    // Keep only last 500 errors to prevent file from growing too large
    if (this.data.errors.length > 500) {
      this.data.errors = this.data.errors.slice(-500);
    }
    
    this.save();
    return entry.id;
  }

  /**
   * Mark an explanation as helpful or not
   */
  markHelpful(id, helpful) {
    this.data = this.load();
    const entry = this.data.errors.find(e => e.id === id);
    if (entry) {
      entry.helpful = helpful;
      this.save();
    }
  }

  /**
   * Save what fixed an error
   * @param fix - {folder, files: [{path, changes}]}, without secrets
   */
  saveFix(id, fix) {
    this.data = this.load();
    const entry = this.data.errors.find(e => e.id === id);
    if (entry) {
      entry.fix = fix;
      this.save();
    }
  }

  /**
   * Get recent errors
   */
  getRecent(limit = 10) {
    return this.data.errors
      .slice(-limit)
      .reverse();
  }

  /**
   * Get one error by its number
   */
  getById(id) {
    return this.data.errors.find(e => e.id === id) ?? null;
  }

  /**
   * Search errors by type, message, output or command
   */
  search(query, limit = 20) {
    const lowerQuery = query.toLowerCase();
    return this.data.errors
      .filter(e => [e.errorType, e.errorMessage, e.errorFull, e.command]
        .some(text => text?.toLowerCase().includes(lowerQuery)))
      .slice(-limit)
      .reverse();
  }

  /**
   * Find similar errors (useful for "have I seen this before?")
   */
  findSimilar(errorType, language) {
    return this.data.errors
      .filter(e => e.errorType === errorType && e.language === language)
      .slice(-5)
      .reverse();
  }

  /**
   * Find earlier times this same error was saved, newest first
   */
  findSame(error) {
    const key = keyOf(error);
    if (!key) return [];
    return this.load().errors.filter(e => errorKey(e) === key).reverse();
  }

  /**
   * Get error statistics
   */
  getStats() {
    const errors = this.data.errors;
    
    // Count by language
    const byLanguage = {};
    errors.forEach(e => {
      if (e.language) {
        byLanguage[e.language] = (byLanguage[e.language] || 0) + 1;
      }
    });

    // Count by error type
    const byType = {};
    errors.forEach(e => {
      if (e.errorType) {
        byType[e.errorType] = (byType[e.errorType] || 0) + 1;
      }
    });

    // Sort and format
    const sortedByLanguage = Object.entries(byLanguage)
      .map(([language, count]) => ({ language, count }))
      .sort((a, b) => b.count - a.count);

    const sortedByType = Object.entries(byType)
      .map(([errorType, count]) => ({ errorType, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Helpful stats
    const helpful = errors.filter(e => e.helpful === true).length;
    const notHelpful = errors.filter(e => e.helpful === false).length;
    const noFeedback = errors.filter(e => e.helpful === null).length;

    return {
      total: errors.length,
      byLanguage: sortedByLanguage,
      topErrors: sortedByType,
      feedback: { helpful, notHelpful, noFeedback }
    };
  }

  /**
   * Clear all history
   */
  clearHistory() {
    this.data = { errors: [], nextId: 1 };
    this.save();
  }
}
