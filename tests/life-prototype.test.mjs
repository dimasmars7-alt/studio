import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
const source=readFileSync(new URL('../life/index.html',import.meta.url),'utf8');
const inline=source.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(inline,'inline prototype logic exists');
new Script(inline[1]);
for(const page of ['home','calendar','tasks','goals','finance','habits','homeProjects','purchases','settings'])
  assert.match(source,new RegExp('id="page-'+page+'"'));
assert.match(source,/life-data-change/);
assert.match(source,/cloud-ui\.js/);
assert.match(source,/window\.lifeApp=\{/);
assert.match(source,/class="form" id="transaction-form"/);
const sql=readFileSync(new URL('../life/supabase/migrations/202612190001_life_shtab.sql',import.meta.url),'utf8');
assert.match(sql,/enable row level security/i);
assert.match(sql,/REVISION_CONFLICT/);
assert.match(sql,/life_telegram_links/);
console.log('life prototype: structure and script syntax OK');
