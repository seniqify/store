// Photos on a booking: what the function takes (shared/booking-photo.mjs) and how
// the function is put together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pictureType, readPicture, readPhotoRequest, MAX_PHOTO_BYTES } from '../shared/booking-photo.mjs';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8').replace(/\r/g, '');
const T = '11111111-2222-3333-4444-555555555555';
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
const url = (b, type = 'jpeg') => `data:image/${type};base64,${Buffer.from(b).toString('base64')}`;

test('only real pictures get in, whatever their name says', () => {
  assert.deepEqual(pictureType(JPG), { ext: 'jpg', type: 'image/jpeg' });
  assert.equal(readPicture(url(JPG)).ext, 'jpg');
  assert.equal(readPicture(url(JPG, 'png')).type, 'image/jpeg', 'the bytes decide');
  assert.equal(readPicture(url(Buffer.from('<svg onload=alert(1)></svg>'))), null);
  assert.equal(readPicture('data:text/html;base64,AAAA'), null); assert.equal(readPicture(null), null); assert.equal(readPicture('https://x.example/a.jpg'), null);
  assert.equal(readPicture(url(Buffer.concat([JPG, Buffer.alloc(MAX_PHOTO_BYTES)]))), null, 'too big');
});

test('a request needs the right link for who it comes from', () => {
  assert.deepEqual(readPhotoRequest({ action: 'add', by: 'booking', key: T, kind: 'after' }), { action: 'add', by: 'booking', key: T, id: null, pin: null, kind: 'after', file: null });
  assert.equal(readPhotoRequest({ action: 'add', by: 'booking', key: 'abc' }), null);
  assert.equal(readPhotoRequest({ action: 'add', by: 'work', key: 'a'.repeat(32) }), null, 'which job?');
  assert.ok(readPhotoRequest({ action: 'add', by: 'work', key: 'a'.repeat(32), id: T }));
  assert.equal(readPhotoRequest({ action: 'add', by: 'shop', key: 'my-shop', id: T, pin: '1234' }), null, 'a PIN comes hashed');
  assert.ok(readPhotoRequest({ action: 'add', by: 'shop', key: 'my-shop', id: T, pin: 'a'.repeat(64) }));
  assert.equal(readPhotoRequest({ action: 'remove', by: 'booking', key: T, file: '../../x' }), null);
  assert.equal(readPhotoRequest({ action: 'look', by: 'booking', key: T }), null);
});

test('the function checks the link before it touches a file, and tidies up after a refusal', () => {
  const src = read('supabase/functions/booking-photo/index.ts');
  assert.ok(src.indexOf("rpc('verify_store_pin'") < src.indexOf("rpc('svc_photo_who'"));
  assert.ok(src.indexOf("rpc('svc_photo_who'") < src.indexOf('.upload('));
  assert.match(src, /crypto\.randomUUID\(\)/);
  assert.match(src, /if \(addErr\) \{\n\s+await supabase\.storage\.from\(PHOTO_BUCKET\)\.remove\(\[file\]\)/);
  assert.match(read('supabase/functions/admin-system/index.ts'), /const BUCKETS = \[[^\]]*'booking-photos'\]/, '"Delete for good" empties this place too');
});

test('the message function takes a message only when it has its template, and never logs a link', () => {
  const src = read('supabase/functions/booking-messages/index.ts');
  assert.ok(src.indexOf('sameSecret(') < src.indexOf("rpc('svc_msg_claim'"));
  assert.ok(src.indexOf("skipped: 'not_configured'") < src.indexOf("rpc('svc_msg_claim'"));
  assert.doesNotMatch(src, /console\.\w+\([^)]*urls/);
});
