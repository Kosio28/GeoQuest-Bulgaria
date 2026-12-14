import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import test from 'node:test';

test('catalog administration in isolated PostgreSQL', async t => {
  const db = new PGlite();
  try {
    const A='00000000-0000-4000-8000-000000000001', U='00000000-0000-4000-8000-000000000002';
    const fixture=async (name: string) => readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
    const ok = (message: string) => t.diagnostic(message);
    await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key,is_anonymous boolean not null default false);
    create function auth.uid() returns uuid language sql stable as $$
     select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid; $$;
    grant usage on schema auth to anon, authenticated;
    insert into auth.users values ('${A}'),('${U}');
    `);
    await db.exec(await fixture('20261124185830_verified_location_catalog.sql'));
    await db.exec(await fixture('20261213182500_location_catalog_admin.sql'));
    const metadata=(id: string, coordinates=[23.32,42.7])=>JSON.stringify({id,coordinates,region:'Southwest',environment:'urban',cameraType:'spherical',verification:'metadata'});
    const q=(sql: string,args?: unknown[])=>db.query(sql,args).then(x=>x.rows);
    const set=async (role: 'anon' | 'authenticated',uid='',anonymous=false)=>{
     await db.exec('reset role');
     await q("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
     if (uid === A) await q('update auth.users set is_anonymous=$1 where id=$2',[anonymous,uid]);
     await db.exec('set role '+role);
    };
    const rejected=async(promise: Promise<unknown>, message: string)=>{await assert.rejects(promise,e=>String(e instanceof Error ? e.message : e).includes(message));ok(message)};
    await q("insert into geoquest_private.catalog_admins values ($1)",[A]);
    await q("insert into public.location_catalog(panorama_id,metadata,verification_status,verified_at) values ('10',$1,'verified',now()),('20',$2,'pending',null)",[metadata('10'),metadata('20')]);
    await set('anon');
    assert.deepEqual((await q('select panorama_id from public.location_catalog')).map(x=>x.panorama_id),['10']);ok('guest sees verified rows only');
    await set('authenticated',U);
    assert.equal((await q('select public.can_manage_location_catalog() as permitted'))[0].permitted,false);
    assert.deepEqual((await q('select panorama_id from public.location_catalog')).map(x=>x.panorama_id),['10']);ok('ordinary user sees verified rows only and has no admin permission');
    await rejected(q("insert into public.location_catalog(panorama_id,metadata,verification_status,verified_at) values ('30',$1,'pending',null)",[metadata('30')]),'row-level security policy');
    assert.deepEqual(await q("delete from public.location_catalog where panorama_id='10' returning panorama_id"),[]);ok('ordinary user cannot delete');
    assert.deepEqual(await q("update public.location_catalog set verification_status='pending',verified_at=null where panorama_id='10' returning panorama_id"),[]);ok('ordinary user cannot update');
    await rejected(q('insert into geoquest_private.catalog_admins values ($1)',[U]),'permission denied');
    await set('authenticated',A,true);
    assert.equal((await q('select public.can_manage_location_catalog() as permitted'))[0].permitted,false);ok('anonymous Auth session is not an administrator');
    await set('authenticated',A);
    assert.equal((await q('select public.can_manage_location_catalog() as permitted'))[0].permitted,true);
    assert.equal((await q('select panorama_id from public.location_catalog')).length,2);ok('authorized admin reads all status rows');
    await q("insert into public.location_catalog(panorama_id,metadata,verification_status,verified_at) values ('30',$1,'pending',null)",[metadata('30')]);ok('authorized admin creates a valid draft');
    assert.deepEqual(await q("delete from public.location_catalog where panorama_id='10' returning panorama_id"),[]);
    assert.deepEqual(await q("update public.location_catalog set verification_status='pending',verified_at=null where panorama_id='10' returning panorama_id"),[]);
    const [updated]=await q("update public.location_catalog set metadata=$1, verification_status='unavailable',verified_at=null where panorama_id='30' and admin_revision=1 returning admin_revision",[metadata('30',[24.7,42.1])]);
    assert.equal(Number(updated.admin_revision),2);ok('authorized admin updates draft and increments revision');
    assert.deepEqual(await q("delete from public.location_catalog where panorama_id='30' and admin_revision=1 returning panorama_id"),[]);ok('stale revision prevents delete in app write shape');
    await rejected(q("update public.location_catalog set verification_status='verified',verified_at=now() where panorama_id='30'"),'row-level security policy');
    await rejected(q("update public.location_catalog set metadata=$1 where panorama_id='30'",[metadata('30',[4,40])]),'row-level security policy');
    await rejected(q("insert into public.location_catalog(panorama_id,metadata,verification_status,verified_at) values ('40','{}','pending',null)"),'row-level security policy');
    await rejected(q("update public.location_catalog set panorama_id='31' where panorama_id='30'"),'permission denied');
    assert.deepEqual(await q("delete from public.location_catalog where panorama_id='30' and admin_revision=2 returning panorama_id"),[{panorama_id:'30'}]);ok('authorized admin deletes current revision');
    await db.exec('reset role');
    await q('delete from geoquest_private.catalog_admins where user_id=$1',[A]);
    await set('authenticated',A);
    assert.equal((await q('select public.can_manage_location_catalog() as permitted'))[0].permitted,false);
    assert.deepEqual((await q('select panorama_id from public.location_catalog')).map(x=>x.panorama_id),['10']);ok('revocation immediately closes admin read access');
  } finally {
    await db.close();
  }
});
