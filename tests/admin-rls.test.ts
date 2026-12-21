import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import test from 'node:test';

test('Google location catalog administration in isolated PostgreSQL', async () => {
  const db = new PGlite();
  try {
    const admin = '00000000-0000-4000-8000-000000000001';
    const player = '00000000-0000-4000-8000-000000000002';
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key,is_anonymous boolean not null default false);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
      $$;
      grant usage on schema auth to anon, authenticated;
      insert into auth.users values ('${admin}'),('${player}');
    `);
    for (const migration of ['20261124185830_verified_location_catalog.sql', '20261213182500_location_catalog_admin.sql',
      '20261214112733_google_location_catalog.sql']) {
      await db.exec(await readFile(new URL('../supabase/migrations/' + migration, import.meta.url), 'utf8'));
    }
    const query = <T>(sql: string, args?: unknown[]) => db.query<T>(sql, args).then(result => result.rows);
    const setRole = async (role: 'anon' | 'authenticated', uid = '') => {
      await db.exec('reset role');
      await query("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
      await db.exec('set role ' + role);
    };
    const permissions = async () => (await query<{ allowed: boolean }>(
      'select public.can_manage_location_catalog() as allowed'))[0].allowed;
    const table = 'public.google_location_catalog';
    const published = () => query<{ id: string }>(`select id from ${table}`);
    const draft = () => query<{ id: string }>(
      `insert into ${table}(name,longitude,latitude,environment) values ('Sofia',23.32,42.70,'urban') returning id`);
    const transition = async (id: string, revision: number, status: string) => (await query<{ changed: boolean }>(
      'select public.admin_transition_google_location($1,$2,$3) as changed', [id, revision, status]))[0].changed;

    await query('insert into geoquest_private.catalog_admins values ($1)', [admin]);
    await setRole('authenticated', player);
    assert.equal(await permissions(), false);
    await assert.rejects(draft(), { code: '42501' });
    await assert.rejects(query('insert into geoquest_private.catalog_admins values ($1)', [player]), { code: '42501' });

    await setRole('authenticated', admin);
    assert.equal(await permissions(), true);
    const [{ id }] = await draft();
    await assert.rejects(draft(), { code: '23505' });
    await assert.rejects(query(`update ${table} set longitude=4`), { code: '23514' });
    await assert.rejects(query(`update ${table} set status='published'`), { code: '42501' });
    await assert.rejects(query(`insert into ${table}(name,longitude,latitude,environment,status) values ('Place',24,42,'urban','published')`), { code: '42501' });
    assert.equal(await transition(id, 1, 'published'), false);
    await query(`update ${table} set name='София' where id=$1 and admin_revision=1`, [id]);
    assert.equal(await transition(id, 1, 'verified'), false);
    assert.equal(await transition(id, 2, 'verified'), true);
    assert.deepEqual(await query(`update ${table} set name='Other' where id=$1 returning id`, [id]), []);

    await setRole('anon');
    assert.deepEqual(await published(), []);
    await assert.rejects(query(`select name from ${table}`), { code: '42501' });
    await assert.rejects(transition(id, 3, 'published'), { code: '42501' });
    await setRole('authenticated', player);
    assert.deepEqual(await published(), []);
    await assert.rejects(transition(id, 3, 'published'), { code: '42501' });
    assert.deepEqual(await query(`delete from ${table} where id=$1 returning id`, [id]), []);

    await setRole('authenticated', admin);
    assert.equal(await transition(id, 3, 'published'), true);
    assert.deepEqual(await query(`delete from ${table} where id=$1 returning id`, [id]), []);
    await setRole('anon');
    assert.deepEqual(await published(), [{ id }]);
    await setRole('authenticated', player);
    assert.deepEqual(await published(), [{ id }]);
    assert.deepEqual(await query(`update ${table} set name='Player edit' where id=$1 returning id`, [id]), []);
    assert.deepEqual(await query(`delete from ${table} where id=$1 returning id`, [id]), []);

    await setRole('authenticated', admin);
    assert.equal(await transition(id, 4, 'draft'), true);
    assert.deepEqual(await query(`delete from ${table} where id=$1 and admin_revision=4 returning id`, [id]), []);
    await setRole('anon');
    assert.deepEqual(await published(), []);
    await setRole('authenticated', admin);
    assert.deepEqual(await query(`delete from ${table} where id=$1 and admin_revision=5 returning id`, [id]), [{ id }]);

    await db.exec('reset role');
    await query('update auth.users set is_anonymous=true where id=$1', [admin]);
    await setRole('authenticated', admin);
    assert.equal(await permissions(), false);
    await assert.rejects(draft(), { code: '42501' });
    await db.exec('reset role');
    await query('update auth.users set is_anonymous=false where id=$1', [admin]);
    await query('delete from geoquest_private.catalog_admins where user_id=$1', [admin]);
    await setRole('authenticated', admin);
    assert.equal(await permissions(), false);
    await assert.rejects(draft(), { code: '42501' });
  } finally {
    await db.close();
  }
});
