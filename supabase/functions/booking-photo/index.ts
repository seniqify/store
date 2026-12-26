import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { PHOTO_BUCKET, readPhotoRequest, readPicture } from '../../../shared/booking-photo.mjs';

// booking-photo -- photos of a job: the problem (customer), before and after (the
// person doing the work, or the shop).
//
//   { action: 'add',    by, key, id?, pin?, kind?, image }   image: data:image/jpeg;base64,...
//   { action: 'remove', by, key, id?, pin?, file }
//
// by / key: booking or quote with the customer's token, work with the worker's
// link and the booking, shop with the shop's address, the booking and the PIN.
// The browser never writes to storage itself: this function checks the link in
// the database (svc_photo_who), looks at the first bytes of the file, gives it a
// long random name and only then writes it down (svc_photo_add).

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } });

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    if (Number(req.headers.get('content-length') || 0) > 6_000_000) return json({ error: 'This photo is too big.' });
    const body = await req.json().catch(() => null);
    const ask = readPhotoRequest(body);
    if (!ask) return json({ error: 'This link is not right.' });
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    if (ask.by === 'shop') {
      const { data: ok } = await supabase.rpc('verify_store_pin', { p_slug: ask.key, p_hashed_pin: ask.pin });
      if (ok !== true) return json({ error: 'Please sign in to the dashboard again.' });
    }
    const { data: who, error } = await supabase.rpc('svc_photo_who', { p_by: ask.by, p_key: ask.key, p_id: ask.id });
    if (error || !who) return json({ error: 'Photos can no longer be changed here.' });

    if (ask.action === 'remove') {
      const { data: gone } = await supabase.rpc('svc_photo_off', { p_what: who.what, p_id: who.id, p_who: who.who, p_file: ask.file });
      if (gone !== true) return json({ error: 'This photo can no longer be taken off.' });
      // A photo of a request also hangs on the booking made from it: keep the file then.
      if (who.what === 'booking' && String(ask.file).startsWith(`${who.slug}/${who.id}/`)) await supabase.storage.from(PHOTO_BUCKET).remove([ask.file as string]);
      return json({ ok: true });
    }

    if (who.left <= 0) return json({ error: 'That is enough photos for one job.' });
    const pic = readPicture(body.image);
    if (!pic) return json({ error: 'This file is not a photo we can use. Please choose another one.' });
    const file = `${who.slug}/${who.id}/${crypto.randomUUID()}.${pic.ext}`;
    const up = await supabase.storage.from(PHOTO_BUCKET).upload(file, pic.bytes, { contentType: pic.type, upsert: false, cacheControl: '31536000' });
    if (up.error) { console.error('booking-photo: upload', up.error.message); return json({ error: 'The photo did not go through. Please try again.' }); }
    const { error: addErr } = await supabase.rpc('svc_photo_add', { p_what: who.what, p_id: who.id, p_who: who.who, p_kind: ask.kind, p_file: file });
    if (addErr) {
      await supabase.storage.from(PHOTO_BUCKET).remove([file]);
      return json({ error: addErr.code === 'P0001' ? addErr.message : 'The photo did not go through. Please try again.' });
    }
    return json({ ok: true, file });
  } catch (err) {
    console.error('booking-photo:', (err as Error).message);
    return json({ error: 'Something went wrong. Please try again.' });
  }
});
