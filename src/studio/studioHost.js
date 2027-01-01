// Which host serves PocketLink Studio. Used by the edge middleware (every page on
// it is the app) and by the SPA (render only Studio there, and our own shops inside
// its frames). PURE. For previews the main site has it at /admin/studio.
export const STUDIO_HOSTS = Object.freeze(['studio.pocketlink.store']);

export function isStudioHost(hostname) {
  return STUDIO_HOSTS.includes(String(hostname ?? '').trim().toLowerCase().replace(/\.$/, ''));
}
