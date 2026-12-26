import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Copy, Check, Phone, MapPin, Receipt, Settings } from 'lucide-react';
import { useBusinessConfig } from '../../contexts/BusinessContext';
import { whatsappLink } from '../../utils/theme';
import { bookingMode } from '../../utils/booking';
import { isValidUpiVpa } from '../../utils/upiLink';
import { showBrandBadge, effectivePlan } from '../../utils/planLimits';
import { managePath, pocketlinkPath, isAbsoluteUrl } from '../../utils/storeUrls';

// A router link on PocketLink. On a merchant's own domain these targets are
// absolute PocketLink URLs (utils/storeUrls.js), which need a plain link.
function SiteLink({ to, children, ...rest }) {
  return isAbsoluteUrl(to)
    ? <a href={to} {...rest}>{children}</a>
    : <Link to={to} {...rest}>{children}</Link>;
}

/**
 * Footer — reads the active business config from context.
 *
 * Columns (all optional / conditional):
 *   1. Brand — logo, tagline, WhatsApp CTA
 *   2. Categories — product category list
 *   3. Payment Details — UPI ID + Bank Transfer with copy buttons  â† replaces "Contact Us"
 *   4. Quick Info — delivery threshold, GST, returns
 *
 * Phone is already shown in the Header top-strip; it is NOT repeated here.
 */

// â"€â"€ Copy button: copies text, shows a "Copied ✓" flash for 1.5 s â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
function CopyBtn({ text, label }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy ${label}`}
      className={[
        'inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-lg',
        'transition-all duration-150 flex-shrink-0',
        copied
          ? 'bg-green-500/20 text-green-400'
          : 'bg-gray-700 hover:bg-gray-600 text-gray-300 hover:text-white',
      ].join(' ')}
    >
      {copied ? <Check size={10} strokeWidth={3} /> : <Copy size={10} />}
      {copied ? 'Copied!' : 'Copy'}
    </button>
  );
}

// â"€â"€ A single copyable row â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
function PayRow({ label, value, mono = false }) {
  return (
    <li className="flex items-center justify-between gap-3 py-1.5
                   border-b border-gray-800/60 last:border-0">
      <span className="text-xs text-gray-500 flex-shrink-0 w-20">{label}</span>
      <span className={[
        'text-xs text-gray-200 flex-1 min-w-0 truncate',
        mono ? 'font-mono tracking-wide' : 'font-medium',
      ].join(' ')}>
        {value}
      </span>
      <CopyBtn text={value} label={label} />
    </li>
  );
}

export default function Footer() {
  const config = useBusinessConfig();
  const {
    businessName, tagline, logoEmoji, logo,
    whatsappNumber, phone, address, upi, bank, gst, cart, slug, businessType,
  } = config;

  const waLink = whatsappLink(whatsappNumber, businessName, config.waMessage);

  // Product stores take orders through the cart → checkout (so every order is
  // recorded, payable and shippable). This footer WhatsApp button is for
  // QUESTIONS, not ordering — labelling it "Order on WhatsApp" made customers
  // place orders in chat, which leaves no order record. Services are quote-based,
  // so chat stays their intended path.
  const waCtaLabel = {
    service: 'Message on WhatsApp',
  }[businessType] ?? 'Questions? Chat on WhatsApp';

  // Only advertise a "free delivery above ₹X" perk when one actually exists
  // (positive threshold + a fee to waive); a 0 threshold means always-charge.
  const cartCfg = cart || {};
  const deliveryPerk =
    Number(cartCfg.freeShippingAbove) > 0 && Number(cartCfg.shippingCharge) > 0
      ? `🚚 Free delivery above ₹${cartCfg.freeShippingAbove}`
      : Number(cartCfg.shippingCharge) > 0
        ? `🚚 Delivery ₹${cartCfg.shippingCharge}`
        : '🚚 Free delivery on all orders';
  const quickInfo = {
    service:    bookingMode(config) === 'quote'
      ? ['🗓️ A price made for you', '✅ Every item and its price first', '💬 Questions on WhatsApp']
      : bookingMode(config)
      ? ['🗓️ Choose your own time', '✅ The price before the work', '💬 Questions on WhatsApp']
      : ['💬 Free consultation on WhatsApp', '✅ Trusted local professional', '🗓️ Flexible scheduling'],
    restaurant: [deliveryPerk, '🍳 Freshly cooked to order', '🌿 Quality ingredients'],
  }[businessType] ?? [
    deliveryPerk,
    '✅ 100% genuine products',
    '🔄 Easy 7-day returns',
  ];

  const hasUpi            = isValidUpiVpa(upi);   // hide an invalid/email "UPI ID"
  const hasBank           = Boolean(bank?.accountNumber);
  const hasPaymentDetails = hasUpi || hasBank;
  const hasBusinessInfo   = Boolean(phone || address || gst);

  // Always 3 columns: Brand | Business Details | Payment Details | Quick Info
  // Drop to 3 when payment details are absent, 2 when both optional cols absent
  const gridCls = hasPaymentDetails
    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <footer className="bg-gray-900 text-gray-300 mt-16 pb-28 lg:pb-0">
      <div className={`max-w-7xl mx-auto px-4 py-10 grid gap-8 ${gridCls}`}>

        {/* â"€â"€ 1. Brand â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€ */}
        <div className="lg:col-span-1">
          <div className="flex items-center gap-2 mb-3">
            {logo ? (
              <img src={logo} alt={businessName} className="w-8 h-8 rounded-xl object-contain" />
            ) : (
              <div className="w-8 h-8 bg-brand rounded-lg flex items-center justify-center
                              text-base select-none flex-shrink-0">
                {logoEmoji}
              </div>
            )}
            <span className="text-white font-bold text-lg">{businessName}</span>
          </div>
          <p className="text-sm leading-relaxed text-gray-400 mb-4">{tagline}</p>
          <a
            href={waLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 bg-[#25D366] hover:bg-[#1ebe5d]
                       text-white text-sm font-semibold px-4 py-2 rounded-xl transition-colors"
          >
            <MessageCircle size={15} />
            {waCtaLabel}
          </a>
        </div>

        {/* â"€â"€ 2. Business Details â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€ */}
        <div>
          <h4 className="text-white font-semibold mb-3">Business Details</h4>
          <ul className="space-y-3 text-sm">

            {/* Business name — always shown */}
            <li className="flex items-start gap-2.5">
              <span className="text-base leading-none flex-shrink-0 mt-0.5">
                {config.logoEmoji}
              </span>
              <div>
                <p className="text-white font-semibold leading-snug">{businessName}</p>
                {tagline && (
                  <p className="text-xs text-gray-500 leading-snug mt-0.5">{tagline}</p>
                )}
              </div>
            </li>

            {/* Phone */}
            {phone && (
              <li>
                <a href={`tel:${phone}`}
                   className="flex items-center gap-2.5 text-gray-400 hover:text-white
                              transition-colors group">
                  <Phone size={13} className="text-brand flex-shrink-0" />
                  <span>{phone}</span>
                </a>
              </li>
            )}

            {/* Address / Location */}
            {address && (
              <li className="flex items-start gap-2.5 text-gray-400">
                <MapPin size={13} className="text-brand flex-shrink-0 mt-0.5" />
                <span className="leading-snug">{address}</span>
              </li>
            )}

            {/* GST number */}
            {gst && (
              <li className="flex items-center gap-2.5 text-gray-400">
                <Receipt size={13} className="text-brand flex-shrink-0" />
                <span className="text-xs font-mono tracking-wide">{gst}</span>
              </li>
            )}

            {/* Fallback when none of the optional fields are set */}
            {!hasBusinessInfo && (
              <li className="text-xs text-gray-600 italic">
                No additional business info provided.
              </li>
            )}
          </ul>
        </div>

        {/* â"€â"€ 3. Payment Details â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€ */}
        {hasPaymentDetails && (
          <div>
            <h4 className="text-white font-semibold mb-3">Payment Details</h4>

            {/* UPI */}
            {hasUpi && (
              <div className="mb-4">
                <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-widest mb-2">
                  📱 UPI / QR Code
                </p>
                <ul>
                  <PayRow label="UPI ID" value={upi} mono />
                </ul>
              </div>
            )}

            {/* Bank Transfer */}
            {hasBank && (
              <div>
                <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-widest mb-2">
                  🏦 Bank Transfer
                </p>
                <ul>
                  {bank.accountName   && <PayRow label="Name"    value={bank.accountName} />}
                  <PayRow label="A/C No"  value={bank.accountNumber} mono />
                  {bank.ifsc          && <PayRow label="IFSC"    value={bank.ifsc} mono />}
                  {bank.bankName      && <PayRow label="Bank"    value={bank.bankName} />}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* â"€â"€ 4. Quick Info â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€ */}
        <div>
          <h4 className="text-white font-semibold mb-3">Quick Info</h4>
          <ul className="space-y-2 text-sm text-gray-400">
            {quickInfo.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
      </div>

      {/* â"€â"€ Bottom bar â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€ */}
      <div className="border-t border-gray-800 py-4 px-4
                      flex flex-col sm:flex-row items-center justify-between
                      gap-2.5 text-xs text-gray-500">
        <span className="order-2 sm:order-1 text-center sm:text-left">
          © {new Date().getFullYear()} {businessName}. All rights reserved.&nbsp;·&nbsp;Made in India 🇮🇳
        </span>
        <div className="order-1 sm:order-2 flex items-center gap-3 flex-wrap justify-center">
          <SiteLink to={pocketlinkPath('/terms')} target="_blank" rel="noopener noreferrer"
                className="hover:text-gray-300 transition-colors duration-150">Terms</SiteLink>
          <span className="text-gray-700">·</span>
          <SiteLink to={pocketlinkPath('/privacy')} target="_blank" rel="noopener noreferrer"
                className="hover:text-gray-300 transition-colors duration-150">Privacy</SiteLink>
          {slug && (
            <>
              <span className="text-gray-700">·</span>
              <SiteLink to={managePath(slug)}
                    className="inline-flex items-center gap-1 text-gray-600 hover:text-gray-300 transition-colors duration-150">
                <Settings size={11} />
                <span>Manage</span>
              </SiteLink>
            </>
          )}
        </div>
      </div>

      {/* â"€â"€ "Powered by PocketLink" — shown on free plan only â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€ */}
      {showBrandBadge(effectivePlan(config)) && (
        <div className="bg-gray-950 py-2.5 px-4 text-center border-t border-gray-800/50">
          <a
            href="https://www.pocketlink.store"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-[11px] text-gray-600
                       hover:text-gray-400 transition-colors duration-150"
          >
            <img src="/pocketlink-logo-white.svg" alt="PocketLink"
                 className="h-5 w-auto opacity-40" />
            <span>Powered by PocketLink</span>
          </a>
        </div>
      )}
    </footer>
  );
}
