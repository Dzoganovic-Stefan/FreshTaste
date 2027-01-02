// Smoke e2e on the Expo web build. Usage: npm run e2e  (builds dist/, serves it, drives Chrome at 390x844)
// Screenshots go to docs/evidence/. CHROME_PATH overrides the browser (default: system google-chrome).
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
        f = path.join(dist, 'index.html'); // single-page app fallback
      }
      const ext = path.extname(f);
      const type = {
        '.js': 'text/javascript',
        '.html': 'text/html',
        '.css': 'text/css',
        '.ttf': 'font/ttf',
        '.png': 'image/png',
      }[ext];
      res.writeHead(200, type ? { 'Content-Type': type } : {});
      fs.createReadStream(f).pipe(res);
    })
    .listen(port);
}

async function main() {
  const server = serve(8099);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const check = (ok, msg) => {
    if (!ok) throw new Error('FAIL: ' + msg);
    console.log('ok -', msg);
  };
  try {
    await page.goto('http://localhost:8099/', { waitUntil: 'networkidle' });
    await page.getByText('Livadski med').waitFor({ timeout: 15000 });
    check(
      (await page.getByText(/Pčelinjak Brdo · \d+,\d km/).count()) === 2,
      'home shows both honeys with farm and km',
    );
    check((await page.getByText('Kajmak').count()) === 0, 'out-of-stock product hidden');
    check(
      !(await page.evaluate(() =>
        [...document.querySelectorAll('button, [role="button"]')].some((el) =>
          el.querySelector('button, [role="button"]'),
        ),
      )),
      'no button sits inside another button on the home screen',
    );
    await page.screenshot({ path: path.join(out, 'step5-home-390.png') });

    await page.getByLabel('Mliječni').click();
    check(await page.getByText('Njeguški sir').isVisible(), 'dairy filter shows dairy');
    check((await page.getByText('Livadski med').count()) === 0, 'dairy filter hides honey');
    await page.getByLabel('Mliječni').click();

    await page.getByLabel('Pretraga').fill('jaja');
    check(await page.getByText('Domaća jaja').isVisible(), 'search finds eggs');
    await page.getByLabel('Pretraga').fill('');

    await page.getByText('Farme', { exact: true }).last().click();
    await page.getByText(/najbliže prvo/).waitFor({ timeout: 10000 });
    check(page.url().endsWith('/farms'), 'tab bar navigates to farms');
    const labels = await page
      .getByRole('button', { name: /km$|m$/ })
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    check(
      labels[0].startsWith('Pekara Kod Mila') && labels.at(-1).startsWith('Stari voćnjak'),
      'farms sorted nearest first',
    );
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, 'step6-farms-390.png') });

    await page.getByRole('button', { name: /^Mljekara Planina, / }).click();
    await page.getByText('Preuzimanje na farmi').waitFor({ timeout: 10000 });
    check(page.url().includes('/farm/f5'), 'farm page opens');
    check(await page.getByText('Rasprodato').isVisible(), 'sold-out product marked');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, 'step6-farm-page-390.png') });
    await page.getByLabel('Nazad').click();
    await page.getByText(/najbliže prvo/).waitFor({ timeout: 10000 });
    check(page.url().endsWith('/farms'), 'back returns to farms');

    await page.getByText('Početna', { exact: true }).last().click();
    await page
      .getByRole('button', { name: 'Sunčane koke', exact: true })
      .filter({ visible: true })
      .click();
    await page.getByText('Preuzimanje na farmi').waitFor({ timeout: 10000 });
    check(page.url().includes('/farm/f4'), 'home farm strip opens farm page');

    // Step 8: cart with pickup, two farms → two orders
    await page.getByLabel('Nazad').filter({ visible: true }).click();
    await page.getByText('Početna', { exact: true }).filter({ visible: true }).click();
    await page.getByLabel('Dodaj u korpu: Paradajz').filter({ visible: true }).click();
    await page.getByLabel('Dodaj u korpu: Livadski med').filter({ visible: true }).click();
    await page.getByLabel('Dodaj u korpu: Livadski med').filter({ visible: true }).click();
    await page.getByText('Korpa', { exact: true }).last().click();
    await page.getByText(/svaka dobija svoju narudžbu/).waitFor({ timeout: 10000 });
    check(await page.getByText(/^23,50\s€$/).isVisible(), 'cart total 2×9,50 + 4,50 = 23,50 €');
    const order = page.getByRole('button', { name: /Naruči|Izaberi termin/ });
    check(
      (await order.getAttribute('aria-disabled')) === 'true',
      'order disabled until pickup dates chosen',
    );
    await page
      .getByRole('button', { name: /^Pčelinjak Brdo: / })
      .first()
      .click();
    await page
      .getByRole('button', { name: /^Zelena dolina: / })
      .first()
      .click();
    check(
      (await page
        .getByText('Farma vidi tvoje ime, email i poruku.')
        .filter({ visible: true })
        .count()) === 1,
      'the cart says what the farm sees',
    );
    await page
      .getByLabel('Poruka farmi: Pčelinjak Brdo', { exact: true })
      .filter({ visible: true })
      .fill('Dolazimo između 10 i 13');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, 'step8-cart-390.png') });
    await page.getByRole('button', { name: 'Naruči' }).click();
    await page.getByText('Moje narudžbe', { exact: true }).waitFor({ timeout: 10000 });
    check(page.url().endsWith('/orders'), 'order goes to orders screen');
    check(
      (await page.getByText('Čeka potvrdu farme', { exact: true }).count()) === 2,
      'two orders created, one per farm',
    );
    check(await page.getByText(/Ukupno 19,00\s€/).isVisible(), 'honey order total 19,00 €');
    check(await page.getByText(/Ukupno 4,50\s€/).isVisible(), 'veg order total 4,50 €');
    check(
      (await page.getByLabel('Tvoja poruka: Dolazimo između 10 i 13').count()) === 1,
      'the message to the farm is shown on that order only (sample mode)',
    );
    check(
      (await page.getByText('Na čekanju (2)').filter({ visible: true }).count()) === 1,
      'the orders are grouped: "Na čekanju (2)"',
    );
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, 'step8-orders-390.png') });

    // Step 9c on sample data: the buyer cancels one of the two pending orders (in memory)
    const vegCard = page.getByLabel('Narudžba Zelena dolina').filter({ visible: true });
    check(
      (await page
        .getByRole('button', { name: 'Otkaži narudžbu' })
        .filter({ visible: true })
        .count()) === 2,
      'both pending orders have "Otkaži narudžbu"',
    );
    await vegCard.getByRole('button', { name: 'Otkaži narudžbu' }).click();
    await vegCard.getByRole('button', { name: 'Odustani' }).click();
    check(
      (await page
        .getByText('Čeka potvrdu farme', { exact: true })
        .filter({ visible: true })
        .count()) === 2,
      '"Odustani" cancels nothing',
    );
    await vegCard.getByRole('button', { name: 'Otkaži narudžbu' }).click();
    await vegCard.getByRole('button', { name: 'Da, otkaži' }).click();
    await vegCard.getByText('Otkazano').waitFor({ timeout: 10000 });
    check(
      (await page
        .getByText('Čeka potvrdu farme', { exact: true })
        .filter({ visible: true })
        .count()) === 1 && (await vegCard.getByRole('button').count()) === 0,
      'the cancelled order shows "Otkazano" without buttons; the other stays pending',
    );

    check(
      (await page.getByText('Na čekanju (1)').filter({ visible: true }).count()) === 1 &&
        (await page.getByText('Završene (1)').filter({ visible: true }).count()) === 1,
      'the cancelled order moved to "Završene"',
    );

    await page.getByLabel('Nazad').filter({ visible: true }).click();
    await page.getByText('Početna', { exact: true }).filter({ visible: true }).click();
    const banner = page
      .getByRole('button', { name: 'Čeka potvrdu farme: 1' })
      .filter({ visible: true });
    await banner.waitFor({ timeout: 10000 });
    await banner.scrollIntoViewIfNeeded(); // the home tab was left scrolled down
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, 'step9e-home-banner-390.png') });
    await banner.click();
    await page.getByText('Na čekanju (1)').filter({ visible: true }).waitFor({ timeout: 10000 });
    check(true, 'the banner on Početna opens Moje narudžbe');
    await page.getByLabel('Nazad').filter({ visible: true }).click();
    await page.getByText('Nalog', { exact: true }).filter({ visible: true }).click();
    await page.getByText(/Probni režim/).waitFor({ timeout: 10000 });
    check(true, 'account tab in sample mode explains there is no login');
    // The other tabs stay mounted underneath, so count only the banner that is on top at its place.
    const onTop = await page.getByRole('button', { name: 'Čeka potvrdu farme: 1' }).evaluateAll(
      (els) =>
        els.filter((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }).length,
    );
    check(onTop === 1, 'the account tab shows the banner too');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, 'step9e-account-banner-390.png') });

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
