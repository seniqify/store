import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Nothing secret may be committed. A failure names the file, line and kind only:
// it never prints the value, because test output ends up in logs.
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const KINDS = {
  'Supabase secret key': /\bsb_secret_[\w-]{10,}|\bsbp_[a-f0-9]{20,}/,
  'Razorpay key id': /\brzp_(?:live|test)_[A-Za-z0-9]{8,}/,
  'Meta access token': /\bEAA[A-Za-z0-9]{30,}/,
  'Anthropic key': /\bsk-ant-[\w-]{20,}/,
  'Google key': /\bAIza[\w-]{30,}|\bGOCSPX-[\w-]{10,}/,
  'GitHub token': /\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_\w{30,}/,
  'AWS key': /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  'private key': /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
};
// The link alone sends WhatsApp messages, so it is a credential. Tests use fake ones.
const SENDING_LINK = /backendprod\.com\/\S*template\/[A-Za-z0-9-]{8,}\/process/;
const JWT = /eyJ[\w-]{8,}\.(eyJ[\w-]{10,})\.[\w-]{10,}/g;

export function secretsIn(text, file = '') {
  const found = [];
  text.split('\n').forEach((line, i) => {
    for (const [kind, re] of Object.entries(KINDS)) if (re.test(line)) found.push(`${file}:${i + 1} ${kind}`);
    if (!file.startsWith('tests/') && SENDING_LINK.test(line)) found.push(`${file}:${i + 1} WhatsApp sending link`);
    for (const [, body] of line.matchAll(JWT)) {
      let role = 'unreadable';
      try { role = JSON.parse(Buffer.from(body, 'base64url')).role; } catch { /* keep 'unreadable' */ }
      // The anon key is public by design: the browser needs it.
      if (role !== 'anon') found.push(`${file}:${i + 1} JWT (not the anon key)`);
    }
  });
  return found;
}

const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);

test('no secret is committed', () => {
  const found = [];
  for (const file of tracked) {
    let buf;
    try { buf = readFileSync(`${ROOT}/${file}`); } catch { continue; }   // deleted, not committed yet
    if (!buf.subarray(0, 8000).includes(0)) found.push(...secretsIn(buf.toString('utf8'), file));
  }
  assert.deepEqual(found, []);
});

test('no .env file or key file is committed', () => {
  assert.deepEqual(tracked.filter((f) => /(^|\/)\.env(\.|$)|\.(pem|p12|key|dump|har)$/i.test(f) && !f.endsWith('.env.example')), []);
});

test('the check really catches each kind, and lets the anon key through', () => {
  const jwt = (role) => ['{"alg":"HS256"}', JSON.stringify({ role }), 'signature-part'].map((s) => Buffer.from(s).toString('base64url')).join('.');
  const x = (n) => 'a1'.repeat(n);
  const bad = [`sb_secret_${x(9)}`, `rzp_live_${x(7)}`, `EAA${x(20)}`, `sk-ant-${x(12)}`, `AIza${x(17)}`, `ghp_${x(18)}`,
    `AKIA${'A1'.repeat(8)}`, `-----BEGIN ${'PRIVATE'} KEY-----`, jwt('service_role'), `https://x.backendprod.com/webhook/template/${x(5)}/process`];
  for (const s of bad) assert.equal(secretsIn(s, 'src/a.js').length, 1, s.slice(0, 8));
  assert.deepEqual(secretsIn(jwt('anon'), 'src/a.js'), []);
  for (const s of bad) assert.ok(!secretsIn(s, 'src/a.js')[0].includes(s), 'the value is not repeated');
});
