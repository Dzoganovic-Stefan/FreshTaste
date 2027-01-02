// Guards that the SQL (schema + seed) and the app code describe the same data.
import fs from 'node:fs';
import path from 'node:path';

import {
  ADDRESS_MAX,
  DAILY_ORDERS_MAX,
  DISPLAY_NAME_MAX,
  FARM_DESCRIPTION_MAX,
  FARM_NAME_MAX,
  limitMessage,
  PENDING_ORDERS_MAX,
  PICKUP_HOURS_MAX,
  PICTURES_PER_FARM_MAX,
  PRODUCT_NAME_MAX,
  PRODUCTS_PER_FARM_MAX,
  TOWN_MAX,
  UNIT_MAX,
} from '@/data/limits';
import { FARM_COLUMNS } from '@/data/mappers';
import { FARM_ORDER_COLUMNS, ORDER_COLUMNS } from '@/data/orders';
import { sampleFarms, sampleProducts } from '@/data/sample-data';
import { NOTE_MAX } from '@/data/types';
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

// --- step 9: messages, buyer email, reply rules, place_orders with notes, one product per picture --
const step9 = read('supabase', 'migrations', '20261230120000_seller_orders.sql');
const trigger = step9
  .slice(
    step9.indexOf('create or replace function public.orders_enforce_status_path'),
    step9.indexOf('drop function public.place_orders('),
  )
  .replace(/--.*$/gm, ''); // comments may talk about "security definer"; only the code counts

it('the app reads the order columns that the step 9 migration adds', () => {
  for (const c of ['buyer_email text', 'buyer_note text', 'seller_note text']) {
    expect(step9).toContain(`alter table public.orders add column ${c};`);
  }
  for (const c of ['buyer_note', 'seller_note']) expect(ORDER_COLUMNS).toContain(c);
  for (const c of ['buyer_note', 'seller_note', 'buyer_email', 'buyer_name']) {
    expect(FARM_ORDER_COLUMNS).toContain(c);
  }
  // the buyer's own reader does not ask for the email column
  expect(ORDER_COLUMNS).not.toContain('buyer_email');
});

it('both messages are limited to the same number of characters as the app field', () => {
  expect(NOTE_MAX).toBe(300);
  expect(step9).toMatch(/orders_buyer_note_len[\s\S]*?char_length\(buyer_note\) <= 300/);
  expect(step9).toMatch(/orders_seller_note_len[\s\S]*?char_length\(seller_note\) <= 300/);
});

it('the buyer email is filled in for old orders from auth.users', () => {
  expect(step9).toMatch(
    /update public\.orders o\s+set buyer_email = u\.email\s+from auth\.users u\s+where u\.id = o\.buyer_id/,
  );
});

it('only one place_orders exists: the three-argument one is dropped, the new one has p_notes', () => {
  expect(step9).toContain('drop function public.place_orders(jsonb, jsonb, uuid);');
  expect(step9).toContain("p_notes jsonb default '{}'::jsonb");
  expect(step9).toMatch(
    /revoke all on function public\.place_orders\(jsonb, jsonb, uuid, jsonb\) from public, anon;/,
  );
  expect(step9).toMatch(
    /grant execute on function public\.place_orders\(jsonb, jsonb, uuid, jsonb\) to authenticated;/,
  );
  // the app sends exactly these argument names
  for (const arg of ['p_lines', 'p_pickup_dates', 'p_request_id', 'p_notes']) {
    expect(step9).toContain(arg);
  }
});

it('the email comes from auth.users, never from the app', () => {
  expect(step9).toContain('select u.email into v_email from auth.users u where u.id = v_uid;');
  expect(step9).not.toMatch(/p_email|p_buyer_email/);
});

it('the notes are not part of the request hash', () => {
  // the assignment, not the `v_hash text;` declaration
  const hash = step9.match(/v_hash := md5\(([\s\S]*?)\n\s*\);/)?.[1] ?? '';
  expect(hash).toContain('p_lines'); // it really found the expression
  expect(hash).toContain('p_pickup_dates');
  expect(hash).not.toContain('p_notes');
  expect(hash).not.toMatch(/note/i);
});

it('sellers may update only status and seller_note, never the buyer fields', () => {
  expect(step9).toContain('grant update (status, seller_note) on public.orders to authenticated;');
  expect(step9).not.toMatch(
    /grant [^;]*\(([^)]*)(buyer_note|buyer_email)[^)]*\)\s+on public\.orders/,
  );
});

it('the trigger slice is only the trigger (it ends where the place_orders part starts)', () => {
  expect(trigger).toContain('orders_enforce_status_path');
  expect(trigger).not.toContain('place_orders');
  expect(trigger.length).toBeGreaterThan(500);
});

it('the trigger checks the reply BEFORE it returns early for an unchanged status, and is not security definer', () => {
  const reply = trigger.indexOf('new.seller_note is distinct from old.seller_note');
  const early = trigger.indexOf('new.status = old.status');
  expect(reply).toBeGreaterThan(-1);
  expect(early).toBeGreaterThan(-1);
  expect(reply).toBeLessThan(early);
  expect(trigger).not.toMatch(/security definer/i);
  expect(trigger).toContain("raise exception 'only the farm can write the reply'");
  expect(trigger).toContain("raise exception 'the reply can no longer be changed'");
  expect(trigger).toMatch(/old\.status in \('picked_up', 'cancelled'\)/);
});

it('one product per picture in a farm: a unique index, and the app knows its error code', () => {
  expect(step9).toMatch(
    /create unique index products_farm_photo_uniq on public\.products \(farm_id, photo_url\)\s+where photo_url is not null;/,
  );
  // the code the app treats as "this product exists" is the one Postgres uses for a unique violation
  const seller = read('src', 'data', 'seller.ts');
  expect(seller).toContain("const UNIQUE_VIOLATION = '23505';");
});

it('rls.sql checks the step 9 rules (so db:test covers them once the migration is applied)', () => {
  const rls = read('supabase', 'tests', 'rls.sql');
  for (const needle of [
    'seller_note',
    'p_notes',
    'unique_violation',
    'RLS_TESTS_PASSED: % checks',
  ]) {
    expect(rls).toContain(needle);
  }
});

// --- step 9d: limits ------------------------------------------------------------------------------
const step9d = read('supabase', 'migrations', '20270101120000_limits.sql');
const sql9d = step9d.replace(/--.*$/gm, ''); // only the code counts

it('the lengths in the database are the ones the app uses', () => {
  for (const [name, column, max] of [
    ['farms_name_len', 'name', FARM_NAME_MAX],
    ['farms_town_len', 'town', TOWN_MAX],
    ['farms_address_len', 'pickup_address', ADDRESS_MAX],
    ['farms_hours_len', 'pickup_hours', PICKUP_HOURS_MAX],
    ['farms_description_len', 'description', FARM_DESCRIPTION_MAX],
    ['products_name_len', 'name', PRODUCT_NAME_MAX],
    ['products_unit_len', 'unit', UNIT_MAX],
    ['profiles_display_name_len', 'display_name', DISPLAY_NAME_MAX],
  ] as const) {
    expect(sql9d).toContain(`constraint ${name} check (char_length(${column}) <= ${max});`);
  }
  expect(sql9d).toContain(`), ${DISPLAY_NAME_MAX})`); // the sign-up cut
});

it('the counts in the database are the ones the app names', () => {
  expect(sql9d).toContain(`v_pending + v_new > ${PENDING_ORDERS_MAX} `);
  expect(sql9d).toContain(`v_day + v_new > ${DAILY_ORDERS_MAX} `);
  expect(sql9d).toContain(`>= ${PRODUCTS_PER_FARM_MAX} then`);
  expect(sql9d).toContain(`>= ${PICTURES_PER_FARM_MAX} then`);
});

it('every database refusal of step 9d has a message in the app', () => {
  const names = [
    ...sql9d.matchAll(/add constraint (\w+)/g),
    ...sql9d.matchAll(/raise exception '(limit: [a-z ]+?) \(/g),
  ].map((m) => m[1]);
  expect(names.length).toBe(15); // 8 lengths, 3 links, 4 counts
  for (const n of names) expect(limitMessage({ message: n })).toBeTruthy();
});

it('place_orders keeps its arguments and locks the buyer before it counts', () => {
  const fn = sql9d.slice(sql9d.indexOf('create or replace function public.place_orders('));
  const signature = (s: string) =>
    s
      .match(/create (?:or replace )?function public\.place_orders\(([\s\S]*?)\)\s+returns/)?.[1]
      .replace(/\s+/g, ' ');
  expect(signature(fn)).toBe(signature(step9));
  expect(sql9d).not.toContain('drop function');
  const lock = fn.indexOf("hashtextextended('place_orders:' || v_uid::text, 0)");
  const replay = fn.indexOf('o.request_id = p_request_id limit 1');
  const count = fn.indexOf('into v_pending, v_day');
  const insert = fn.indexOf('insert into public.orders');
  expect(lock).toBeGreaterThan(-1);
  expect(lock).toBeLessThan(replay);
  expect(replay).toBeLessThan(count);
  expect(count).toBeLessThan(insert);
});

it('picture links are tied to the bucket of the project and to the farm', () => {
  expect(sql9d).toContain(`/storage/v1/object/public/${BUCKET}/'::text`);
  for (const [column, farm] of [
    ['logo_url', 'id'],
    ['cover_url', 'id'],
    ['photo_url', 'farm_id'],
  ]) {
    expect(sql9d).toContain(`check (public.is_farm_picture(${column}, ${farm}));`);
  }
});

it('the demo data is within the limits and has no picture links', () => {
  for (const f of sampleFarms) {
    expect(f.name.length).toBeLessThanOrEqual(FARM_NAME_MAX);
    expect(f.town.length).toBeLessThanOrEqual(TOWN_MAX);
    expect(f.pickupAddress.length).toBeLessThanOrEqual(ADDRESS_MAX);
    expect(f.pickupHours.length).toBeLessThanOrEqual(PICKUP_HOURS_MAX);
    expect(f.description.length).toBeLessThanOrEqual(FARM_DESCRIPTION_MAX);
  }
  for (const p of sampleProducts) {
    expect(p.name.length).toBeLessThanOrEqual(PRODUCT_NAME_MAX);
    expect(p.unit.length).toBeLessThanOrEqual(UNIT_MAX);
  }
  expect(seed).not.toMatch(/logo_url|cover_url|photo_url/);
});

it('rls.sql checks the step 9d limits', () => {
  const rls = read('supabase', 'tests', 'rls.sql');
  for (const needle of [
    'limit: pending%',
    'limit: daily%',
    'limit: products%',
    'limit: pictures%',
    'public.farm_images_base()',
    "repeat('č', 61)",
  ]) {
    expect(rls).toContain(needle);
  }
});
