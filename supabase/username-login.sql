-- Add unique usernames for password login without asking staff for email.
-- Supabase Auth still needs a sign-in identifier internally; the app keeps that
-- Auth email private and maps the username to it in the manage-accounts function.

alter table public.profiles
  add column if not exists username text;

with candidates as (
  select
    id,
    lower(split_part(email, '@', 1)) as username,
    count(*) over (partition by lower(split_part(email, '@', 1))) as matches
  from auth.users
  where email is not null
)
update public.profiles p
set username = candidates.username
from candidates
where p.id = candidates.id
  and p.username is null
  and candidates.matches = 1
  and candidates.username ~ '^[a-z0-9._-]{3,32}$';

create unique index if not exists profiles_username_unique
  on public.profiles (lower(username))
  where username is not null;
