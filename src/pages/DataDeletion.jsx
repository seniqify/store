import {
  Trash2, Unplug, Mail, ListChecks, LogIn, Clock, MessageCircle,
} from 'lucide-react';
import LegalPage, { Bullets, Callout } from '../components/legal/LegalPage';

const LAST_UPDATED = 'December 2026';

const SECTIONS = [
  {
    id: 'self-serve', title: 'Delete it yourself (fastest)', icon: Trash2,
    content: (
      <>
        <p>You can do this yourself from your PocketLink dashboard at any time:</p>
        <Bullets items={[
          <><strong>Delete your store:</strong> open your dashboard → <strong>Settings</strong> → <strong>Delete this page</strong>. Your store closes at once and takes no more orders. We keep it for 30 days in case you want it back. To have it deleted for good, sooner or later, email us (below).</>,
          <><strong>Disconnect Meta:</strong> in your dashboard, open the <strong>Meta</strong> card and choose <strong>Disconnect</strong>. This deletes the Meta access token and connected assets we stored, and stops any further data being shared with Meta.</>,
          <><strong>Disconnect WhatsApp:</strong> in your dashboard, open <strong>WhatsApp</strong> → <strong>Disconnect this number</strong>. This deletes the WhatsApp access token we stored, and no new messages reach us.</>,
        ]} />
        <p className="text-[13px] text-gray-400">
          When a store is deleted for good, its Meta and WhatsApp connections are deleted with it.
        </p>
      </>
    ),
  },
  {
    id: 'meta', title: 'Data you shared through Facebook Login', icon: LogIn,
    content: (
      <>
        <p>
          If you connected your Meta (Facebook/Instagram) account to PocketLink, we stored a Meta
          access token and references to the business assets you granted (your Pages, ad accounts and
          Pixel). To delete this specific data:
        </p>
        <Bullets items={[
          <>Use <strong>Disconnect Meta</strong> in your dashboard (above), <strong>or</strong></>,
          <>Remove PocketLink from your Facebook settings: <strong>Facebook → Settings &amp; privacy → Settings → Apps and Websites</strong>, select <strong>PocketLink</strong>, and choose <strong>Remove</strong>.</>,
        ]} />
        <p>
          Either action revokes our access. Any event data already sent to Meta for ad measurement is
          held by Meta under Meta's own data policy — you can manage or delete that from your Facebook
          account's activity and ad settings.
        </p>
      </>
    ),
  },
  {
    id: 'whatsapp', title: 'WhatsApp chats with a shop', icon: MessageCircle,
    content: (
      <>
        <p>
          If a shop connected its own WhatsApp Business number, its chats on that number are also kept in
          PocketLink, so the shop can answer you there.
        </p>
        <Bullets items={[
          <><strong>Shop owners:</strong> email us to delete all chats, or the chat of one customer.</>,
          <><strong>Customers:</strong> email us your mobile number and the name of the shop, and we delete that chat from PocketLink.</>,
        ]} />
        <p>
          The chat in WhatsApp itself, on your phone and on the shop’s phone, is not ours to delete: remove it in
          WhatsApp.
        </p>
      </>
    ),
  },
  {
    id: 'email', title: 'Request deletion by email', icon: Mail,
    content: (
      <>
        <p>
          Prefer we handle it, or can't access your dashboard? Email us and we'll delete your data for
          you:
        </p>
        <Callout tone="emerald" title="Send a request">
          <p>
            Email <a href="mailto:hello@pocketlink.store?subject=Data%20deletion%20request">hello@pocketlink.store</a> with
            the subject <strong>“Data deletion request”</strong>. Include your store name or link so we
            can find your account. We may ask you to verify ownership before deleting.
          </p>
        </Callout>
      </>
    ),
  },
  {
    id: 'scope', title: 'What gets deleted', icon: ListChecks,
    content: (
      <><Bullets items={[
        'Your store page and link, business details, products, pricing and settings.',
        'Any Meta access token and connected Page / ad account / Pixel references we stored.',
        'Any WhatsApp access token, chats and message templates we stored for your number.',
        'Uploaded images in our cloud storage, and photos and files from your WhatsApp chats.',
      ]} />
      <p>
        <strong>What we keep:</strong> the past orders, parcels and payments of a deleted store, out of sight, for
        our accounts only. If you want customers’ names, numbers and addresses removed from them too, say so in
        your email.
      </p></>
    ),
  },
  {
    id: 'timeline', title: 'How long it takes', icon: Clock,
    content: (
      <p>
        Closing your store and disconnecting Meta or WhatsApp take effect immediately. Email requests are actioned within
        <strong> 30 days</strong> of us verifying your request. Some information may remain in encrypted
        backups for a limited period before those backups are rotated out, and we may retain the
        minimum records required by law (for example, tax or payment records) — these are never used
        for any other purpose.
      </p>
    ),
  },
  {
    id: 'revoke', title: 'Revoking access without deleting', icon: Unplug,
    content: (
      <p>
        If you only want to stop PocketLink from accessing your Meta account — but keep your store —
        use <strong>Disconnect Meta</strong> in your dashboard. Your store keeps working; we simply lose
        access to your Facebook/Instagram assets and stop sharing any data with Meta. In the same way,
        <strong>Disconnect this number</strong> stops our access to your WhatsApp number.
      </p>
    ),
  },
];

export default function DataDeletion() {
  return (
    <LegalPage
      kicker="Legal"
      title="Data Deletion"
      lastUpdated={LAST_UPDATED}
      intro="How to delete the data PocketLink holds for you — including anything connected through Facebook Login — yourself from your dashboard, or by asking us."
      summary="Close your store from Settings, or disconnect Meta or WhatsApp from your dashboard, at any time. To have your data deleted for good, email hello@pocketlink.store with the subject “Data deletion request” and we'll do it within 30 days."
      sections={SECTIONS}
      other={{ to: '/privacy', label: 'Privacy Policy' }}
    />
  );
}
