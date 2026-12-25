/**
 * shared/wa-deps.mjs - what the three edge functions of a shop's own WhatsApp
 * number (wa-webhook, wa-shop, wa-runner) have in common: the database, Meta,
 * the secrets, and the private photo store. The supabase client is passed in,
 * so nothing here needs a package and the tests can pass their own.
 *
 * Secrets: WA_APP_ID, WA_APP_SECRET, WA_VERIFY_TOKEN, WA_TOKEN_KEY (seals each
 * shop's token; losing it means every shop connects again), WA_GRAPH_VERSION
 * (optional).
 */
import { makeGraph, GRAPH_VERSION } from './wa-graph.mjs';
import { sendCampaigns } from './wa-run.mjs';

const LINK_SECONDS = 3600;

export function rpcOf(client) {
  return async (name, args = {}) => {
    const { data, error } = await client.rpc(name, args);
    if (error) throw new Error(`${name}: ${error.message}`);
    return data;
  };
}

/** Finish something after the answer has gone out. */
export function later(promise) {
  const er = globalThis.EdgeRuntime;
  const p = Promise.resolve(promise).catch((e) => console.error('later:', e?.message));
  if (er && typeof er.waitUntil === 'function') er.waitUntil(p);
}

export function waDeps(client, env, { fetch: f = fetch } = {}) {
  const rpc = rpcOf(client);
  const bucket = client.storage?.from?.('wa-media');
  const deps = {
    rpc, later,
    graph: makeGraph({ fetch: f, version: env('WA_GRAPH_VERSION') || GRAPH_VERSION }),
    env: { appId: env('WA_APP_ID') || '', appSecret: env('WA_APP_SECRET') || '', tokenKey: env('WA_TOKEN_KEY') || '' },
    async shopConfig(slug) {
      const { data, error } = await client.from('stores').select('config').eq('slug', slug).maybeSingle();
      if (error) throw new Error(error.message);
      return data?.config || {};
    },
    media: {
      async put(path, bytes, contentType) { const { error } = await bucket.upload(path, bytes, { contentType, upsert: true }); if (error) throw new Error(error.message); },
      async link(path) { const { data, error } = await bucket.createSignedUrl(path, LINK_SECONDS); if (error) throw new Error(error.message); return data.signedUrl; },
    },
    startSending: (slug) => sendCampaigns(deps, { slug }),
  };
  return deps;
}

/** Compare two secrets without leaking how much of them matched. */
export function sameSecret(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
