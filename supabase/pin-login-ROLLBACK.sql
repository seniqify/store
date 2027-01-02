-- Undo for pin-login: lets the app from before it work again.
--
-- The PINs stay in bcrypt (a hash can not be turned back) and verify_store_pin
-- understands both, so switching the old hash back on is all the old app needs.
-- The limit of 5 wrong tries stays. Then put the old app back in Vercel.
update public.store_auth_settings set accept_old_hash = true;
