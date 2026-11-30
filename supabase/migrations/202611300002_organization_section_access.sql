-- Granular client organization access for invited representatives.
alter table public.organization_members
  add column if not exists job_title text not null default '',
  add column if not exists access jsonb not null default '{}'::jsonb;

alter table public.organization_invitations
  add column if not exists job_title text not null default '',
  add column if not exists access jsonb not null default '{}'::jsonb;

create or replace function public.has_org_access(p_organization_id uuid, p_permission text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and (
        m.role in ('owner','photographer')
        or (m.role = 'director' and coalesce((m.access ->> p_permission)::boolean, false))
      )
  );
$$;

revoke all on function public.has_org_access(uuid,text) from public, anon;
grant execute on function public.has_org_access(uuid,text) to authenticated;

-- The old broad snapshot policy exposed every section to every organization member.
drop policy if exists workspace_snapshots_read_member on public.workspace_snapshots;
create policy workspace_snapshots_read_editor on public.workspace_snapshots
  for select to authenticated using (public.has_org_role(organization_id, array['owner','photographer']::public.organization_role[]));

create or replace function public.load_workspace_snapshot(p_organization_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  member_row public.organization_members;
  result_row public.workspace_snapshots;
  payload jsonb;
  state_json jsonb;
  planner_json jsonb;
  catalog_json jsonb;
  permission jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into member_row from public.organization_members
    where organization_id = p_organization_id and user_id = auth.uid() and status = 'active';
  if not found then raise exception 'FORBIDDEN'; end if;
  select * into result_row from public.workspace_snapshots where organization_id = p_organization_id;
  if not found then return null; end if;
  payload := result_row.payload;

  if member_row.role = 'director' then
    permission := member_row.access;
    state_json := coalesce(payload -> 'state', '{}'::jsonb);
    state_json := jsonb_set(state_json, '{finances}', '[]'::jsonb, true);
    state_json := jsonb_set(state_json, '{gear}', '[]'::jsonb, true);
    state_json := jsonb_set(state_json, '{rubrics}', '[]'::jsonb, true);
    state_json := jsonb_set(state_json, '{socials}', '[]'::jsonb, true);
    state_json := jsonb_set(state_json, '{statuses}', '[]'::jsonb, true);
    state_json := jsonb_set(state_json, '{gearCats}', '[]'::jsonb, true);
    state_json := jsonb_set(state_json, '{portCats}', '[]'::jsonb, true);
    if coalesce((permission ->> 'projects')::boolean, false) is not true then
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', project_row -> 'id', 'name', project_row -> 'name',
        'orgId', project_row -> 'orgId', 'color', project_row -> 'color',
        'archived', project_row -> 'archived'
      )), '[]'::jsonb) into planner_json
      from jsonb_array_elements(coalesce(state_json -> 'projects','[]'::jsonb)) as projects(project_row);
      state_json := jsonb_set(state_json, '{projects}', planner_json, true);
    end if;
    if coalesce((permission ->> 'shoots')::boolean, false) is not true then
      state_json := jsonb_set(state_json, '{shoots}', '[]'::jsonb, true);
      state_json := jsonb_set(state_json, '{tasks}', '[]'::jsonb, true);
    end if;
    if coalesce((permission ->> 'content')::boolean, false) is not true then
      state_json := jsonb_set(state_json, '{planner,topics}', '[]'::jsonb, true);
      state_json := jsonb_set(state_json, '{planner,works}', '[]'::jsonb, true);
      state_json := jsonb_set(state_json, '{planner,folders}', '[]'::jsonb, true);
      state_json := jsonb_set(state_json, '{links}', '[]'::jsonb, true);
      state_json := jsonb_set(state_json, '{files}', '[]'::jsonb, true);
      state_json := jsonb_set(state_json, '{portfolio}', '[]'::jsonb, true);
      state_json := jsonb_set(state_json, '{rubrics}', '[]'::jsonb, true);
      state_json := jsonb_set(state_json, '{socials}', '[]'::jsonb, true);
      state_json := jsonb_set(state_json, '{statuses}', '[]'::jsonb, true);
      state_json := jsonb_set(state_json, '{portCats}', '[]'::jsonb, true);
    end if;
    if coalesce((permission ->> 'publications')::boolean, false) is not true then
      state_json := jsonb_set(state_json, '{posts}', '[]'::jsonb, true);
    end if;
    if coalesce((permission ->> 'comments')::boolean, false) is not true then
      state_json := jsonb_set(state_json, '{approvalRequests}', '[]'::jsonb, true);
      state_json := jsonb_set(state_json, '{approvalComments}', '[]'::jsonb, true);
    end if;
    planner_json := coalesce(state_json -> 'planner', '{}'::jsonb);
    if coalesce((permission ->> 'content')::boolean, false) is true then
      select coalesce(jsonb_agg(catalog_row), '[]'::jsonb) into catalog_json
      from jsonb_array_elements(coalesce(planner_json -> 'catalog','[]'::jsonb)) as catalog(catalog_row)
      where catalog_row ->> 'orgId' = payload ->> 'organizationId';
      planner_json := jsonb_set(planner_json, '{catalog}', catalog_json, true);
    else
      planner_json := jsonb_set(planner_json, '{catalog}', '[]'::jsonb, true);
    end if;
    state_json := jsonb_set(state_json, '{planner}', planner_json, true);
    payload := jsonb_set(payload, '{state}', state_json, true);
  end if;

  return jsonb_build_object(
    'organization_id', result_row.organization_id,
    'payload', payload,
    'schema_version', result_row.schema_version,
    'version', result_row.version,
    'updated_at', result_row.updated_at
  );
end;
$$;

revoke all on function public.load_workspace_snapshot(uuid) from public, anon;
grant execute on function public.load_workspace_snapshot(uuid) to authenticated;

-- Reapply per-section row access for direct table access as well as the app snapshot.
drop policy if exists projects_read_member on public.projects;
create policy projects_read_by_access on public.projects for select to authenticated
  using (public.has_org_access(organization_id, 'projects'));

drop policy if exists project_works_read_member on public.project_works;
create policy project_works_read_by_access on public.project_works for select to authenticated
  using (public.has_org_access(organization_id, 'content'));

drop policy if exists topics_read_member on public.topics;
create policy topics_read_by_access on public.topics for select to authenticated
  using (public.has_org_access(organization_id, 'content'));

drop policy if exists topic_work_links_read_member on public.topic_work_links;
create policy topic_work_links_read_by_access on public.topic_work_links for select to authenticated
  using (public.has_org_access(organization_id, 'content'));

drop policy if exists scenes_read_member on public.scenes;
create policy scenes_read_by_access on public.scenes for select to authenticated
  using (public.has_org_access(organization_id, 'shoots'));

drop policy if exists publication_variants_read_member on public.publication_variants;
create policy publication_variants_read_by_access on public.publication_variants for select to authenticated
  using (public.has_org_access(organization_id, 'publications'));

drop policy if exists preparation_items_read_member on public.preparation_items;
create policy preparation_items_read_by_access on public.preparation_items for select to authenticated
  using (public.has_org_access(organization_id, 'shoots'));

drop policy if exists media_assets_read_member on public.media_assets;
create policy media_assets_read_by_access on public.media_assets for select to authenticated
  using (public.has_org_access(organization_id, 'content') or public.has_org_access(organization_id, 'shoots'));

drop policy if exists approval_requests_read_member on public.approval_requests;
create policy approval_requests_read_by_access on public.approval_requests for select to authenticated
  using (public.has_org_access(organization_id, 'comments'));
drop policy if exists approval_requests_decide on public.approval_requests;
create policy approval_requests_decide_by_access on public.approval_requests for update to authenticated
  using (public.has_org_role(organization_id,array['owner']::public.organization_role[]) or public.has_org_access(organization_id,'comments'))
  with check (public.has_org_role(organization_id,array['owner']::public.organization_role[]) or public.has_org_access(organization_id,'comments'));
drop policy if exists approval_comments_read_member on public.approval_comments;
create policy approval_comments_read_by_access on public.approval_comments for select to authenticated
  using (public.has_org_access(organization_id, 'comments'));
drop policy if exists approval_comments_create_member on public.approval_comments;
create policy approval_comments_create_by_access on public.approval_comments for insert to authenticated
  with check (public.has_org_access(organization_id, 'comments') and author_id = auth.uid());
drop policy if exists approval_comments_update_author on public.approval_comments;
create policy approval_comments_update_author_by_access on public.approval_comments for update to authenticated
  using (author_id = auth.uid() and public.has_org_access(organization_id, 'comments'))
  with check (author_id = auth.uid() and public.has_org_access(organization_id, 'comments'));

drop policy if exists activity_read_member on public.activity_log;
create policy activity_read_owner on public.activity_log for select to authenticated
  using (public.has_org_role(organization_id, array['owner','photographer']::public.organization_role[]));

drop policy if exists project_media_read on storage.objects;
create policy project_media_read_by_access on storage.objects for select to authenticated
  using (
    bucket_id = 'project-media'
    and (
      public.has_org_role(public.safe_uuid((storage.foldername(name))[1]), array['owner','photographer']::public.organization_role[])
      or (
        (public.has_org_access(public.safe_uuid((storage.foldername(name))[1]), 'content')
          or public.has_org_access(public.safe_uuid((storage.foldername(name))[1]), 'shoots'))
      )
    )
  );

drop function if exists public.create_organization_invitation(uuid,text);
create function public.create_organization_invitation(p_organization_id uuid,p_email text,p_job_title text,p_access jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  normalized_email text := lower(trim(coalesce(p_email, '')));
  clean_access jsonb;
  token text := encode(gen_random_bytes(32), 'hex');
  invite_id uuid;
  org_name text;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then raise exception 'FORBIDDEN'; end if;
  if normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'INVALID_EMAIL'; end if;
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
  insert into public.organization_invitations (organization_id,email,role,token_hash,invited_by,job_title,access)
    values (p_organization_id,normalized_email,'director',encode(digest(token,'sha256'),'hex'),auth.uid(),left(trim(coalesce(p_job_title,'')),120),clean_access)
    returning id into invite_id;
  return jsonb_build_object('id',invite_id,'email',normalized_email,'role','director','job_title',left(trim(coalesce(p_job_title,'')),120),'access',clean_access,'organization_name',org_name,'token',token,'expires_at',now()+interval '7 days');
end;
$$;

create or replace function public.update_organization_member_access(p_organization_id uuid,p_user_id uuid,p_job_title text,p_access jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare clean_access jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.has_org_role(p_organization_id,array['owner']::public.organization_role[]) then raise exception 'FORBIDDEN'; end if;
  clean_access := jsonb_build_object(
    'projects', coalesce((p_access ->> 'projects')::boolean,false),
    'shoots', coalesce((p_access ->> 'shoots')::boolean,false),
    'content', coalesce((p_access ->> 'content')::boolean,false),
    'publications', coalesce((p_access ->> 'publications')::boolean,false),
    'comments', coalesce((p_access ->> 'comments')::boolean,false)
  );
  update public.organization_members set job_title=left(trim(coalesce(p_job_title,'')),120),access=clean_access
  where organization_id=p_organization_id and user_id=p_user_id and status='active' and role='director';
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;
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
  select * into invitation from public.organization_invitations where token_hash=encode(digest(p_token,'sha256'),'hex') for update;
  if not found or invitation.status<>'pending' then raise exception 'INVITATION_NOT_FOUND'; end if;
  if invitation.expires_at<=now() then update public.organization_invitations set status='expired' where id=invitation.id; raise exception 'INVITATION_EXPIRED'; end if;
  if account_email='' or account_email<>invitation.email then raise exception 'EMAIL_MISMATCH'; end if;
  insert into public.organization_members (organization_id,user_id,email,role,status,job_title,access)
    values (invitation.organization_id,auth.uid(),account_email,'director','active',invitation.job_title,invitation.access)
    on conflict (organization_id,user_id) do update set email=excluded.email,role='director',status='active',job_title=excluded.job_title,access=excluded.access;
  update public.organization_invitations set status='accepted',accepted_at=now() where id=invitation.id;
  select name into org_name from public.organizations where id=invitation.organization_id;
  return jsonb_build_object('organization_id',invitation.organization_id,'organization_name',org_name,'role','director','job_title',invitation.job_title,'access',invitation.access);
end;
$$;

revoke all on function public.create_organization_invitation(uuid,text,text,jsonb) from public, anon;
revoke all on function public.update_organization_member_access(uuid,uuid,text,jsonb) from public, anon;
revoke all on function public.accept_organization_invitation(text) from public, anon;
grant execute on function public.create_organization_invitation(uuid,text,text,jsonb) to authenticated;
grant execute on function public.update_organization_member_access(uuid,uuid,text,jsonb) to authenticated;
grant execute on function public.accept_organization_invitation(text) to authenticated;
