-- Keep the live schema and repository migration history aligned.
-- Non-destructive: only adds nullable fields used by public-school submissions.
alter table public.leads
  add column if not exists email text,
  add column if not exists message text,
  add column if not exists preferred_time text;
