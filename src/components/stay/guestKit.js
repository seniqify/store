import { useEffect } from 'react';

// Letters of a hotel page: Eczar for the big words, Palanquin for the rest,
// and Mukta's digits (Palanquin has none that line up). Loaded only here.
const FONTS = [
  'https://fonts.googleapis.com/css2?family=Eczar:wght@400..800&family=Palanquin:wght@400;500;600;700&display=swap',
  'https://fonts.googleapis.com/css2?family=Mukta:wght@400;500;600;700&text=0123456789%E2%82%B9&display=swap',
];
export function useStayFonts(on = true) {
  useEffect(() => {
    if (!on) return;   // a theme brings its own letters
    FONTS.forEach((href, i) => {
      if (document.getElementById(`stay-font-${i}`)) return;
      document.head.appendChild(Object.assign(document.createElement('link'), { id: `stay-font-${i}`, rel: 'stylesheet', href }));
    });
  }, [on]);
}

// This guest's own details and booking, kept on their phone.
const memory = (slug) => `pl_stay_${slug}`;
export const rememberStay = (slug) => { try { return JSON.parse(localStorage.getItem(memory(slug))) || {}; } catch { return {}; } };
export const keepStay = (slug, v) => { try { localStorage.setItem(memory(slug), JSON.stringify({ ...rememberStay(slug), ...v })); } catch { /* private mode */ } };
export const TOKEN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
