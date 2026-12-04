begin;

create or replace function public.client_portal_data(p_sessions text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if coalesce(cardinality(p_sessions),0)>50 then raise exception 'TOO_MANY_CLIENT_SESSIONS'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'organization',o.name,'owner_name',null,'portal_settings',coalesce(o.portal_settings,'{}'::jsonb),'project_id',p.id::text,'project',p.name,'scope',i.scope,'permissions',i.permissions,'expires_at',cs.expires_at,
    'data',planner_private.client_project_entity_data(i.organization_id,p.id::text,i.permissions)
  ) order by o.name,p.name,i.id),'[]'::jsonb) into result
  from unnest(coalesce(p_sessions,'{}'::text[])) supplied(token)
  join planner_private.client_sessions cs on supplied.token ~ '^[0-9a-f]{64}$' and cs.token_hash=sha256(convert_to(supplied.token,'UTF8')) and cs.expires_at>now()
  join planner_private.client_invitations i on i.id=cs.invitation_id and i.status='accepted'
  join public.organizations o on o.id=i.organization_id and o.deleted_at is null
  join public.projects p on p.organization_id=i.organization_id and p.deleted_at is null and not p.archived and (i.scope='organization' or p.id::text=i.project_id);
  return result;
end;
$$;

commit;
