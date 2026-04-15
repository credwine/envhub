'use strict';

const { parse, stringify } = require('../lib/parser');

describe('parser', () => {
  it('parse standard KEY=VALUE', () => {
    const result = parse('DATABASE_URL=postgres://localhost/mydb');
    assertEqual(result.DATABASE_URL, 'postgres://localhost/mydb');
  });

  it('parse double-quoted values', () => {
    const result = parse('MESSAGE="hello world"');
    assertEqual(result.MESSAGE, 'hello world');
  });

  it('parse single-quoted values', () => {
    const result = parse("API_KEY='abc123'");
    assertEqual(result.API_KEY, 'abc123');
  });

  it('parse multiline values', () => {
    const input = 'CERT="line1\nline2\nline3"';
    const result = parse(input);
    assertEqual(result.CERT, 'line1\nline2\nline3');
  });

  it('skip comments', () => {
    const input = '# This is a comment\nKEY=value\n# Another comment';
    const result = parse(input);
    assertEqual(Object.keys(result).length, 1);
    assertEqual(result.KEY, 'value');
  });

  it('skip empty lines', () => {
    const input = '\n\nKEY1=val1\n\n\nKEY2=val2\n\n';
    const result = parse(input);
    assertEqual(Object.keys(result).length, 2);
    assertEqual(result.KEY1, 'val1');
    assertEqual(result.KEY2, 'val2');
  });

  it('handle = in values', () => {
    const result = parse('CONNECTION=host=localhost;port=5432;db=mydb');
    assertEqual(result.CONNECTION, 'host=localhost;port=5432;db=mydb');
  });

  it('handle spaces around =', () => {
    const result = parse('KEY = value with spaces');
    assertEqual(result.KEY, 'value with spaces');
  });

  it('handle export prefix', () => {
    const result = parse('export API_KEY=secret123');
    assertEqual(result.API_KEY, 'secret123');
  });

  it('parse multiple entries', () => {
    const input = 'KEY1=val1\nKEY2=val2\nKEY3=val3';
    const result = parse(input);
    assertEqual(Object.keys(result).length, 3);
    assertEqual(result.KEY1, 'val1');
    assertEqual(result.KEY2, 'val2');
    assertEqual(result.KEY3, 'val3');
  });

  it('stringify produces valid .env output', () => {
    const obj = { KEY: 'value', DB: 'postgres://localhost' };
    const output = stringify(obj);
    assert(output.includes('KEY=value'), 'Should contain KEY=value');
    assert(output.includes('DB=postgres://localhost'), 'Should contain DB');
  });

  it('stringify quotes values with spaces', () => {
    const obj = { MSG: 'hello world' };
    const output = stringify(obj);
    assert(output.includes('MSG="hello world"'), 'Should quote value with spaces');
  });

  it('roundtrip: parse(stringify(obj)) returns original', () => {
    const original = { KEY1: 'simple', KEY2: 'with space', KEY3: 'a=b=c' };
    const output = stringify(original);
    const parsed = parse(output);
    assertEqual(parsed.KEY1, original.KEY1);
    assertEqual(parsed.KEY2, original.KEY2);
    assertEqual(parsed.KEY3, original.KEY3);
  });
});
