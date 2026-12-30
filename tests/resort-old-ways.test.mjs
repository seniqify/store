// Every test of the hotel as it was, once more with resort-forward.sql on top:
// a hotel that uses nothing new must not notice anything.
globalThis.LATER = ['resort-forward.sql'];
await import('./hotel-rooms-db.test.mjs');
