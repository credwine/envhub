'use strict';

const readline = require('readline');

// ANSI color codes
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  white: '\x1b[37m',
};

function colorize(color, text) {
  return `${colors[color]}${text}${colors.reset}`;
}

function success(msg) {
  return colorize('green', msg);
}

function error(msg) {
  return colorize('red', msg);
}

function warning(msg) {
  return colorize('yellow', msg);
}

function info(msg) {
  return colorize('cyan', msg);
}

function dim(msg) {
  return colorize('dim', msg);
}

function bold(msg) {
  return colorize('bold', msg);
}

/**
 * Prompt user for a password with hidden input.
 * Supports ENVHUB_PASSWORD env var for CI/CD.
 * @param {string} prompt
 * @returns {Promise<string>}
 */
function askPassword(prompt = 'Password: ') {
  // CI/CD mode: use env var
  if (process.env.ENVHUB_PASSWORD) {
    return Promise.resolve(process.env.ENVHUB_PASSWORD);
  }

  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    // Attempt raw mode for hidden input
    if (process.stdin.isTTY) {
      process.stdout.write(prompt);
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.setEncoding('utf8');

      let password = '';
      const onData = (ch) => {
        const c = ch.toString();
        if (c === '\n' || c === '\r' || c === '\u0004') {
          process.stdin.setRawMode(false);
          process.stdin.removeListener('data', onData);
          process.stdin.pause();
          process.stdout.write('\n');
          rl.close();
          resolve(password);
        } else if (c === '\u0003') {
          // Ctrl+C
          process.stdin.setRawMode(false);
          process.stdin.removeListener('data', onData);
          rl.close();
          reject(new Error('User cancelled'));
        } else if (c === '\u007F' || c === '\b') {
          // Backspace
          if (password.length > 0) {
            password = password.slice(0, -1);
          }
        } else {
          password += c;
        }
      };
      process.stdin.on('data', onData);
    } else {
      // Non-TTY: read line normally
      rl.question(prompt, (answer) => {
        rl.close();
        resolve(answer);
      });
    }
  });
}

/**
 * Mask a value for display. Shows first 2 and last 2 chars if long enough.
 * @param {string} value
 * @returns {string}
 */
function maskValue(value) {
  if (!value || value.length <= 6) {
    return '******';
  }
  return value.slice(0, 2) + '*'.repeat(Math.min(value.length - 4, 20)) + value.slice(-2);
}

/**
 * Format data as a simple table.
 * @param {string[]} headers
 * @param {string[][]} rows
 * @returns {string}
 */
function formatTable(headers, rows) {
  const allRows = [headers, ...rows];
  const colWidths = headers.map((h, i) => {
    return Math.max(h.length, ...rows.map(r => (r[i] || '').length));
  });

  const separator = colWidths.map(w => '-'.repeat(w + 2)).join('+');
  const formatRow = (row) => {
    return row.map((cell, i) => ` ${(cell || '').padEnd(colWidths[i])} `).join('|');
  };

  const lines = [];
  lines.push(formatRow(headers));
  lines.push(separator);
  for (const row of rows) {
    lines.push(formatRow(row));
  }
  return lines.join('\n');
}

/**
 * Calculate Shannon entropy of a string.
 * @param {string} str
 * @returns {number}
 */
function shannonEntropy(str) {
  if (!str || str.length === 0) return 0;
  const freq = {};
  for (const ch of str) {
    freq[ch] = (freq[ch] || 0) + 1;
  }
  let entropy = 0;
  const len = str.length;
  for (const ch in freq) {
    const p = freq[ch] / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

/**
 * Parse CLI arguments into a structured object.
 * @param {string[]} argv
 * @returns {{ command: string, args: string[], flags: object }}
 */
function parseArgs(argv) {
  const rawArgs = argv.slice(2);
  const positional = [];
  const flags = {};

  // Find -- separator for inject command
  const dashDashIndex = rawArgs.indexOf('--');
  const mainArgs = dashDashIndex >= 0 ? rawArgs.slice(0, dashDashIndex) : rawArgs;
  const trailingArgs = dashDashIndex >= 0 ? rawArgs.slice(dashDashIndex + 1) : [];

  // Parse all args, separating flags from positional
  for (let i = 0; i < mainArgs.length; i++) {
    const arg = mainArgs[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      // Check if next arg is a value (not another flag)
      if (i + 1 < mainArgs.length && !mainArgs[i + 1].startsWith('--')) {
        flags[key] = mainArgs[i + 1];
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }

  // First positional arg is the command
  const command = positional.shift() || '';

  return { command, args: positional, flags, trailing: trailingArgs };
}

module.exports = {
  colors,
  colorize,
  success,
  error,
  warning,
  info,
  dim,
  bold,
  askPassword,
  maskValue,
  formatTable,
  shannonEntropy,
  parseArgs,
};
