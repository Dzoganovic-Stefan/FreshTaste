// Guards that the SQL (schema + seed) and the app code describe the same data.
import fs from 'node:fs';
import path from 'node:path';

import { FARM_COLUMNS } from '@/data/mappers';
import { ORDER_COLUMNS } from '@/data/orders';
import { sampleFarms, sampleProducts } from '@/data/sample-data';
import { BUCKET, MAX_UPLOAD_BYTES } from '@/lib/images';
import { categories } from '@/theme/tokens';

const read = (...p: string[]) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');
const schema = read('supabase', 'migrations', '20261212120000_schema.sql');
const seed = read('supabase', 'seed.sql');

const enumValues = (name: string) =>
  [
    ...(
      schema.match(new RegExp(`create type public\\.${name} as enum \\(([^)]*)\\)`))?.[1] ?? ''
    ).matchAll(/'([^']+)'/g),
  ].map((m) => m[1]);

it('product_category enum matches the app categories', () => {
  expect(enumValues('product_category')).toEqual(categories.map((c) => c.id));
});

it('order_status enum matches OrderStatus', () => {
  expect(enumValues('order_status')).toEqual([
    'pending',
    'confirmed',
    'ready',
    'picked_up',
    'cancelled',
  ]);
});

it('seed.sql has every sample farm and product with the same prices', () => {
  for (const f of sampleFarms) expect(seed).toContain(`'${f.name}', '${f.town}'`);
  for (const p of sampleProducts) {
    expect(seed).toContain(
      `'${p.name}', '${p.category}', ${p.priceCents}, '${p.unit}', ${p.inStock})`,
    );
  }
});

// --- step 7: approval, place_orders with a request key, image bucket -----------------------------
const step7 = read('supabase', 'migrations', '20261229120000_seller_approval_images.sql');

it('the app reads the columns and arguments that the step 7 migration defines', () => {
  expect(step7).toContain('add column approved boolean not null default false');
  expect(FARM_COLUMNS).toContain('approved');
  expect(step7).toContain('add column request_id uuid');
  expect(ORDER_COLUMNS).toContain('request_id');
  expect(step7).toContain('p_request_id uuid default null');
  expect(step7).toContain(`values ('${BUCKET}', '${BUCKET}', true, ${MAX_UPLOAD_BYTES},`);
  expect(step7).toContain("array['image/jpeg', 'image/png', 'image/webp']");
});

it('the migration drops the old two-argument place_orders and keeps the new one away from anon', () => {
  expect(step7).toContain('drop function public.place_orders(jsonb, jsonb);');
  expect(step7).toMatch(
    /revoke all on function public\.place_orders\(jsonb, jsonb, uuid\) from public, anon;/,
  );
  expect(step7).toContain("raise exception 'sellers cannot place orders'");
  expect(step7).toContain('f.approved is not true');
});

it('sellers get no column privilege on farms.approved (the admin sets it in the dashboard)', () => {
  const rls = read('supabase', 'migrations', '20261212120100_rls.sql');
  const grants = [
    ...(rls + step7).matchAll(/grant (?:insert|update) \(([^)]*)\)\s+on public\.farms/g),
  ];
  expect(grants.length).toBeGreaterThan(0);
  for (const g of grants) expect(g[1]).not.toContain('approved');
  expect(step7).not.toMatch(/grant [^;]*\(approved\)/);
});

it('seed.sql marks the demo farms approved', () => {
  expect(seed).toContain('insert into public.farms (id, owner_id, approved, name');
  expect(seed.match(/, null, true, '/g)).toHaveLength(sampleFarms.length);
});

it('the storage policies compare the folder as text and spell objects.name in full', () => {
  expect(step7.match(/f\.id::text = \(storage\.foldername\(objects\.name\)\)\[1\]/g)).toHaveLength(
    3,
  );
  expect(step7).not.toMatch(/on storage\.objects for update/);
});
