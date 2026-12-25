# Meta App Review: asking again for the two ads requests

State on 25 December 2026:

- **In review:** `whatsapp_business_messaging`, `whatsapp_business_management`.
- **Approved:** `pages_show_list`, `business_management`, `ads_read`,
  `pages_read_engagement`, `public_profile`.
- **Rejected in September:** `ads_management` and the Marketing API Access Tier.

Meta takes no new request while a review is running. Then ask for these two
**one at a time**: together, one failure sinks both.

## 1. `ads_management`

Meta wrote: "your apps' use case is allowed, however, the submitted screencast
fails to demonstrate the end-to-end experience". So the idea is accepted and the
video was not. The video must show:

- the whole login, from logged out to logged in;
- the person giving the permission in Meta's window;
- what the app does with it, to the end;
- ad results in the app: impressions, clicks, reach, spend
  ([permission reference](https://developers.facebook.com/docs/permissions));
- an English screen, with captions for what is not obvious. No sound: "our
  reviewers will not listen to it"
  ([recording guide](https://developers.facebook.com/docs/app-review/submission-guide/screen-recordings)).

Shots: [meta-screencast-script.md](meta-screencast-script.md).

### Text for the form

> PocketLink is an online store builder for small shops in India. Most are run by
> one owner, with no marketing team.
>
> **Why we need ads_management.** A shop owner wants to advertise the products in
> their PocketLink store, but Ads Manager is too difficult for them. PocketLink
> prepares the campaign from what the store already has (product, photo, price,
> city), shows the whole plan in plain words, and after the owner approves it
> creates the campaign, ad set, creative and ad in the owner's own ad account.
> Everything is created paused. Starting it is a separate step that the owner
> confirms with a code sent to their WhatsApp. The owner then sees spend, reach,
> clicks and impressions in PocketLink.
>
> **Login.** Owners open their dashboard with a 4-digit PIN. They have no email
> account with us. They connect Meta with Facebook Login for Business, shown in
> the video at [TIME].
>
> **Later calls.** After the login in the video, all calls are server-to-server
> from our backend, with the token that this login gave us. No further Meta login
> is visible.
>
> **To test:** [SHOP LINK]. The PIN is in the test details of this form.

Fill in both brackets. Look up the token type of the configuration (Meta app,
Facebook Login for Business, Configurations): if it is a **system-user token**,
add that word, because Meta asked for it. The PIN goes **only into Meta's form**, never into this
repository: it is public.

## 2. Marketing API Access Tier

Meta wrote: "Our records do not show a sufficient number of Ads API calls in the
last 15 days".
[Meta's rule](https://developers.facebook.com/docs/marketing-api/get-started/authorization):
at least **500 successful Marketing API calls in 15 days**, and **under 15%
errors** in the last 500.

- Opening the Ads page of a connected shop makes about 5 calls.
- Only real use. No scripts that call Meta to raise the number.
- Ask when the app's dashboard at Meta shows enough calls, not before.

## After approval

Only the pilot shops can create ads. To open it for every shop, set
`META_ADS_MERCHANT_WRITES=on` in Vercel, after the founder agrees.
