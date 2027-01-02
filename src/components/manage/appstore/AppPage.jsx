import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Clock3, Copy, ExternalLink, Loader2, Lock, Play, Send } from 'lucide-react';
import { helpOf, keepMade } from '../../../apps/made.mjs';
import { asked } from '../../../looks/design.mjs';
import { SHEET_SCRIPT, urlOk } from '../../../../shared/orders-out.mjs';
import { feedProducts } from '../../../../shared/product-feed.mjs';
import { shopSort } from '../../../utils/shopSort.js';
import AppForm, { Choose, Part } from './AppForm';
import AppPicture, { AppSign } from './AppPicture';
import Asked, { Days } from './Asked';
import MadePicture from './MadePicture';
import { GUIDE } from './guide';
import { PagePictures } from './PagePreview';
import { card, lineBtn, mainBtn, rupees } from './kit';

/** One widget or connector: what it does and its price, or, once it is the shop's, its settings. */

function CopyBtn({ text, children, quiet = false }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return undefined; const t = setTimeout(() => setDone(false), 2500); return () => clearTimeout(t); }, [done]);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); } catch { setDone(false); } };
  return <button type="button" onClick={copy} className={`${lineBtn} ${quiet ? 'px-3.5' : ''}`}>{done ? <Check size={16} /> : <Copy size={16} />}<span role="status">{done ? 'Copied' : children}</span></button>;
}

function Guide({ id }) {
  const g = GUIDE[id];
  return (
    <section className={`${card} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-center gap-3"><h3 className="text-[15px] font-bold text-gray-900 flex-1 min-w-40">How to set it up</h3>
        {g.at && <a href={g.at[1]} target="_blank" rel="noopener noreferrer" className={`${lineBtn} px-4`}>{g.at[0]}<ExternalLink size={15} /></a>}</div>
      <ol className="mt-3 space-y-3">{g.steps.map((s, i) => <li key={s} className="flex gap-3 text-[14.5px] leading-relaxed text-gray-700"><span className="w-6 h-6 mt-px shrink-0 rounded-full bg-gray-100 text-gray-900 text-[13px] font-bold grid place-items-center">{i + 1}</span><span>{s}</span></li>)}</ol>
      {id === 'orders-sheet' && <div className="mt-3"><CopyBtn text={SHEET_SCRIPT}>Copy our small script</CopyBtn></div>}
      <p className="mt-3 text-[13px] leading-relaxed text-gray-500">{g.note}</p>
    </section>
  );
}

const when = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
// Why the last one did not arrive, as far as its answer tells.
const whyNot = (id, n) => (id === 'orders-sheet' && (n === 401 || n === 403 || n === 200) ? 'Google did not let us in. In Apps Script, deploy again with access for Anyone.'
  : n === 404 || n === 410 ? 'This address is not there any more. Copy the new one and paste it here.' : n === 0 ? 'There was no answer.' : `The answer was ${n}.`);

function Sending({ id, out, onTest }) {
  const [busy, setBusy] = useState(false); const last = out?.last;
  const test = async () => { setBusy(true); try { await onTest(id); } finally { setBusy(false); } };
  return (
    <section className={`${card} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-48"><h3 className="text-[15px] font-bold text-gray-900">{out?.sent ? `${out.sent} ${out.sent === 1 ? 'order' : 'orders'} sent` : 'No orders sent yet'}</h3><p className="text-[13px] text-gray-500">New orders go by themselves, a few seconds after they come in.</p></div>
        <button type="button" disabled={busy} onClick={test} className={lineBtn}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}Send a test</button>
      </div>
      {last && <p role="status" className={`mt-3 text-[14px] font-semibold flex gap-2 ${last.state === 'sent' ? 'text-emerald-700' : last.state === 'failed' ? 'text-rose-700' : 'text-amber-700'}`}>
        {last.state === 'sent' ? <CheckCircle2 size={18} className="shrink-0" /> : <Clock3 size={18} className="shrink-0" />}
        {last.state === 'sent' ? `${last.test ? 'The test' : 'The last order'} arrived on ${when(last.at)}.` : last.tries > 0 ? `${last.test ? 'The test' : 'The last order'} did not arrive. ${whyNot(id, last.status)}${last.state === 'waiting' ? ' We try again by ourselves.' : ''}` : 'On its way…'}</p>}
      {out?.failed > 0 && <p className="mt-2 text-[13px] text-gray-500">{out.failed} did not arrive in the last 7 days. They are safe in Orders.</p>}
    </section>
  );
}

function Lists({ slug, config }) {
  const { take, left } = feedProducts(config); const at = `${window.location.origin}/${slug}/products`;
  return (
    <section className={`${card} p-4 sm:p-5`}>
      <h3 className="text-[15px] font-bold text-gray-900">{take.length} {take.length === 1 ? 'product is' : 'products are'} in your list</h3>
      {left.photo + left.price > 0 && <p className="text-[13px] text-gray-500">{[left.photo ? `${left.photo} without a photo` : '', left.price ? `${left.price} without a price` : ''].filter(Boolean).join(' and ')} cannot be in it.</p>}
      {[['For Google', `${at}.xml`], ['For Instagram and Facebook', `${at}-meta.xml`]].map(([label, url]) => <div key={url} className="mt-3.5"><p className="text-[13px] font-bold text-gray-900">{label}</p><div className="mt-1 flex items-center gap-2"><code className="flex-1 min-w-0 truncate rounded-xl bg-gray-50 border border-gray-200 px-3 py-3 text-[13px] text-gray-800">{url}</code><CopyBtn text={url} quiet>Copy</CopyBtn></div></div>)}
    </section>
  );
}

const PUT = ' [&>*]:sm:scale-[1.3]';
const STATE = { on: 'text-emerald-700', later: 'text-amber-700', over: 'text-amber-700', fix: 'text-rose-700', off: 'text-gray-500' };
export const StateText = ({ state, className = '' }) => <span className={`inline-flex items-center gap-1.5 font-bold ${STATE[state.key]} ${className}`}>{state.key === 'on' ? <CheckCircle2 size={16} /> : state.key === 'off' ? null : <Clock3 size={16} />}{state.text}</span>;

// One the team made in Studio asks what it was told to ask, and where and when it shows.
const HERE = { product: 'products', service: 'services', 'service-plain': 'services', hotel: 'rooms' };
function MadeForm({ app, set, put, slug, config, color }) {
  const all = asked(app.d); const what = HERE[shopSort(config)] || 'menu';
  return (
    <>
      {all.length > 0 && <Part><Asked all={all} own={set.own || {}} onChange={(own) => put({ own })} slug={slug} config={config} color={color} /></Part>}
      {app.d.wid === 'page' && <Part><Choose label="Where it stands" value={set.where || ''} onChange={(where) => put({ where })} options={[['', `After your ${what}`], ['top', `Before your ${what}`]]} /></Part>}
      {app.d.days && <Days set={set} put={put} color={color} />}
    </>
  );
}

export default function AppPage({ app, item, saved, out, draft, touched, onDraft, config, look, slug, color, btn, wide, busy, onTry, onBuy, onPut, onOff, onTest, onOffers }) {
  const { id } = app; const widget = app.kind === 'widget'; const mine = Boolean(item.bought);
  const put = (change) => onDraft({ ...draft, ...change });
  const made = Boolean(app.d); const help = helpOf(app); const page = app.page && <PagePictures id={id} config={config} worn={look} wide={wide} />;   // a design for the page of a product: nothing to fill in
  const form = app.page ? null : made ? <MadeForm app={app} set={draft} put={put} slug={slug} config={config} color={color} /> : <AppForm id={id} set={draft} put={put} slug={slug} config={config} color={color} onOffers={onOffers} />;
  const canTry = widget && Boolean(help.tryOn(draft, config)); const picture = (className) => (made ? <MadePicture app={app} own={draft.own} config={config} look={look} className={className.replace(PUT, '')} /> : <AppPicture id={id} config={config} color={color} className={className} />);
  const gives = <ul className="mt-2 space-y-1.5">{app.gives.map((g) => <li key={g} className="flex gap-2 text-[14px] text-gray-700"><Check size={17} className="mt-0.5 shrink-0" style={{ color: btn }} />{g}</li>)}</ul>;
  const stays = <><h3 className="mt-5 text-[15px] font-bold text-gray-900">What stays the same</h3>
    <ul className="mt-2 space-y-1.5">{['Your products, prices and photos', 'The cart, payments and checkout', look ? `Your theme, ${look.name}` : 'Your colours and the rest of your page'].map((g) => <li key={g} className="flex gap-2 text-[14px] text-gray-700"><Lock size={15} className="mt-0.5 shrink-0 text-gray-400" />{g}</li>)}</ul></>;
  const spin = busy && <Loader2 size={16} className="animate-spin" />;

  if (!mine) {
    return (
      <div className="grid lg:grid-cols-[1fr_340px] gap-5 lg:gap-8 items-start">
        <div className={`space-y-5 ${page ? '' : 'max-lg:order-2'}`}>
          {page || (widget ? picture(`rounded-2xl border border-gray-200 aspect-[4/3] sm:aspect-[16/10]${PUT}`) : <Guide id={id} />)}
          {widget && !page && (!canTry || touched) && <><p className="text-[15px] font-bold text-gray-900">{canTry ? 'Good. Now try it on your page.' : help.needs()}</p>{form}</>}
        </div>
        <div>
          {!widget && <div className="mb-4"><AppSign id={id} big /></div>}
          <h2 className="text-[24px] font-extrabold text-gray-900">{app.name}</h2>
          <p className="mt-1.5 text-[15px] leading-relaxed text-gray-600">{app.about}</p>
          <div className="mt-4 space-y-2.5">
            <p className="text-[15px] text-gray-500"><b className="text-[26px] font-extrabold text-gray-900 tabular-nums mr-2">{rupees(item.price)}</b>GST included. Pay once, keep it.</p>
            {widget && <button type="button" disabled={!canTry} onClick={onTry} className={`${lineBtn} w-full`}><Play size={16} />{page ? 'Try it on my product' : 'Try it on my page'}</button>}
            {item.on_sale && <button type="button" disabled={busy} onClick={onBuy} className={`${mainBtn} w-full`} style={{ backgroundColor: btn }}>{spin}Buy for {rupees(item.price)}</button>}
            <p className="text-[13px] text-gray-500">{widget ? 'Your customers see nothing until you say yes.' : 'Your customers do not see this. It works behind your page.'}</p>
          </div>
          <h3 className="mt-6 text-[15px] font-bold text-gray-900">What you get</h3>{gives}{page && stays}
        </div>
      </div>
    );
  }

  const state = help.state(saved, config); const on = saved?.on === true; const sends = id === 'orders-sheet' || id === 'orders-zapier';
  const ready = sends ? urlOk(id, draft.url) : help.ready(draft, config);
  const pack = (x) => JSON.stringify(made ? keepMade(app, x) : { ...x, on: undefined }); const changed = pack(draft) !== pack({ ...saved, ...(sends ? { url: out?.url } : {}) });
  const plain = app.page || id === 'saved' || id === 'product-feed' || (made && !asked(app.d).length && !app.d.days && app.d.wid !== 'page');   // nothing to fill in
  const newer = made && Boolean(saved?.v) && saved.v < app.v;
  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-5 items-start">
      <div className="space-y-4 min-w-0">
        {sends && on && <Sending id={id} out={out} onTest={onTest} />}
        {id === 'product-feed' && on && <Lists slug={slug} config={config} />}
        {page}{form}
        {plain && made && <section className={`${card} p-4 sm:p-5`}><p className="text-[15px] text-gray-700 leading-relaxed">There is nothing to fill in. It is ready as it is.</p></section>}
        {id === 'saved' && <section className={`${card} p-4 sm:p-5`}><p className="text-[15px] text-gray-700 leading-relaxed">There is nothing to fill in. The hearts are on every product as soon as you put it on your page.</p></section>}
        {!widget && <Guide id={id} />}
      </div>
      <div className={`${card} p-4 sm:p-5 lg:sticky lg:top-24 max-lg:order-first`}>
        {page ? null : widget ? picture('hidden lg:flex aspect-[4/3] rounded-xl mb-4') : <div className="mb-3 hidden lg:block"><AppSign id={id} big /></div>}
        <h2 className="text-[20px] font-extrabold text-gray-900">{app.name}</h2>
        <p className="mt-0.5 text-[14px]"><StateText state={state} /></p>
        {newer && <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5"><p className="text-[14px] font-bold text-gray-900">There is a newer version</p><p className="text-[13px] text-gray-600 mt-0.5">It is yours already. Your words and photos stay. The picture here shows the newer one.</p>{on && !changed && <button type="button" disabled={busy} onClick={onPut} className={`${lineBtn} mt-2.5`}>{spin}Put the newer one on</button>}</div>}
        <div className="mt-4 grid gap-2.5">
          {(!on || !plain) && <button type="button" disabled={busy || !ready || (on && !changed)} onClick={onPut} className={`${mainBtn} w-full`} style={{ backgroundColor: btn }}>{spin}{on ? 'Save the change' : page ? 'Use it for my products' : widget ? 'Put it on my page' : 'Put it to work'}</button>}
          {widget && <button type="button" disabled={!canTry} onClick={onTry} className={`${lineBtn} w-full`}><Play size={16} />{page ? 'See it on my product' : 'See it on my page'}</button>}
          {on && <button type="button" disabled={busy} onClick={onOff} className={`${lineBtn} w-full`}>{page ? 'Stop using it' : widget ? 'Take it off my page' : 'Stop it'}</button>}
        </div>
        <p className="mt-3 text-[13px] text-gray-500">{!ready ? (sends ? 'Paste the address first.' : 'Something is still missing in the form.') : page ? (on ? `When you stop, your products open on ${look?.pp ? `the page of ${look.name}` : 'the page they had before'}.` : 'Your products use one page at a time. Another one you use now stops by itself.') : on ? (widget ? 'What you wrote stays saved when you take it off.' : 'Your settings stay saved when you stop it.') : widget ? 'Your customers see it only after you press the button.' : 'It starts when you press the button.'}</p>
      </div>
    </div>
  );
}
