import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const migration = await readFile('supabase/migrations/202612040001_access_hardening.sql', 'utf8');

assert.match(migration, /revoke insert, update, delete on public\.organization_members from authenticated/i);
assert.match(migration, /create table if not exists public\.organization_access_audit/i);
assert.match(migration, /create trigger organization_members_access_audit/i);
assert.match(migration, /create trigger organization_invitations_access_audit/i);
assert.match(migration, /create or replace function public\.restore_organization_member/i);
assert.match(migration, /grant execute on function public\.restore_organization_member\(uuid, uuid\) to authenticated/i);

assert.doesNotMatch(migration, /grant\s+(?:all|insert|update|delete).*organization_members\s+to\s+authenticated/i);
console.log('security hardening checks passed');

