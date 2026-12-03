-- Entity sync keeps the relational links in the prepared tables while the
-- application payload preserves fields that are specific to the local planner.
-- workspace_snapshots remains a compatibility projection for client portals
-- until their read path is moved to these entities.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'projects','project_works','topics','scenes','publication_variants',
    'preparation_items','media_assets'
  ] loop
    execute format('alter table public.%I add column if not exists app_data jsonb not null default ''{}''::jsonb', table_name);
  end loop;
end;
$$;

create index if not exists projects_entity_payload_idx on public.projects (organization_id, updated_at);
create index if not exists topics_entity_payload_idx on public.topics (organization_id, updated_at);
create index if not exists scenes_entity_payload_idx on public.scenes (organization_id, updated_at);
create index if not exists variants_entity_payload_idx on public.publication_variants (organization_id, updated_at);
create index if not exists media_entity_payload_idx on public.media_assets (organization_id, updated_at);
