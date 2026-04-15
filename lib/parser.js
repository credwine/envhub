'use strict';

/**
 * Parse a .env file string into a key-value object.
 * Compatible with dotenv format:
 * - KEY=VALUE
 * - KEY="quoted value"
 * - KEY='single quoted'
 * - KEY="multi\nline"
 * - export KEY=VALUE
 * - Comments (#) and empty lines are skipped
 * - Handles = in values
 * - Handles spaces around =
 *
 * @param {string} content - The .env file content
 * @returns {Object<string, string>} Parsed key-value pairs
 */
function parse(content) {
  const result = {};
  if (!content) return result;

  const lines = content.split(/\r?\n/);
  let i = 0;

  while (i < lines.length) {
    let line = lines[i].trim();
    i++;

    // Skip empty lines and comments
    if (!line || line.startsWith('#')) {
      continue;
    }

    // Strip "export " prefix
    if (line.startsWith('export ')) {
      line = line.slice(7).trim();
    }

    // Find the first = sign
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (!key) continue;

    // Handle quoted values
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      // Single-line quoted value
      value = value.slice(1, -1);
    } else if (value.startsWith('"') && !value.endsWith('"')) {
      // Multiline double-quoted value
      const parts = [value.slice(1)];
      while (i < lines.length) {
        const nextLine = lines[i];
        i++;
        if (nextLine.trimEnd().endsWith('"')) {
          parts.push(nextLine.trimEnd().slice(0, -1));
          break;
        } else {
          parts.push(nextLine);
        }
      }
      value = parts.join('\n');
    } else if (value.startsWith("'") && !value.endsWith("'")) {
      // Multiline single-quoted value
      const parts = [value.slice(1)];
      while (i < lines.length) {
        const nextLine = lines[i];
        i++;
        if (nextLine.trimEnd().endsWith("'")) {
          parts.push(nextLine.trimEnd().slice(0, -1));
          break;
        } else {
          parts.push(nextLine);
        }
      }
      value = parts.join('\n');
    }

    // Process escape sequences in double-quoted values
    value = value.replace(/\\n/g, '\n')
                 .replace(/\\r/g, '\r')
                 .replace(/\\t/g, '\t')
                 .replace(/\\"/g, '"')
                 .replace(/\\'/g, "'")
                 .replace(/\\\\/g, '\\');

    result[key] = value;
  }

  return result;
}

/**
 * Serialize a key-value object to .env format.
 * @param {Object<string, string>} obj
 * @returns {string}
 */
function stringify(obj) {
  const lines = [];
  for (const [key, value] of Object.entries(obj)) {
    if (value.includes('\n') || value.includes('"') || value.includes("'") || value.includes(' ')) {
      // Quote values that contain special characters
      const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
      lines.push(`${key}="${escaped}"`);
    } else {
      lines.push(`${key}=${value}`);
    }
  }
  return lines.join('\n') + '\n';
}

module.exports = { parse, stringify };
