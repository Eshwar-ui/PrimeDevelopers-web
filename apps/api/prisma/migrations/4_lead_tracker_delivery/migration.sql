-- When each lead reached Prime Tracker. Null means it is still to be sent, so
-- leads from before this existed go across too, dated when they came in.
alter table public.website_leads
  add column if not exists tracker_sent_at timestamptz(6);

-- Except test submissions: example.com is reserved for them (RFC 2606).
update public.website_leads set tracker_sent_at = now() where email ilike '%@example.com';
