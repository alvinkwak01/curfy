-- No existing user rows are deleted or rewritten. Moderation flag is admin-only.
alter table public.profiles add column if not exists is_hidden boolean not null default false;
create or replace function public.curfy_safe_public_name(value text)
returns boolean language sql immutable set search_path = '' as $$
  select value is not null and char_length(btrim(value)) between 1 and 40
    and value !~ '[[:cntrl:]]' and value !~* '(https?:|www\.|@)'
    and regexp_replace(translate(lower(normalize(value, NFKC)), '013457@$!', 'oieastasi'), '[^a-z]', '', 'g')
      !~ '(fuck|shit|^cunt$|nigg|faggot|killyourself|heilhitler)';
$$;
create or replace function public.curfy_filter_profile_name()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.curfy_safe_public_name(new.display_name) then new.display_name := 'Sleeper'; end if;
  return new;
end;
$$;
revoke all on function public.curfy_filter_profile_name() from public, anon, authenticated;
drop trigger if exists curfy_filter_profile_name on public.profiles;
create trigger curfy_filter_profile_name before insert or update of display_name on public.profiles
for each row execute function public.curfy_filter_profile_name();
-- Column grants prevent clients from setting or clearing a moderator's flag.
revoke insert, update on public.profiles from anon, authenticated;
grant insert(id,display_name,current_streak,longest_streak,bedtime,updated_at),
 update(id,display_name,current_streak,longest_streak,bedtime,updated_at) on public.profiles to authenticated;
drop policy if exists "Profiles are viewable by everyone" on public.profiles;
create policy "Profiles are viewable by everyone" on public.profiles for select to anon, authenticated
using ((not is_hidden and public.curfy_safe_public_name(display_name)) or (select auth.uid()) = id);

create table if not exists public.profile_reports (
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason = 'inappropriate_profile'),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  primary key (reporter_id, target_id),
  check (reporter_id <> target_id)
);
create index if not exists profile_reports_target_idx on public.profile_reports(target_id);
alter table public.profile_reports enable row level security;
revoke all on public.profile_reports from anon, authenticated;
grant insert(reporter_id,target_id,reason) on public.profile_reports to authenticated;
grant all on public.profile_reports to service_role;
create policy "Users can report another profile" on public.profile_reports for insert to authenticated
with check ((select auth.uid()) = reporter_id and reporter_id <> target_id);
-- Reports are not publicly readable, editable or deletable. Review via the
-- authenticated operator's dashboard; setting profiles.is_hidden hides a user.
