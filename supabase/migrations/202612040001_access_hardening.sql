begin;

-- Membership changes must go through the guarded RPC functions. The table
-- remains readable for the current member directory, but is no longer
-- writable by the authenticated role.
revoke insert, update, delete on public.organization_members from authenticated;
grant select on public.organization_members to authenticated;

create table if not exists public.organization_access_audit (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('member_added','member_updated','member_disabled','member_restored','invitation_created','invitation_updated')),
  target_user_id uuid references auth.users(id) on delete set null,
  invitation_id uuid references public.organization_invitations(id) on delete set null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists organization_access_audit_org_created
  on public.organization_access_audit (organization_id, created_at desc);

alter table public.organization_access_audit enable row level security;
revoke all on public.organization_access_audit from public, anon, authenticated;
grant select on public.organization_access_audit to authenticated;

drop policy if exists organization_access_audit_read_owner on public.organization_access_audit;
create policy organization_access_audit_read_owner
  on public.organization_access_audit for select to authenticated
  using (public.has_org_role(organization_id, array['owner']::public.organization_role[]));

create or replace function public.audit_organization_access_change()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  organization_id_value uuid;
  target_user_id_value uuid;
  invitation_id_value uuid;
  action_value text;
begin
  if tg_table_name = 'organization_members' then
    if tg_op = 'DELETE' then
      organization_id_value := old.organization_id;
      target_user_id_value := old.user_id;
    else
      organization_id_value := new.organization_id;
      target_user_id_value := new.user_id;
    end if;
    action_value := case
      when tg_op = 'INSERT' then 'member_added'
      when tg_op = 'UPDATE' and old.status is distinct from new.status and new.status = 'disabled' then 'member_disabled'
      when tg_op = 'UPDATE' and old.status is distinct from new.status and new.status = 'active' then 'member_restored'
      else 'member_updated'
    end;
    insert into public.organization_access_audit
      (organization_id, actor_id, action, target_user_id, before_data, after_data)
    values
      (organization_id_value, auth.uid(), action_value, target_user_id_value,
       case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end,
       case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end);
  elsif tg_table_name = 'organization_invitations' then
    if tg_op = 'DELETE' then
      organization_id_value := old.organization_id;
      invitation_id_value := old.id;
    else
      organization_id_value := new.organization_id;
      invitation_id_value := new.id;
    end if;
    action_value := case when tg_op = 'INSERT' then 'invitation_created' else 'invitation_updated' end;
    insert into public.organization_access_audit
      (organization_id, actor_id, action, invitation_id, before_data, after_data)
    values
      (organization_id_value, auth.uid(), action_value, invitation_id_value,
       case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end,
       case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end);
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.audit_organization_access_change() from public, anon, authenticated;

drop trigger if exists organization_members_access_audit on public.organization_members;
create trigger organization_members_access_audit
  after insert or update or delete on public.organization_members
  for each row execute function public.audit_organization_access_change();

drop trigger if exists organization_invitations_access_audit on public.organization_invitations;
create trigger organization_invitations_access_audit
  after insert or update or delete on public.organization_invitations
  for each row execute function public.audit_organization_access_change();

create or replace function public.restore_organization_member(p_organization_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then
    raise exception 'FORBIDDEN';
  end if;
  update public.organization_members
     set status = 'active'
   where organization_id = p_organization_id
     and user_id = p_user_id
     and status = 'disabled'
     and role <> 'owner';
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;
end;
$$;

revoke all on function public.restore_organization_member(uuid, uuid) from public, anon;
grant execute on function public.restore_organization_member(uuid, uuid) to authenticated;

commit;

