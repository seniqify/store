// The blog: one Markdown file per post in src/site/blog/, read at build time.
//
//   ---
//   title: ...            (required, shown as the heading and in Google)
//   description: ...      (required, one or two sentences)
//   date: 2026-12-16      (required)
//   lang: mr              (Marathi; English when left out)
//   ---
//   {from} = the lowest price a month and {free} = the free WhatsApp messages, so a
//   post never shows an old price.
//   ## A heading, **bold**, [a link](/pricing), - lists, 1. lists, > quote, | tables |
//
// To add a post: write the file and put its name first in BLOG_SLUGS (paths.mjs).
import { readFileSync } from 'node:fs';
import { BLOG_SLUGS } from './paths.mjs';
import { esc } from './layout.mjs';
import { BUSINESS_PACKAGES, fromPerMonthFor } from '../utils/planLimits.js';
import { FREE_ORDER_MESSAGES } from '../utils/pricingCopy.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_MR = ['जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'];
export const dayLabel = (date, mr = false) => { const [y, m, d] = date.split('-').map(Number); return `${d} ${(mr ? MONTHS_MR : MONTHS)[m - 1]} ${y}`; };

const inline = (s) => esc(s)
  .replace(/&quot;(.+?)&quot;/g, '“$1”')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\(((?:https:\/\/|\/)[^)\s]*)\)/g, (_, text, href) => `<a href="${href}"${href.startsWith('https://') ? ' rel="noopener"' : ''}>${text}</a>`);

/** The small part of Markdown the posts use. Anything else is plain text. */
export function markdown(src) {
  const out = [];
  for (const block of String(src).replace(/\r\n/g, '\n').trim().split(/\n{2,}/)) {
    const lines = block.split('\n').map((l) => l.trim());
    const h = /^(##|###) (.+)$/.exec(lines[0]);
    if (h && lines.length === 1) out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    else if (lines.every((l) => l.startsWith('- '))) out.push(`<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`);
    else if (lines.every((l) => /^\d+\. /.test(l))) out.push(`<ol>${lines.map((l) => `<li>${inline(l.replace(/^\d+\. /, ''))}</li>`).join('')}</ol>`);
    else if (lines.every((l) => l.startsWith('> '))) out.push(`<blockquote>${lines.map((l) => inline(l.slice(2))).join('<br>')}</blockquote>`);
    else if (lines.length > 2 && lines.every((l) => l.startsWith('|')) && /^\|[\s|:-]+\|$/.test(lines[1])) {
      const cells = (l) => l.slice(1, -1).split('|').map((c) => inline(c.trim()));
      out.push(`<div class="scroll"><table><thead><tr>${cells(lines[0]).map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${lines.slice(2).map((l) => `<tr>${cells(l).map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else out.push(`<p>${lines.map(inline).join(' ')}</p>`);
  }
  return out.join('\n');
}

/** One post file -> { slug, title, description, date, lang, html, minutes }. Throws when something required is missing. */
export function parsePost(slug, text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/.exec(text);
  if (!m) throw new Error(`blog/${slug}.md: starts with --- title, description, date ---`);
  const meta = Object.fromEntries(m[1].split(/\r?\n/).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  for (const k of ['title', 'description', 'date']) if (!meta[k]) throw new Error(`blog/${slug}.md: ${k} is missing`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) throw new Error(`blog/${slug}.md: date is YYYY-MM-DD`);
  const words = m[2].split(/\s+/).filter(Boolean).length;
  return { slug, title: meta.title, description: meta.description, date: meta.date, updated: meta.updated || '', lang: meta.lang === 'mr' ? 'mr' : 'en', html: markdown(m[2]), minutes: Math.max(1, Math.round(words / (meta.lang === 'mr' ? 160 : 210))) };
}

const LIVE = { '{from}': `₹${Math.min(...Object.keys(BUSINESS_PACKAGES).map(fromPerMonthFor)).toLocaleString('en-IN')}`, '{free}': String(FREE_ORDER_MESSAGES) };
export const readPost = (slug) => parsePost(slug, readFileSync(new URL(`./blog/${slug}.md`, import.meta.url), 'utf8').replace(/\{from\}|\{free\}/g, (k) => LIVE[k]));
export const POSTS = BLOG_SLUGS.map(readPost);
