// The public half of PocketLink's Web Push key pair (VAPID). Browsers subscribe
// with it; supabase/functions/push-send signs with the private half
// (VAPID_PRIVATE_KEY, a server secret, never in code). Public by design: it
// only lets a browser check that an alert really comes from PocketLink.
export const VAPID_PUBLIC_KEY = 'BGlnZ8fudNJjaMutgRo6PTxBrls4j9ObkuWoaUxsDoElQBPDEUalNXPWZ1Aw7s8wBCStporADSk6tRxXIkhSyXY';
