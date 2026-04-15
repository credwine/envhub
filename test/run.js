'use strict';

const path = require('path');
const fs = require('fs');

const testFiles = [
  'crypto.test.js',
  'parser.test.js',
  'vault.test.js',
  'scanner.test.js',
  'injector.test.js',
  'cli.test.js',
];

let totalPassed = 0;
let totalFailed = 0;
let totalSuites = 0;
const failures = [];

function runTestFile(filePath) {
  const suiteName = path.basename(filePath);
  totalSuites++;

  let suitePassed = 0;
  let suiteFailed = 0;

  // Each test file exports a function that takes the test helpers
  const tests = [];

  global.describe = function (name, fn) {
    console.log(`\n  \x1b[1m${name}\x1b[0m`);
    fn();
  };

  global.it = function (name, fn) {
    tests.push({ name, fn });
  };

  global.assert = function (condition, message) {
    if (!condition) throw new Error(message || 'Assertion failed');
  };

  global.assertEqual = function (actual, expected, message) {
    if (actual !== expected) {
      throw new Error(
        message || `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
      );
    }
  };

  global.assertDeepEqual = function (actual, expected, message) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a !== e) {
      throw new Error(message || `Expected ${e}, got ${a}`);
    }
  };

  global.assertThrows = function (fn, message) {
    let threw = false;
    try {
      fn();
    } catch (e) {
      threw = true;
    }
    if (!threw) throw new Error(message || 'Expected function to throw');
  };

  global.assertRejects = async function (fn, message) {
    let threw = false;
    try {
      await fn();
    } catch (e) {
      threw = true;
    }
    if (!threw) throw new Error(message || 'Expected promise to reject');
  };

  // Load the test file
  try {
    require(filePath);
  } catch (err) {
    console.log(`\x1b[31m  LOAD ERROR: ${suiteName}: ${err.message}\x1b[0m`);
    console.log(err.stack);
    totalFailed++;
    failures.push({ suite: suiteName, test: 'LOAD', error: err.message });
    return;
  }

  // Run collected tests
  const runTests = async () => {
    for (const test of tests) {
      try {
        const result = test.fn();
        if (result && typeof result.then === 'function') {
          await result;
        }
        console.log(`    \x1b[32m[PASS]\x1b[0m ${test.name}`);
        suitePassed++;
        totalPassed++;
      } catch (err) {
        console.log(`    \x1b[31m[FAIL]\x1b[0m ${test.name}`);
        console.log(`           ${err.message}`);
        suiteFailed++;
        totalFailed++;
        failures.push({ suite: suiteName, test: test.name, error: err.message });
      }
    }

    // Clear tests for next file
    tests.length = 0;
  };

  return runTests();
}

async function main() {
  console.log('\x1b[1menvhub test suite\x1b[0m');
  console.log('='.repeat(50));

  for (const file of testFiles) {
    const filePath = path.join(__dirname, file);
    if (!fs.existsSync(filePath)) {
      console.log(`\n\x1b[33m  SKIP: ${file} (not found)\x1b[0m`);
      continue;
    }
    await runTestFile(filePath);
  }

  console.log('\n' + '='.repeat(50));
  console.log(`\x1b[1mResults:\x1b[0m ${totalPassed} passed, ${totalFailed} failed (${totalSuites} suites)`);

  if (failures.length > 0) {
    console.log('\n\x1b[31mFailures:\x1b[0m');
    for (const f of failures) {
      console.log(`  ${f.suite} > ${f.test}: ${f.error}`);
    }
  }

  console.log('');
  process.exit(totalFailed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(`Fatal error: ${err.message}`);
  console.error(err.stack);
  process.exit(1);
});
