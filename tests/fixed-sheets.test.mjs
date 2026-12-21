// A full-screen pop-up (position: fixed) is laid out against the nearest
// ancestor that holds a transform, not the screen. Every dashboard section is
// wrapped in .animate-pl-fade-up, so that animation must let go when it ends.
// (21 December 2026: "Take an order" was cut off behind the phone's tab bar.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../src/index.css', import.meta.url)), 'utf8');

test('the section fade-up never keeps its transform, so pop-ups inside it fill the screen', () => {
  const rule = css.match(/\.animate-pl-fade-up\s*\{([^}]*)\}/)[1];
  assert.match(rule, /animation: pl-fade-up [^;]*\bbackwards;/);
  assert.doesNotMatch(rule, /\b(both|forwards)\b/);
});
