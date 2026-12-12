// Live check against the real Supabase project: npm run e2e:live
// Needs EXPO_PUBLIC_SUPABASE_* in .env at export time. Screenshots go to docs/evidence/.
// CHROME_PATH overrides the browser (default: system google-chrome).
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const dist = path.resolve(__dirname, '..', 'dist');
const out = path.resolve(__dirname, '..', 'docs', 'evidence');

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

async function main() {
  const server = serve(8098);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const rest = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('response', (r) => {
    if (r.url().includes('.supabase.co/rest/v1/'))
      rest.push(`${r.status()} ${new URL(r.url()).pathname}`);
  });
  const check = (ok, msg) => {
    if (!ok) throw new Error('FAIL: ' + msg);
    console.log('ok -', msg);
  };
  try {
    await page.goto('http://localhost:8098/', { waitUntil: 'networkidle' });
    await page.getByText('Livadski med').first().waitFor({ timeout: 20000 });
    check(
      rest.some((r) => r === '200 /rest/v1/farms') &&
        rest.some((r) => r === '200 /rest/v1/products'),
      'farms and products were fetched from Supabase REST: ' + rest.join(', '),
    );
    check(
      (await page.getByText('Kajmak').count()) === 0,
      'out-of-stock product from the database is hidden',
    );
    await page.screenshot({ path: path.join(out, 'step3-live-home-390.png') });

    await page.getByText('Farme', { exact: true }).last().click();
    await page.getByText(/najbliže prvo/).waitFor({ timeout: 10000 });
    check(await page.getByText(/^6 farmi/).isVisible(), 'farms tab lists the 6 seeded farms');
    const labels = await page
      .getByRole('button', { name: /km$|m$/ })
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    check(
      labels[0].startsWith('Pekara Kod Mila') && labels.at(-1).startsWith('Stari voćnjak'),
      'farms from the database are sorted nearest first',
    );
    await page.screenshot({ path: path.join(out, 'step3-live-farms-390.png') });

    await page.getByRole('button', { name: /^Mljekara Planina, / }).click();
    await page.getByText('Preuzimanje na farmi').waitFor({ timeout: 10000 });
    check(/\/farm\/[0-9a-f-]{36}$/.test(page.url()), 'farm page opens by database UUID');
    check(
      await page.getByText('Rasprodato').isVisible(),
      'sold-out product marked on the farm page',
    );
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, 'step3-live-farm-390.png') });

    // Step 4: cart survives a reload, ordering needs login, registration sends the right request.
    let otp = null;
    await page.route('**/auth/v1/otp*', async (route) => {
      const cors = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*',
      };
      if (route.request().method() === 'OPTIONS')
        return route.fulfill({ status: 204, headers: cors });
      otp = { url: route.request().url(), body: route.request().postDataJSON() };
      return route.fulfill({
        status: 200,
        headers: cors,
        contentType: 'application/json',
        body: '{}',
      });
    });
    await page.goto('http://localhost:8098/', { waitUntil: 'networkidle' });
    await page.getByText('Livadski med').first().waitFor({ timeout: 20000 });
    await page.getByLabel('Dodaj u korpu: Livadski med').filter({ visible: true }).first().click();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByText('Korpa', { exact: true }).last().click();
    await page
      .getByText('Pčelinjak Brdo', { exact: true })
      .filter({ visible: true })
      .waitFor({ timeout: 10000 });
    check(true, 'cart survives a page reload');
    await page.getByRole('button', { name: 'Prijavi se da naručiš' }).click();
    await page
      .getByText('Prijava', { exact: true })
      .filter({ visible: true })
      .first()
      .waitFor({ timeout: 10000 });
    check(page.url().includes('/login'), 'signed-out buyer is sent to login when ordering');
    await page.getByLabel('Registracija').click();
    await page.getByLabel('Ime', { exact: true }).fill('Test Kupac');
    await page.getByLabel('Uloga: Kupac').click();
    await page.getByLabel('Email', { exact: true }).fill('Test@Primjer.me');
    await page.screenshot({ path: path.join(out, 'step4-register-390.png') });
    await page.getByRole('button', { name: 'Pošalji link' }).click();
    await page.getByText('Provjeri email').waitFor({ timeout: 10000 });
    check(otp !== null, 'registration calls the Supabase OTP endpoint');
    check(
      otp.body.email === 'test@primjer.me' &&
        otp.body.create_user === true &&
        otp.body.data.role === 'buyer' &&
        otp.body.data.display_name === 'Test Kupac',
      'request carries email, create_user, chosen role and name: ' + JSON.stringify(otp.body.data),
    );
    check(
      decodeURIComponent(otp.url).includes(
        'redirect_to=http://localhost:8098/auth/callback?next=%2Fcart',
      ),
      'magic link redirects to /auth/callback and back to the cart',
    );
    await page.screenshot({ path: path.join(out, 'step4-check-email-390.png') });

    check(errors.length === 0, 'no console errors: ' + JSON.stringify(errors));
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
