begin;

alter table public.organization_invitations
  add column if not exists recipient_name text not null default '';

create or replace function public.create_organization_invitation(
  p_organization_id uuid,
  p_email text,
  p_job_title text,
  p_access jsonb,
  p_recipient_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  normalized_email text := lower(trim(coalesce(p_email, '')));
  clean_name text := left(trim(coalesce(p_recipient_name, '')), 120);
  clean_access jsonb;
  token text := encode(gen_random_bytes(32), 'hex');
  invite_id uuid;
  org_name text;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then raise exception 'FORBIDDEN'; end if;
  if normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'INVALID_EMAIL'; end if;
  if clean_name = '' then raise exception 'RECIPIENT_NAME_REQUIRED'; end if;
  if lower(coalesce(auth.jwt() ->> 'email', '')) = normalized_email then raise exception 'ALREADY_MEMBER'; end if;
  if exists (select 1 from public.organization_members m join auth.users u on u.id=m.user_id where m.organization_id=p_organization_id and m.status='active' and lower(u.email)=normalized_email) then raise exception 'ALREADY_MEMBER'; end if;
  if exists (select 1 from public.organization_invitations i where i.organization_id=p_organization_id and i.email=normalized_email and i.status='pending' and i.expires_at>now()) then raise exception 'INVITATION_EXISTS'; end if;
  update public.organization_invitations set status='expired' where organization_id=p_organization_id and email=normalized_email and status='pending';
  clean_access := jsonb_build_object(
    'projects', coalesce((p_access ->> 'projects')::boolean,false),
    'shoots', coalesce((p_access ->> 'shoots')::boolean,false),
    'content', coalesce((p_access ->> 'content')::boolean,false),
    'publications', coalesce((p_access ->> 'publications')::boolean,false),
    'comments', coalesce((p_access ->> 'comments')::boolean,false)
  );
  select name into org_name from public.organizations where id=p_organization_id;
  if org_name is null then raise exception 'ORGANIZATION_NOT_FOUND'; end if;
  insert into public.organization_invitations (organization_id,email,role,token_hash,invited_by,recipient_name,job_title,access)
    values (p_organization_id,normalized_email,'director',encode(digest(token,'sha256'),'hex'),auth.uid(),clean_name,left(trim(coalesce(p_job_title,'')),120),clean_access)
    returning id into invite_id;
  return jsonb_build_object('id',invite_id,'email',normalized_email,'recipient_name',clean_name,'role','director','job_title',left(trim(coalesce(p_job_title,'')),120),'access',clean_access,'organization_name',org_name,'token',token,'expires_at',now()+interval '7 days');
end;
$$;

revoke all on function public.create_organization_invitation(uuid,text,text,jsonb,text) from public, anon;
grant execute on function public.create_organization_invitation(uuid,text,text,jsonb,text) to authenticated;

create or replace function public.organization_access_directory(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  member_rows jsonb;
  invitation_rows jsonb;
  audit_rows jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then raise exception 'FORBIDDEN'; end if;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at asc), '[]'::jsonb) into member_rows
  from (
    select user_id, email, job_title, access, role, status, created_at
    from public.organization_members
    where organization_id = p_organization_id and status = 'active'
  ) m;

  select coalesce(jsonb_agg(to_jsonb(i) order by i.created_at desc), '[]'::jsonb) into invitation_rows
  from (
    select id, email, recipient_name, job_title, access, role, status, expires_at, created_at
    from public.organization_invitations
    where organization_id = p_organization_id
  ) i;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'action', a.action,
    'actor_id', a.actor_id,
    'actor_email', actor_u.email,
    'actor_name', actor_p.display_name,
    'target_user_id', a.target_user_id,
    'target_email', target_u.email,
    'invitation_id', a.invitation_id,
    'before_data', a.before_data,
    'after_data', a.after_data,
    'created_at', a.created_at
  ) order by a.created_at desc, a.id desc), '[]'::jsonb) into audit_rows
  from (
    select * from public.organization_access_audit
    where organization_id = p_organization_id
    order by created_at desc, id desc
    limit 80
  ) a
  left join auth.users actor_u on actor_u.id = a.actor_id
  left join public.profiles actor_p on actor_p.id = a.actor_id
  left join auth.users target_u on target_u.id = a.target_user_id;

  return jsonb_build_object('members', member_rows, 'invitations', invitation_rows, 'audit', audit_rows);
end;
$$;

revoke all on function public.organization_access_directory(uuid) from public, anon;
grant execute on function public.organization_access_directory(uuid) to authenticated;

commit;

