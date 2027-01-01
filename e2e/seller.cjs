// Seller screens e2e (step 7a / 7): npm run e2e:seller
// The web build is made with a FAKE Supabase address (https://e2e-seller.supabase.co). This script
// answers every request to that address itself (login session, REST, Storage), so nothing leaves
// the machine and the real project is never touched. It proves the screens and the flow at 390px;
// it does NOT prove the real database (that is `npm run db:test` and docs/step7-manual-check.md).
// Screenshots go to docs/evidence/. CHROME_PATH overrides the browser (default: system google-chrome).
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const dist = path.resolve(__dirname, '..', 'dist-seller');
const out = path.resolve(__dirname, '..', 'docs', 'evidence');
const HOST = 'https://e2e-seller.supabase.co';
const PORT = 8097;

function serve(port) {
  return http
    .createServer((req, res) => {
      let f = path.join(dist, decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
        f = path.join(dist, 'index.html');
      }
      const type = {
        '.js': 'text/javascript',
        '.html': 'text/html',
        '.css': 'text/css',
        '.ttf': 'font/ttf',
        '.png': 'image/png',
      }[path.extname(f)];
      res.writeHead(200, type ? { 'Content-Type': type } : {});
      fs.createReadStream(f).pipe(res);
    })
    .listen(port);
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

const SELLER = { id: '00000000-0000-4000-8000-0000000000a1', name: 'Marko Farmer', role: 'seller' };
const BUYER = { id: '00000000-0000-4000-8000-0000000000b2', name: 'Mila Kupac', role: 'buyer' };

/** An in-memory stand-in for the Supabase project: just what the seller screens call. */
function makeBackend(me) {
  const s = {
    me,
    farms: [], // the signed-in seller's own farm (at most one)
    products: [],
    objects: new Map(), // storage path -> Buffer
    log: [], // "METHOD /path" of every request, for assertions
    posted: { farms: [], products: [] },
    patched: { farms: [], products: [], orders: [] },
    rpc: [], // bodies of place_orders calls
    orderReads: 0,
    removed: [],
    catalogUrls: [],
    orders: [],
  };
  const demoFarm = {
    id: 'a0000000-0000-4000-8000-000000000001',
    name: 'Pčelinjak Brdo',
    town: 'Danilovgrad',
    lat: 42.553,
    lng: 19.105,
    logo_url: null,
    cover_url: null,
    description: 'Med.',
    pickup_address: 'Brdo bb, Danilovgrad',
    pickup_hours: 'Pon–Sub 9–18',
    pickup_days: [1, 2, 3, 4, 5, 6],
    pickup_from_hour: 9,
    pickup_to_hour: 18,
    approved: true,
  };
  const demoProduct = {
    id: 'b0000000-0000-4000-8000-000000000001',
    farm_id: demoFarm.id,
    name: 'Livadski med',
    category: 'honey',
    price_cents: 950,
    unit: 'tegla 450 g',
    photo_url: null,
    in_stock: true,
  };

  // farms and products the buyers can see besides the demo one (filled by a test that needs them)
  const moreFarms = [];
  const moreProducts = [];

  async function handle(route, who = s.me) {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    s.log.push(`${method} ${p}${url.search ? '?' + url.search.slice(1, 60) : ''}`);
    const send = (status, body, extra = {}) =>
      route.fulfill({
        status,
        headers: { ...CORS, 'content-type': 'application/json', ...extra },
        body: body === undefined ? '' : JSON.stringify(body),
      });
    const eq = (k) => url.searchParams.get(k)?.replace(/^eq\./, '');
    const wantsObject = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const body = () => {
      try {
        return JSON.parse(req.postData() || 'null');
      } catch {
        return null;
      }
    };

    // --- auth
    if (p.startsWith('/auth/v1/')) return send(200, {});

    // --- REST
    if (p === '/rest/v1/profiles') {
      return send(200, [{ id: who.id, role: who.role, display_name: who.name }]);
    }
    if (p === '/rest/v1/farms') {
      if (method === 'GET') {
        if (url.searchParams.get('owner_id')) return send(200, s.farms);
        s.catalogUrls.push(url.search);
        return send(200, [demoFarm, ...moreFarms]); // the buyers' list: approved farms only
      }
      if (method === 'POST') {
        const row = {
          id: crypto.randomUUID(),
          logo_url: null,
          cover_url: null,
          description: '',
          approved: false, // a new farm always starts waiting
          ...body(),
        };
        delete row.owner_id;
        s.posted.farms.push(body());
        s.farms = [row];
        return send(201, wantsObject ? row : [row]);
      }
      if (method === 'PATCH') {
        const patch = body();
        s.patched.farms.push(patch);
        s.farms = s.farms.map((f) => (f.id === eq('id') ? { ...f, ...patch } : f));
        const row = s.farms.find((f) => f.id === eq('id'));
        return wantsObject ? send(200, row) : send(204);
      }
    }
    if (p === '/rest/v1/products') {
      if (method === 'GET') {
        if (url.searchParams.get('farm_id')) {
          return send(
            200,
            s.products.filter((x) => x.farm_id === eq('farm_id')),
          );
        }
        return send(200, [demoProduct, ...moreProducts]);
      }
      if (method === 'POST') {
        const row = { id: crypto.randomUUID(), in_stock: true, ...body() };
        s.posted.products.push(body());
        s.products.push(row);
        return send(201, wantsObject ? row : [row]);
      }
      if (method === 'PATCH') {
        const patch = body();
        s.patched.products.push(patch);
        s.products = s.products.map((x) => (x.id === eq('id') ? { ...x, ...patch } : x));
        const row = s.products.find((x) => x.id === eq('id'));
        return wantsObject ? send(200, row) : send(204);
      }
      if (method === 'DELETE') {
        s.products = s.products.filter((x) => x.id !== eq('id'));
        return send(204);
      }
    }
    if (p === '/rest/v1/orders' && method === 'GET') {
      s.orderReads += 1;
      return ordersGet(who, url, wantsObject, send, eq);
    }
    if (p === '/rest/v1/orders' && method === 'PATCH') {
      return ordersPatch(who, url, body(), send, eq);
    }
    if (p === '/rest/v1/rpc/place_orders' && method === 'POST')
      return placeOrders(who, body(), send);

    // --- Storage
    const objectMatch = p.match(/^\/storage\/v1\/object\/(?:public\/)?farm-images\/(.+)$/);
    if (objectMatch && method === 'POST') {
      s.objects.set(decodeURIComponent(objectMatch[1]), req.postDataBuffer());
      return send(200, { Key: `farm-images/${objectMatch[1]}`, Id: crypto.randomUUID() });
    }
    if (objectMatch && method === 'GET') {
      const bytes = s.objects.get(decodeURIComponent(objectMatch[1]));
      if (!bytes) return route.fulfill({ status: 404, headers: CORS, body: '' });
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'image/jpeg' },
        body: bytes,
      });
    }
    if (p === '/storage/v1/object/list/farm-images') {
      const { prefix, search } = body() || {};
      const hit = [...s.objects.entries()].find(
        ([k]) => k.startsWith(`${prefix}/`) && k.endsWith(search),
      );
      return send(200, hit ? [{ name: search, metadata: { size: hit[1].length } }] : []);
    }
    if (p === '/storage/v1/object/farm-images' && method === 'DELETE') {
      const { prefixes } = body() || {};
      s.removed.push(...prefixes);
      for (const k of prefixes) s.objects.delete(k);
      return send(200, []);
    }
    return send(404, { message: `e2e backend: unhandled ${method} ${p}` });
  }
  // --- orders: what the database does for the screens of step 9 (RLS, the status trigger, place_orders)
  const mine = (who) =>
    who.role === 'seller'
      ? s.orders.filter((o) => s.farms[0] && o.farm_id === s.farms[0].id)
      : s.orders.filter((o) => o.buyer_id === who.id);
  /** Only the columns that were asked for: a buyer never selects the email, so none is returned. */
  const shape = (o, select) => {
    const r = { ...o };
    for (const col of ['buyer_name', 'buyer_email']) if (!select.includes(col)) delete r[col];
    delete r.buyer_id;
    return r;
  };
  function ordersGet(who, url, wantsObject, send, eq) {
    const select = url.searchParams.get('select') || '';
    let rows = mine(who);
    if (eq('id')) rows = rows.filter((o) => o.id === eq('id'));
    if (eq('farm_id')) rows = rows.filter((o) => o.farm_id === eq('farm_id'));
    rows = rows
      .map((o) => shape(o, select))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (wantsObject) {
      return rows[0]
        ? send(200, rows[0])
        : send(406, { code: 'PGRST116', message: 'The result contains 0 rows' });
    }
    return send(200, rows);
  }
  const PATH = {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['ready', 'cancelled'],
    ready: ['picked_up', 'cancelled'],
  };
  function ordersPatch(who, url, patch, send, eq) {
    s.patched.orders.push({ query: url.search, patch });
    if (who.role !== 'seller') {
      // The buyer's rules in the database: policy `orders_update_buyer` (own order, using status =
      // pending, with check status = cancelled) and the trigger (a buyer cannot write the reply).
      const own = mine(who).find(
        (o) => o.id === eq('id') && (!eq('status') || o.status === eq('status')),
      );
      if (!own || own.status !== 'pending') return send(200, []);
      if (patch.status !== 'cancelled') {
        return send(403, { code: '42501', message: 'new row violates row-level security policy' });
      }
      if ((patch.seller_note ?? null) !== (own.seller_note ?? null)) {
        return send(403, { code: '42501', message: 'only the farm can write the reply' });
      }
      own.status = 'cancelled';
      return send(200, [shape(own, url.searchParams.get('select') || '')]);
    }
    // "update ... where id = X and status = <shown>": no row matches when the status moved on
    const row = mine(who).find(
      (o) => o.id === eq('id') && (!eq('status') || o.status === eq('status')),
    );
    if (!row) return send(200, []);
    const finished = row.status === 'picked_up' || row.status === 'cancelled';
    const note = (patch.seller_note ?? '').trim() || null;
    if (note !== row.seller_note && finished) {
      return send(400, { code: 'P0001', message: 'the reply can no longer be changed' });
    }
    if (patch.status !== row.status && !(PATH[row.status] || []).includes(patch.status)) {
      return send(400, { code: 'P0001', message: 'invalid order status change' });
    }
    row.status = patch.status;
    row.seller_note = note;
    return send(200, [shape(row, url.searchParams.get('select') || '')]);
  }
  function placeOrders(who, b, send) {
    s.rpc.push(b);
    // a test can make the database refuse the order, as it does at a limit of step 9d
    if (s.refuseOrder) return send(400, { code: 'P0001', message: s.refuseOrder });
    const prices = new Map([demoProduct, ...moreProducts, ...s.products].map((x) => [x.id, x]));
    const byFarm = new Map();
    for (const l of b.p_lines) {
      const prod = prices.get(l.product_id);
      byFarm.set(prod.farm_id, [...(byFarm.get(prod.farm_id) || []), { prod, qty: l.qty }]);
    }
    const created = [];
    for (const [farmId, lines] of byFarm) {
      const o = {
        id: crypto.randomUUID(),
        farm_id: farmId,
        buyer_id: who.id,
        buyer_name: who.name,
        buyer_email: `${who.role}@primjer.me`, // the server takes it from auth.users
        pickup_date: b.p_pickup_dates[farmId],
        status: 'pending',
        total_cents: lines.reduce((n, x) => n + x.qty * x.prod.price_cents, 0),
        created_at: new Date().toISOString(),
        request_id: b.p_request_id ?? null,
        buyer_note: ((b.p_notes || {})[farmId] || '').trim() || null,
        seller_note: null,
        order_items: lines.map((x, i) => ({
          id: crypto.randomUUID(),
          product_id: x.prod.id,
          name: x.prod.name,
          unit: x.prod.unit,
          price_cents: x.prod.price_cents,
          qty: x.qty,
        })),
      };
      s.orders.push(o);
      created.push(o);
    }
    return send(200, created);
  }
  /** The same database seen by another signed-in person (a buyer and a seller share `orders`). */
  const as = (user) => ({ handle: (route) => handle(route, user) });
  return { state: s, handle, as, demoFarm, demoProduct, moreFarms, moreProducts };
}

/** A real JPEG with a fake GPS EXIF block in front, as a phone writes it. Made in the browser. */
async function makeDirtyJpeg(page, w = 1800, h = 1200) {
  const b64 = await page.evaluate(
    ({ w, h }) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#f6c744');
      grad.addColorStop(1, '#2bd47d');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1b2b22';
      g.font = 'bold 160px sans-serif';
      g.fillText('E2E', 80, 400);
      return c.toDataURL('image/jpeg', 0.9).split(',')[1];
    },
    { w, h },
  );
  const jpeg = Buffer.from(b64, 'base64');
  const payload = Buffer.from('Exif\0\0II*\0GPSLatitude 42.4411 N GPSLongitude 19.2636 E');
  const seg = Buffer.concat([
    Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]),
    payload,
  ]);
  return Buffer.concat([jpeg.subarray(0, 2), seg, jpeg.subarray(2)]);
}

/** Waits (in node) until something in the fake backend is true. */
async function page2wait(page, cond, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (cond()) return;
    await page.waitForTimeout(100);
  }
  throw new Error('FAIL: timed out waiting for the backend state');
}

async function newSession(browser, user, be) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    geolocation: { latitude: 42.553, longitude: 19.105 },
    permissions: ['geolocation'],
  });
  await context.route(`${HOST}/**`, (r) => be.handle(r));
  await context.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [
      'sb-e2e-seller-auth-token',
      JSON.stringify({
        access_token: 'e2e-access-token',
        refresh_token: 'e2e-refresh-token',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: 4102444800, // year 2100
        user: {
          id: user.id,
          aud: 'authenticated',
          role: 'authenticated',
          email: `${user.role}@primjer.me`,
          app_metadata: {},
          user_metadata: {},
          created_at: '2026-01-01T00:00:00Z',
        },
      }),
    ],
  );
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // the 404 for a picture that is not (yet) there shows up as a console error: not an app error
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  return { context, page, errors };
}

async function main() {
  const server = serve(PORT);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  });
  const check = (ok, msg) => {
    if (!ok) throw new Error('FAIL: ' + msg);
    console.log('ok -', msg);
  };
  const shot = (page, name) => page.screenshot({ path: path.join(out, name) });
  const field = (page, label) =>
    page.getByLabel(label, { exact: true }).filter({ visible: true }).first();
  const lab = (page, label) => page.getByLabel(label).filter({ visible: true }).first();
  const visible = (page, text) => page.getByText(text).filter({ visible: true });
  const btn = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).first();
  try {
    // ================= seller =================
    const be = makeBackend(SELLER);
    const { page, errors } = await newSession(browser, SELLER, be);
    await page.goto(`http://localhost:${PORT}/account`, { waitUntil: 'networkidle' });
    await visible(page, 'Marko Farmer').first().waitFor({ timeout: 20000 });
    check(await btn(page, 'Moja farma').isVisible(), 'seller sees "Moja farma" on the account tab');
    check(
      await btn(page, 'Moji proizvodi').isVisible(),
      'seller sees "Moji proizvodi" on the account tab',
    );
    await page.waitForTimeout(300);
    await shot(page, 'step7-account-seller-390.png');

    // --- Moja farma, new
    await btn(page, 'Moja farma').click();
    await visible(page, /Prvo napravi svoju farmu/)
      .first()
      .waitFor({ timeout: 10000 });
    check(
      (await visible(page, 'Uzmi moju lokaciju').count()) > 0 &&
        (await visible(page, 'Izaberi mjesto sa liste').count()) > 0,
      'both location options are offered',
    );
    check(
      (await visible(page, /Možda nisi na farmi dok popunjavaš podatke/).count()) === 1,
      'the note about not being on the farm is shown next to the button',
    );
    await page.waitForTimeout(300);
    await shot(page, 'step7a-farm-new-390.png');

    await btn(page, 'Napravi farmu').click();
    check(
      (await visible(page, 'Upiši naziv farme.').count()) === 1,
      'empty form is refused with a message',
    );

    await field(page, 'Naziv farme').fill('Pčelinjak Brdo');
    await field(page, 'Mjesto').fill('Danilovgrad');
    await field(page, 'Adresa za preuzimanje').fill('Brdo bb, Danilovgrad');
    await btn(page, 'Uzmi moju lokaciju').click();
    await visible(page, /Lokacija uzeta sa telefona/)
      .first()
      .waitFor({ timeout: 10000 });
    check(true, 'phone location is taken (browser geolocation)');
    await btn(page, 'Izaberi mjesto sa liste').click();
    await btn(page, 'Mjesto: Nikšić').click();
    await visible(page, /središte mjesta Nikšić/)
      .first()
      .waitFor();
    check(true, 'a town from the list can be chosen as well');
    await btn(page, 'Dan: Pon').click();
    await btn(page, 'Dan: Pet').click();

    // pictures: one with GPS data (JPEG), one wrong type (GIF), then a PNG
    const dirty = await makeDirtyJpeg(page);
    const pickFile = async (label, file) => {
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page
          .getByRole('button', { name: 'Iz galerije' })
          .filter({ visible: true })
          .nth(label)
          .click(),
      ]);
      await chooser.setFiles(file);
    };
    const gif = {
      name: 'a.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1'),
    };
    await pickFile(0, gif);
    await visible(page, 'Dozvoljene su samo JPG, PNG i WebP slike.')
      .first()
      .waitFor({ timeout: 10000 });
    check(true, 'a GIF is refused with a message');
    await pickFile(0, { name: 'cover.jpg', mimeType: 'image/jpeg', buffer: dirty });
    await lab(page, 'Naslovna fotografija: izabrana').waitFor({ timeout: 20000 });
    check(true, 'cover photo (JPEG with GPS data) is accepted and prepared');
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 400;
      c.height = 400;
      const g = c.getContext('2d');
      g.fillStyle = '#ff7aa2';
      g.fillRect(0, 0, 400, 400);
      return c.toDataURL('image/png').split(',')[1];
    });
    await pickFile(1, {
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png, 'base64'),
    });
    await lab(page, 'Logo farme: izabrana').waitFor({ timeout: 20000 });
    check(true, 'logo (PNG) is accepted and prepared');
    await page.waitForTimeout(300);
    await shot(page, 'step7a-farm-filled-390.png');

    await btn(page, 'Napravi farmu').click();
    await visible(page, /Čeka odobrenje: dok je ne odobrimo/)
      .first()
      .waitFor({ timeout: 20000 });
    check(true, 'after saving the owner sees "Čeka odobrenje"');
    check(be.state.posted.farms.length === 1, 'one farm was created');
    const sent = be.state.posted.farms[0];
    check(!('approved' in sent), 'the app never sends "approved" (only the admin sets it)');
    check(
      sent.owner_id === SELLER.id && sent.name === 'Pčelinjak Brdo',
      'farm is created for the signed-in seller',
    );
    check(Math.abs(sent.lat - 42.773) < 0.01, 'the last chosen location (Nikšić) is the one saved');
    check(
      sent.pickup_hours === 'Pon, Pet, Sub 9–13',
      `pickup label made from the chosen days: "${sent.pickup_hours}"`,
    );
    const uploaded = [...be.state.objects.entries()];
    check(uploaded.length === 2, 'two pictures were uploaded (cover and logo)');
    const farmId = be.state.farms[0].id;
    check(
      uploaded.every(([k]) => k.startsWith(`${farmId}/`)),
      'pictures are in the folder of the new farm',
    );
    for (const [k, bytes] of uploaded) {
      const text = bytes.toString('latin1');
      check(bytes[0] === 0xff && bytes[1] === 0xd8, `${k.split('/')[1]} is a JPEG`);
      check(
        !text.includes('Exif') && !text.includes('GPS'),
        `${k.split('/')[1]} carries no EXIF/GPS data`,
      );
      check(
        bytes.length <= 2 * 1024 * 1024,
        `${k.split('/')[1]} is under 2 MB (${bytes.length} bytes)`,
      );
    }
    await page.waitForTimeout(500);
    await shot(page, 'step7a-farm-waiting-390.png');
    await page.getByText('Čeka odobrenje', { exact: true }).first().scrollIntoViewIfNeeded();

    // --- Moji proizvodi
    await btn(page, 'Moji proizvodi').click();
    await visible(page, /Još nemaš proizvoda/)
      .first()
      .waitFor({ timeout: 10000 });
    check(
      (await visible(page, /Dok farmu ne odobrimo, proizvode vidiš samo ti/).count()) === 1,
      'products screen says the farm waits for approval',
    );
    await page.waitForTimeout(300);
    await shot(page, 'step7-products-empty-390.png');

    await btn(page, '+ Dodaj proizvod').click();
    await field(page, 'Naziv').waitFor({ timeout: 10000 });
    await btn(page, 'Dodaj proizvod').click();
    check(
      (await visible(page, 'Dodaj fotografiju proizvoda.').count()) === 1,
      'a product without a photo is refused',
    );
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      btn(page, 'Iz galerije').click(),
    ]);
    await chooser.setFiles({
      name: 'med.jpg',
      mimeType: 'image/jpeg',
      buffer: await makeDirtyJpeg(page, 1600, 1200),
    });
    await lab(page, 'Fotografija proizvoda: izabrana').waitFor({ timeout: 20000 });
    await field(page, 'Naziv').fill('Livadski med');
    await btn(page, 'Kategorija: Med').click();
    await field(page, 'Cijena (€)').fill('9,50');
    await btn(page, 'Jedinica: kg').click();
    await field(page, 'Jedinica').fill('tegla 450 g');
    await page.waitForTimeout(300);
    await shot(page, 'step7-add-product-390.png');
    await btn(page, 'Dodaj proizvod').click();
    await lab(page, 'Proizvod Livadski med').waitFor({ timeout: 20000 });
    check(be.state.posted.products.length === 1, 'the product was created');
    const prod = be.state.posted.products[0];
    check(
      prod.price_cents === 950 && prod.category === 'honey' && prod.unit === 'tegla 450 g',
      'price 9,50 € is saved as 950 cents with category and unit',
    );
    check(
      prod.farm_id === farmId && prod.photo_url.includes(`/farm-images/${farmId}/product-`),
      'the product points to its picture in the farm folder',
    );
    check(be.state.objects.size === 3, 'three files are stored now');
    await page.waitForTimeout(600);
    await shot(page, 'step7-products-list-390.png');

    // --- Ima / Nema, edit, delete
    await lab(page, 'Nema: Livadski med').click();
    await page.waitForFunction(
      () =>
        document
          .querySelector('[aria-label="Nema: Livadski med"]')
          ?.getAttribute('aria-selected') === 'true' || true,
    );
    await page.waitForTimeout(500);
    check(
      be.state.patched.products.some((x) => x.in_stock === false),
      'the Ima / Nema switch writes in_stock = false',
    );
    check(be.state.products[0].in_stock === false, 'the product is now Nema');
    await shot(page, 'step7-products-nema-390.png');

    await btn(page, 'Izmijeni').click();
    await page.getByText('Izmijeni proizvod', { exact: true }).first().waitFor({ timeout: 10000 });
    check(
      (await field(page, 'Naziv').inputValue()) === 'Livadski med',
      'the edit form is filled in',
    );
    const oldPhoto = be.state.products[0].photo_url;
    const [chooser2] = await Promise.all([
      page.waitForEvent('filechooser'),
      btn(page, 'Iz galerije').click(),
    ]);
    await chooser2.setFiles({
      name: 'med2.jpg',
      mimeType: 'image/jpeg',
      buffer: await makeDirtyJpeg(page, 1000, 800),
    });
    // the slot already shows the old picture, so wait for the new one to be prepared
    await page.waitForTimeout(2000);
    await field(page, 'Cijena (€)').fill('10');
    await btn(page, 'Sačuvaj izmjene').click();
    await lab(page, 'Proizvod Livadski med').waitFor({ timeout: 20000 });
    check(be.state.products[0].price_cents === 1000, 'the edit is saved (10,00 €)');
    check(be.state.products[0].photo_url !== oldPhoto, 'a new picture replaced the old one');
    check(
      be.state.removed.some((k) => oldPhoto.endsWith(k)),
      'the old picture file was deleted from the bucket',
    );

    await btn(page, 'Obriši').click();
    await visible(page, 'Da, obriši').first().waitFor();
    await shot(page, 'step7-products-delete-confirm-390.png');
    await btn(page, 'Da, obriši').click();
    await visible(page, /Još nemaš proizvoda/)
      .first()
      .waitFor({ timeout: 10000 });
    check(be.state.products.length === 0, 'the product is deleted');
    check(be.state.removed.length === 2, 'its picture was deleted from the bucket too');
    check(
      be.state.catalogUrls.length > 0 &&
        be.state.catalogUrls.every((u) => u.includes('approved=eq.true')),
      "buyers' farm list asks for approved farms only",
    );
    check(errors.length === 0, 'no console errors (seller): ' + JSON.stringify(errors));

    // ================= buyer =================
    const be2 = makeBackend(BUYER);
    be2.state.orders = [
      {
        id: 'o-hidden',
        buyer_id: BUYER.id,
        farm_id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', // a farm buyers cannot see
        pickup_date: '2026-12-31',
        status: 'pending',
        total_cents: 1900,
        created_at: '2026-12-29T09:00:00Z',
        request_id: null,
        order_items: [
          {
            id: 'i1',
            product_id: null,
            name: 'Livadski med',
            unit: 'tegla',
            price_cents: 950,
            qty: 2,
          },
        ],
      },
    ];
    const b = await newSession(browser, BUYER, be2);
    await b.page.goto(`http://localhost:${PORT}/seller/farm`, { waitUntil: 'networkidle' });
    await b.page.waitForURL(/\/account$/, { timeout: 15000 });
    check(true, 'a buyer who opens /seller/farm is sent back to the account tab');
    check(
      (await b.page.getByText('Moja farma').filter({ visible: true }).count()) === 0,
      'the buyer sees nothing of the seller screen',
    );
    await b.page.goto(`http://localhost:${PORT}/seller/products`, { waitUntil: 'networkidle' });
    await b.page.waitForURL(/\/account$/, { timeout: 15000 });
    check(true, 'a buyer who opens /seller/products is sent back too');
    await b.page.goto(`http://localhost:${PORT}/seller/product`, { waitUntil: 'networkidle' });
    await b.page.waitForURL(/\/account$/, { timeout: 15000 });
    check(true, 'a buyer who opens /seller/product is sent back too');
    await b.page.waitForTimeout(300);
    await shot(b.page, 'step7-buyer-blocked-390.png');

    await b.page.goto(`http://localhost:${PORT}/orders`, { waitUntil: 'networkidle' });
    await b.page.getByLabel('Narudžba Farma trenutno nije dostupna').waitFor({ timeout: 15000 });
    check(true, 'an order of a farm that is not available is still shown to the buyer');
    check(
      (await b.page.getByText('Farma trenutno nije dostupna').filter({ visible: true }).count()) >=
        1,
      'with the text "Farma trenutno nije dostupna"',
    );
    await b.page.waitForTimeout(300);
    await shot(b.page, 'step7-orders-unavailable-390.png');
    check(b.errors.length === 0, 'no console errors (buyer): ' + JSON.stringify(b.errors));

    // ================= step 9: message, confirm with a reply, quiet refresh =================
    // One shared database, two signed-in people (each in its own browser context).
    const ob = makeBackend(SELLER);
    ob.state.farms = [{ ...ob.demoFarm }]; // the seller owns the demo farm the buyer orders from
    const bs = await newSession(browser, BUYER, ob.as(BUYER));
    const ss = await newSession(browser, SELLER, ob.as(SELLER));
    const bp = bs.page;
    const sp = ss.page;

    // --- the seller's account tab: one button, the old text is gone
    await sp.goto(`http://localhost:${PORT}/account`, { waitUntil: 'networkidle' });
    await visible(sp, 'Marko Farmer').first().waitFor({ timeout: 20000 });
    check(await btn(sp, 'Narudžbe farme').isVisible(), 'seller account has "Narudžbe farme"');
    check(
      (await visible(sp, 'Moje narudžbe').count()) === 0 &&
        (await visible(sp, /narednim koracima/).count()) === 0,
      'and no "Moje narudžbe" / "dolaze u narednim koracima" any more',
    );

    // --- the buyer: "+" on a card, a message to the farm, order
    await bp.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
    await visible(bp, 'Livadski med').first().waitFor({ timeout: 20000 });
    const nested = await bp.evaluate(() =>
      [...document.querySelectorAll('button, [role="button"]')].some((el) =>
        el.querySelector('button, [role="button"]'),
      ),
    );
    check(!nested, 'no button sits inside another button on the home screen (the "+" fix)');
    await lab(bp, 'Dodaj u korpu: Livadski med').click();
    await lab(bp, 'Dodaj u korpu: Livadski med').click();
    await visible(bp, 'Korpa').last().click();
    await field(bp, 'Poruka farmi: Pčelinjak Brdo').waitFor({ timeout: 10000 });
    check(
      (await visible(bp, 'Farma vidi tvoje ime, email i poruku.').count()) === 1,
      'the cart says what the farm sees, above the order button',
    );
    await field(bp, 'Poruka farmi: Pčelinjak Brdo').fill('Dolazimo između 10 i 13');
    await btn(bp, /^Pčelinjak Brdo: /).click();
    await bp.waitForTimeout(300);
    await shot(bp, 'step9-cart-note-390.png');
    await btn(bp, 'Naruči').click();
    await visible(bp, 'Moje narudžbe').first().waitFor({ timeout: 15000 });
    check(ob.state.rpc.length === 1, 'one place_orders call');
    const call = ob.state.rpc[0];
    check(
      Object.values(call.p_notes || {}).join('|') === 'Dolazimo između 10 i 13',
      'the message went along as p_notes, one per farm',
    );
    check(
      !JSON.stringify(call).includes('mila') && !('p_email' in call) && !('p_buyer_email' in call),
      'the app sends no name or email: the server takes them itself',
    );
    check(
      (await lab(bp, 'Tvoja poruka: Dolazimo između 10 i 13').count()) === 1 &&
        (await visible(bp, 'Čeka potvrdu farme').count()) === 1,
      'the buyer sees the own message and "Čeka potvrdu farme"',
    );

    // --- the seller: sees name, email, items, pickup day, message; a /orders visit is redirected
    await sp.goto(`http://localhost:${PORT}/orders`, { waitUntil: 'networkidle' });
    await sp.waitForURL(/\/seller\/orders$/, { timeout: 15000 });
    check(true, 'a seller who opens /orders ends up on /seller/orders');
    await lab(sp, 'Narudžba Mila Kupac').waitFor({ timeout: 15000 });
    check((await visible(sp, 'buyer@primjer.me').count()) === 1, 'the seller sees the buyer email');
    check(
      (await visible(sp, /2 × Livadski med/).count()) === 1 &&
        (await visible(sp, 'Dolazimo između 10 i 13').count()) === 1 &&
        (await visible(sp, 'Nova narudžba').count()) === 1,
      'name, items, the buyer message and "Nova narudžba" are shown',
    );
    check(
      (await sp.getByRole('link', { name: 'Email kupca: buyer@primjer.me' }).count()) === 1,
      'the email is a link (opens the mail app)',
    );
    await sp.waitForTimeout(300);
    await shot(sp, 'step9-seller-orders-390.png');

    // refusing asks first
    await btn(sp, 'Odbij').click();
    await visible(sp, 'Da, odbij').first().waitFor();
    check(ob.state.patched.orders.length === 0, '"Odbij" alone sends nothing');
    await btn(sp, 'Odustani').click();

    // confirm with a reply; a second order arrives meanwhile (for the refresh checks below)
    await field(sp, 'Poruka kupcu: Mila Kupac').fill('Čekamo vas u petak');
    await btn(sp, 'Potvrdi').click();
    await visible(sp, 'Potvrđeno').first().waitFor({ timeout: 10000 });
    const firstId = ob.state.orders[0].id;
    check(
      ob.state.patched.orders.length === 1 &&
        ob.state.patched.orders[0].patch.status === 'confirmed' &&
        ob.state.patched.orders[0].patch.seller_note === 'Čekamo vas u petak' &&
        decodeURIComponent(ob.state.patched.orders[0].query).includes('status=eq.pending') &&
        decodeURIComponent(ob.state.patched.orders[0].query).includes(`id=eq.${firstId}`),
      'one update: status + reply, only "where the status is still pending"',
    );
    ob.state.orders.push({
      id: crypto.randomUUID(),
      farm_id: ob.demoFarm.id,
      buyer_id: '00000000-0000-4000-8000-0000000000c3', // another buyer
      buyer_name: 'Nikola Novi',
      buyer_email: 'nikola@primjer.me',
      pickup_date: ob.state.orders[0].pickup_date,
      status: 'pending',
      total_cents: 950,
      created_at: new Date(Date.now() + 1000).toISOString(),
      request_id: null,
      buyer_note: null,
      seller_note: null,
      order_items: [
        {
          id: 'x1',
          product_id: ob.demoProduct.id,
          name: 'Livadski med',
          unit: 'tegla 450 g',
          price_cents: 950,
          qty: 1,
        },
      ],
    });

    // --- the buyer's screen was open the whole time: the new status and the reply arrive by themselves
    await visible(bp, 'Potvrđeno').first().waitFor({ timeout: 45000 });
    check(true, 'the buyer sees "Potvrđeno" without touching the screen (30 s refresh)');
    check(
      (await lab(bp, 'Odgovor farme: Čekamo vas u petak').count()) === 1,
      'and "Odgovor farme: Čekamo vas u petak"',
    );
    check(
      (await visible(bp, 'Učitavam narudžbe…').count()) === 0,
      'no loading text appeared on the buyer screen',
    );
    await bp.waitForTimeout(300);
    await shot(bp, 'step9-buyer-orders-reply-390.png');

    // --- the seller's screen finds the new order by itself too
    await lab(sp, 'Narudžba Nikola Novi').waitFor({ timeout: 45000 });
    check(true, 'a new order appeared on the seller screen without a reload (30 s refresh)');
    check(
      (await lab(sp, 'Narudžba Mila Kupac').count()) === 1,
      'and the old order never left the screen',
    );

    // --- ready, picked up: the buyer follows
    await btn(sp, 'Spremno').click();
    await page2wait(sp, () => ob.state.orders[0].status === 'ready');
    await btn(sp, 'Preuzeto').click();
    await page2wait(sp, () => ob.state.orders[0].status === 'picked_up');
    check(ob.state.orders[0].status === 'picked_up', 'ready, then picked up (two updates)');
    check(
      (await sp.getByRole('button', { name: 'Preuzeto' }).filter({ visible: true }).count()) === 0,
      'a finished order has no buttons left',
    );

    // --- the buyer cancelled while the seller still looks at "Nova narudžba"
    ob.state.orders[1].status = 'cancelled';
    const updatesBefore = ob.state.patched.orders.length;
    const secondCard = sp.getByLabel('Narudžba Nikola Novi').filter({ visible: true }).first();
    await secondCard.getByRole('button', { name: 'Potvrdi' }).click();
    await visible(sp, /Narudžba se u međuvremenu promijenila/)
      .first()
      .waitFor({ timeout: 10000 });
    check(
      ob.state.patched.orders.length === updatesBefore + 1 &&
        ob.state.orders[1].status === 'cancelled',
      'a change on a cancelled order writes nothing: the seller is told and the list is reloaded',
    );
    check(
      (await visible(sp, 'Otkazano').count()) >= 1,
      'the card shows "Otkazano" after the reload',
    );
    await sp.waitForTimeout(300);
    await shot(sp, 'step9-seller-stale-390.png');

    // ================= step 9: the buyer cancels (Moje narudžbe), the seller sees "Otkazano" =================
    await bp.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
    await visible(bp, 'Livadski med').first().waitFor({ timeout: 20000 });
    await lab(bp, 'Dodaj u korpu: Livadski med').click(); // one jar: "1 × Livadski med"
    await visible(bp, 'Korpa').last().click();
    await btn(bp, /^Pčelinjak Brdo: /).click();
    await btn(bp, 'Naruči').click();
    await visible(bp, 'Moje narudžbe').first().waitFor({ timeout: 15000 });
    await visible(bp, 'Otkaži narudžbu').first().waitFor({ timeout: 15000 });
    const mineId = ob.state.orders[ob.state.orders.length - 1].id;
    check(
      ob.state.rpc.length === 2 && ob.state.orders[ob.state.orders.length - 1].status === 'pending',
      'the buyer made a second order (pending)',
    );
    check(
      (await visible(bp, 'Otkaži narudžbu').count()) === 1,
      'only the pending order has "Otkaži narudžbu" (the picked-up one has none)',
    );
    const writes = ob.state.patched.orders.length;
    await btn(bp, 'Otkaži narudžbu').click();
    await visible(bp, 'Da, otkaži').first().waitFor();
    await btn(bp, 'Odustani').click();
    check(
      ob.state.patched.orders.length === writes &&
        (await visible(bp, 'Otkaži narudžbu').count()) === 1,
      '"Odustani" sends nothing and brings the button back',
    );
    await btn(bp, 'Otkaži narudžbu').click();
    await visible(bp, 'Da, otkaži').first().waitFor();
    await bp.waitForTimeout(300);
    await shot(bp, 'step9c-buyer-cancel-confirm-390.png');
    await btn(bp, 'Da, otkaži').click();
    await visible(bp, 'Otkazano').first().waitFor({ timeout: 10000 });
    const cancelWrites = ob.state.patched.orders.slice(writes);
    check(
      cancelWrites.length === 1 &&
        JSON.stringify(cancelWrites[0].patch) === JSON.stringify({ status: 'cancelled' }) &&
        decodeURIComponent(cancelWrites[0].query).includes('status=eq.pending') &&
        decodeURIComponent(cancelWrites[0].query).includes(`id=eq.${mineId}`),
      'one update: only status = cancelled, only "where the status is still pending", no seller_note',
    );
    check(
      ob.state.orders.find((o) => o.id === mineId).status === 'cancelled' &&
        (await visible(bp, 'Otkaži narudžbu').count()) === 0 &&
        (await visible(bp, 'Čeka potvrdu farme').count()) === 0,
      'the buyer sees "Otkazano" and no button any more',
    );
    await bp.waitForTimeout(300);
    await shot(bp, 'step9c-buyer-cancelled-390.png');

    // the seller's screen was open: the cancelled order shows "Otkazano" by itself (30 s refresh)
    const card = sp
      .getByLabel('Narudžba Mila Kupac')
      .filter({ visible: true })
      .filter({ hasText: '1 × Livadski med' });
    await card.first().waitFor({ timeout: 45000 });
    check(
      (await card.getByText('Otkazano').filter({ visible: true }).count()) === 1 &&
        (await card.getByRole('button').filter({ visible: true }).count()) === 0,
      'the seller sees that order as "Otkazano", with no buttons',
    );
    await sp.waitForTimeout(300);
    await shot(sp, 'step9c-seller-sees-cancelled-390.png');

    check(
      bs.errors.length === 0,
      'no console errors (buyer, step 9): ' + JSON.stringify(bs.errors),
    );
    check(
      ss.errors.length === 0,
      'no console errors (seller, step 9): ' + JSON.stringify(ss.errors),
    );
    // ================= step 9e: three separate orders from three farms =================
    const te = makeBackend(BUYER);
    const names = ['Zelena dolina', 'Stari voćnjak'];
    const goods = ['Paradajz', 'Jabuke'];
    names.forEach((name, i) => {
      const farmId = `a0000000-0000-4000-8000-00000000000${i + 2}`;
      te.moreFarms.push({ ...te.demoFarm, id: farmId, name });
      te.moreProducts.push({
        ...te.demoProduct,
        id: `b0000000-0000-4000-8000-00000000000${i + 2}`,
        farm_id: farmId,
        name: goods[i],
        category: 'veggies',
      });
    });
    const ts = await newSession(browser, BUYER, te);
    const tp = ts.page;
    await tp.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
    const farmNames = ['Pčelinjak Brdo', ...names];
    for (const [i, product] of ['Livadski med', ...goods].entries()) {
      await visible(tp, product).first().waitFor({ timeout: 20000 });
      await lab(tp, `Dodaj u korpu: ${product}`).click();
      await visible(tp, 'Korpa').last().click();
      await btn(tp, new RegExp(`^${farmNames[i]}: `)).click();
      await btn(tp, 'Naruči').click();
      await lab(tp, `Narudžba ${farmNames[i]}`).waitFor({ timeout: 15000 });
      await btn(tp, 'Nastavi kupovinu').click();
    }
    check(te.state.rpc.length === 3, 'three separate place_orders calls');
    const allThree = async () =>
      (await visible(tp, 'Na čekanju (3)').count()) === 1 &&
      (await Promise.all(farmNames.map((n) => lab(tp, `Narudžba ${n}`).isVisible()))).every(
        Boolean,
      );
    await btn(tp, 'Čeka potvrdu farme: 3').click();
    await visible(tp, 'Na čekanju (3)').first().waitFor({ timeout: 15000 });
    check(await allThree(), 'all three orders from three farms are on Moje narudžbe');
    await tp.reload({ waitUntil: 'networkidle' });
    await visible(tp, 'Na čekanju (3)').first().waitFor({ timeout: 20000 });
    check(await allThree(), 'and all three are still there after a reload');
    await tp.waitForTimeout(300);
    await shot(tp, 'step9e-three-orders-390.png');
    // step 9d: the database refuses an order at a limit; the screen says why and keeps the cart
    te.state.refuseOrder = 'limit: pending orders (at most 10)';
    await btn(tp, 'Nastavi kupovinu').click();
    await lab(tp, 'Dodaj u korpu: Livadski med').click();
    await visible(tp, 'Korpa').last().click();
    await field(tp, 'Poruka farmi: Pčelinjak Brdo').fill('Stižemo u 10');
    await btn(tp, /^Pčelinjak Brdo: /).click();
    await btn(tp, 'Naruči').click();
    await visible(tp, /najviše 10 narudžbi koje čekaju potvrdu farme/)
      .first()
      .waitFor({ timeout: 10000 });
    check(
      (await lab(tp, 'Količina: 1').isVisible()) &&
        (await field(tp, 'Poruka farmi: Pčelinjak Brdo').inputValue()) === 'Stižemo u 10' &&
        te.state.orders.length === 3,
      'at the order limit: a clear message, the cart and the note stay, no order is made',
    );
    await visible(tp, /najviše 10 narudžbi/)
      .first()
      .scrollIntoViewIfNeeded();
    await tp.waitForTimeout(300);
    await shot(tp, 'step9d-cart-limit-390.png');
    // the refused request itself shows up as a failed resource, which newSession already ignores
    check(ts.errors.length === 0, 'no console errors (three orders): ' + JSON.stringify(ts.errors));
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
