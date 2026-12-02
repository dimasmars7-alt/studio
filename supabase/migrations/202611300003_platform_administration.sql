begin;

-- Membership in this table is assigned by the database operator.
create schema if not exists planner_private;
revoke all on schema planner_private from public, anon, authenticated;

create table planner_private.platform_administrators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table planner_private.platform_administrators enable row level security;
revoke all on planner_private.platform_administrators from public, anon, authenticated;

create function public.platform_admin_directory(
  p_view text,
  p_offset integer default 0,
  p_organization_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  page_offset integer := greatest(coalesce(p_offset, 0), 0);
  result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from planner_private.platform_administrators a where a.user_id = auth.uid()
  ) then
    raise exception 'ADMIN_ACCESS_REQUIRED' using errcode = '42501';
  end if;

  if p_view = 'organizations' then
    select jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id) into result from (
      select o.id, o.name, o.created_at,
        (select count(*) from public.organization_members m
         where m.organization_id = o.id and m.status = 'active') as active_members
      from public.organizations o where o.deleted_at is null
      order by o.created_at desc, o.id limit 51 offset page_offset
    ) q;
  elsif p_view = 'accounts' then
    select jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id) into result from (
      select u.id, u.email, p.display_name, u.created_at,
        u.email_confirmed_at is not null as email_confirmed,
        (select count(*) from public.organization_members m
         join public.organizations o on o.id = m.organization_id and o.deleted_at is null
         where m.user_id = u.id and m.status = 'active') as active_organizations
      from auth.users u left join public.profiles p on p.id = u.id
      order by u.created_at desc, u.id limit 51 offset page_offset
    ) q;
  elsif p_view = 'members' then
    select jsonb_agg(to_jsonb(q) order by q.created_at desc, q.user_id) into result from (
      select m.user_id, u.email, p.display_name, m.role, m.status, m.job_title, m.access, m.created_at
      from public.organization_members m
      join public.organizations o on o.id = m.organization_id and o.deleted_at is null
      join auth.users u on u.id = m.user_id
      left join public.profiles p on p.id = m.user_id
      where m.organization_id = p_organization_id
      order by m.created_at desc, m.user_id limit 51 offset page_offset
    ) q;
  elsif p_view = 'invitations' then
    select jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id) into result from (
      select i.id, i.email, i.job_title, i.access, i.created_at, i.accepted_at, i.expires_at,
        case when i.status = 'pending' and i.expires_at <= now() then 'expired' else i.status end as status
      from public.organization_invitations i
      join public.organizations o on o.id = i.organization_id and o.deleted_at is null
      where i.organization_id = p_organization_id
      order by i.created_at desc, i.id limit 51 offset page_offset
    ) q;
  else
    raise exception 'INVALID_ADMIN_VIEW' using errcode = '22023';
  end if;
  return coalesce(result, '[]'::jsonb);
end;
$$;

revoke all on function public.platform_admin_directory(text, integer, uuid) from public, anon, authenticated;
grant execute on function public.platform_admin_directory(text, integer, uuid) to authenticated;

commit;

