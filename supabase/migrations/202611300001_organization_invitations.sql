-- Secure, email-bound invitations for organization members.
alter table public.organization_members
  add column if not exists email text not null default '';

update public.organization_members m
set email = lower(coalesce(u.email, ''))
from auth.users u
where u.id = m.user_id and m.email = '';

create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email = lower(trim(email))),
  role public.organization_role not null check (role = 'director'),
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  invited_by uuid not null default auth.uid() references auth.users(id),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index organization_invitations_owner_list
  on public.organization_invitations (organization_id, created_at desc);
create unique index organization_invitations_one_pending_per_email
  on public.organization_invitations (organization_id, email) where status = 'pending';

alter table public.organization_invitations enable row level security;
grant select on public.organization_invitations to authenticated;
create policy organization_invitations_read_owner on public.organization_invitations
  for select to authenticated using (public.has_org_role(organization_id, array['owner']::public.organization_role[]));

create or replace function public.create_organization_invitation(p_organization_id uuid, p_email text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  normalized_email text := lower(trim(coalesce(p_email, '')));
  token text := encode(gen_random_bytes(32), 'hex');
  invite_id uuid;
  org_name text;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then raise exception 'FORBIDDEN'; end if;
  if normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'INVALID_EMAIL'; end if;
  if lower(coalesce(auth.jwt() ->> 'email', '')) = normalized_email then raise exception 'ALREADY_MEMBER'; end if;
  if exists (
    select 1 from public.organization_members m
    join auth.users u on u.id = m.user_id
    where m.organization_id = p_organization_id and m.status = 'active' and lower(u.email) = normalized_email
  ) then raise exception 'ALREADY_MEMBER'; end if;
  if exists (select 1 from public.organization_invitations i where i.organization_id=p_organization_id and i.email=normalized_email and i.status='pending' and i.expires_at>now()) then
    raise exception 'INVITATION_EXISTS';
  end if;
  update public.organization_invitations set status='expired'
  where organization_id=p_organization_id and email=normalized_email and status='pending';
  select name into org_name from public.organizations where id=p_organization_id;
  if org_name is null then raise exception 'ORGANIZATION_NOT_FOUND'; end if;
  insert into public.organization_invitations (organization_id,email,role,token_hash,invited_by)
  values (p_organization_id,normalized_email,'director',encode(digest(token,'sha256'),'hex'),auth.uid())
  returning id into invite_id;
  return jsonb_build_object('id',invite_id,'email',normalized_email,'role','director','organization_name',org_name,'token',token,'expires_at',now()+interval '7 days');
end;
$$;

create or replace function public.revoke_organization_invitation(p_invitation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare org_id uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select organization_id into org_id from public.organization_invitations where id=p_invitation_id and status='pending';
  if org_id is null then raise exception 'INVITATION_NOT_FOUND'; end if;
  if not public.has_org_role(org_id,array['owner']::public.organization_role[]) then raise exception 'FORBIDDEN'; end if;
  update public.organization_invitations set status='revoked' where id=p_invitation_id;
end;
$$;

create or replace function public.revoke_organization_member(p_organization_id uuid,p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare target_role public.organization_role;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.has_org_role(p_organization_id,array['owner']::public.organization_role[]) then raise exception 'FORBIDDEN'; end if;
  select role into target_role from public.organization_members
  where organization_id=p_organization_id and user_id=p_user_id and status='active';
  if target_role is null then raise exception 'MEMBER_NOT_FOUND'; end if;
  if target_role='owner' then raise exception 'OWNER_CANNOT_BE_REMOVED'; end if;
  update public.organization_members set status='disabled'
  where organization_id=p_organization_id and user_id=p_user_id;
end;
$$;

create or replace function public.accept_organization_invitation(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  invitation public.organization_invitations;
  account_email text := lower(coalesce(auth.jwt() ->> 'email',''));
  confirmed_email boolean := false;
  org_name text;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select email_confirmed_at is not null into confirmed_email from auth.users where id=auth.uid();
  if not coalesce(confirmed_email,false) then raise exception 'EMAIL_NOT_CONFIRMED'; end if;
  if length(coalesce(p_token,'')) <> 64 then raise exception 'INVALID_INVITATION'; end if;
  select * into invitation from public.organization_invitations
  where token_hash=encode(digest(p_token,'sha256'),'hex') for update;
  if not found or invitation.status<>'pending' then raise exception 'INVITATION_NOT_FOUND'; end if;
  if invitation.expires_at<=now() then
    update public.organization_invitations set status='expired' where id=invitation.id;
    raise exception 'INVITATION_EXPIRED';
  end if;
  if account_email='' or account_email<>invitation.email then raise exception 'EMAIL_MISMATCH'; end if;
  insert into public.organization_members (organization_id,user_id,email,role,status)
  values (invitation.organization_id,auth.uid(),account_email,'director','active')
  on conflict (organization_id,user_id) do nothing;
  update public.organization_invitations set status='accepted',accepted_at=now() where id=invitation.id;
  select name into org_name from public.organizations where id=invitation.organization_id;
  return jsonb_build_object('organization_id',invitation.organization_id,'organization_name',org_name,'role','director');
end;
$$;

revoke all on function public.create_organization_invitation(uuid,text) from public, anon;
revoke all on function public.revoke_organization_invitation(uuid) from public, anon;
revoke all on function public.revoke_organization_member(uuid,uuid) from public, anon;
revoke all on function public.accept_organization_invitation(text) from public, anon;
grant execute on function public.create_organization_invitation(uuid,text) to authenticated;
grant execute on function public.revoke_organization_invitation(uuid) to authenticated;
grant execute on function public.revoke_organization_member(uuid,uuid) to authenticated;
grant execute on function public.accept_organization_invitation(text) to authenticated;
