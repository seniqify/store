import { createClient } from '@supabase/supabase-js';
import { trackChanges } from '../utils/dataVersion.js';

const SUPABASE_URL      = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    'Missing Supabase env vars. ' +
    'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env'
  );
}

// Every request goes through trackChanges: a call that can change data marks
// the dashboard's cached reads as out of date (src/utils/sessionCache.js).
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: { fetch: trackChanges((...args) => fetch(...args)) },
});
