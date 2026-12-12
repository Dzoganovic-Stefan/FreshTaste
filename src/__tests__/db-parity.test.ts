// Guards that the SQL (schema + seed) and the app code describe the same data.
import fs from 'node:fs';
import path from 'node:path';

import { sampleFarms, sampleProducts } from '@/data/sample-data';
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
