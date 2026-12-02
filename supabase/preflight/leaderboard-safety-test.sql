-- Run inside a rollback-only transaction AFTER the migration text.
insert into auth.users(id,is_anonymous) values
 ('00000000-0000-4000-8000-000000000101',true),
 ('00000000-0000-4000-8000-000000000102',true);
insert into public.profiles(id,display_name) values
 ('00000000-0000-4000-8000-000000000101','Tester'),
 ('00000000-0000-4000-8000-000000000102','f.u.c.k');
do $$ begin
 if (select display_name from public.profiles where id='00000000-0000-4000-8000-000000000102') <> 'Sleeper' then raise exception 'name filter failed'; end if;
end $$;
update public.profiles set is_hidden=true where id='00000000-0000-4000-8000-000000000102';
set local role anon;
do $$ begin
 if exists(select 1 from public.profiles where id='00000000-0000-4000-8000-000000000102') then raise exception 'hidden profile leaked'; end if;
 begin perform 1 from public.profile_reports; raise exception 'reports readable'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
set local role authenticated;
insert into public.profiles(id,display_name) values ('00000000-0000-4000-8000-000000000101','Night Owl')
on conflict(id) do update set id=excluded.id,display_name=excluded.display_name;
insert into public.profile_reports(reporter_id,target_id,reason) values
 ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000102','inappropriate_profile');
do $$ begin
 begin update public.profiles set is_hidden=false where id='00000000-0000-4000-8000-000000000102'; raise exception 'moderation writable'; exception when insufficient_privilege then null; end;
 begin insert into public.profile_reports(reporter_id,target_id,reason) values ('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000101','inappropriate_profile'); raise exception 'reporter spoof accepted'; exception when insufficient_privilege then null; end;
 begin perform 1 from public.profile_reports; raise exception 'private reports exposed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'PASS: filtering, hidden profiles, upsert, reporting, spoof rejection, private reports, admin-only moderation' as result;
