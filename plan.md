# Plan: FreshTaste (ranije Pijaca app) — MVP

Status: ODOBREN. Odluke 1–4 su potvrđene 2026-12-27. Stanje po koracima je u progress.md i checks.md.

## Cilj (Task)

Mobilna aplikacija za iOS i Android (Expo / React Native) koja povezuje lokalne farme/prodavce i kupce.
MVP: prodavci, proizvodi sa fotografijama, korpa, preuzimanje na farmi (local pickup), jednostavna lista obližnjih farmi.
Kasnije (NIJE u MVP): mapa, nagrade/stamp kartica, dostava, online plaćanje.

## Ulazi (Inputs)

- Izlaz: privatni GitHub repo `FreshTaste`
- Izvor dizajna: mockup canvas https://claude.ai/artifact/PTtSQhbsHfacj5j87bxpgc (stranica "New design")
- Stack (izabrano 10.12.): Expo (React Native) + Expo Router + TypeScript, Supabase (Postgres, prijava, skladište slika), Jest + React Native Testing Library, e2e i screenshotovi preko Expo web builda + Playwright; na telefonu testiraš kroz Expo Go
- Dozvoljene promjene (Scope): samo taj repo. Bez produkcijskog deploya, bez troškova bez pitanja.
- Limit: najviše 3 pokušaja po koraku, pa javljam blokadu.
- Valuta EUR, udaljenost km. Kategorije: Povrće, Voće, Mliječni, Jaja, Med, Pekara.

## Koraci (svaki ima jedan izlaz i jednu provjeru — vidi checks.md)

| #   | Korak                                                                                                                                                                                                                                                                                                                                                                                                              | Izlaz                                                                          | Paralelno sa |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | ------------ |
| 1   | Postavka repoa: Expo + Expo Router, TS strict, lint, format, testovi, CI, git hookovi                                                                                                                                                                                                                                                                                                                              | repo + CLAUDE.md                                                               | —            |
| 2   | Dizajn sistem iz mockupa: boje, fontovi, dugmad, kartice, ikone kategorija                                                                                                                                                                                                                                                                                                                                         | `src/ui/*` + styleguide ekran                                                  | 3            |
| 3   | Baza: tabele farmers, products, orders, order_items + RLS pravila + seed podaci                                                                                                                                                                                                                                                                                                                                    | `supabase/migrations/*`                                                        | 2            |
| 4   | Prijava (email link) i uloge kupac / prodavac                                                                                                                                                                                                                                                                                                                                                                      | ekrani Prijava, Nalog                                                          | —            |
| 5   | Početna: kategorije, proizvodi po kategoriji, kartice sa nazivom farme i udaljenošću, donja navigacija                                                                                                                                                                                                                                                                                                             | tab Početna                                                                    | 6            |
| 6   | Lista obližnjih farmi (sortirana po km od lokacije kupca) + stranica farme                                                                                                                                                                                                                                                                                                                                         | tab Farme, ekran farme                                                         | 5            |
| 7   | Prodavac: ekrani Moji proizvodi i Dodaj proizvod: lista, izmjena, brisanje, prekidač Ima / Nema, fotografija (kamera ili galerija, smanjena prije slanja, bez GPS podataka), naziv, kategorija, cijena u EUR, jedinica. Slike u bucketu `farm-images` (javan za gledanje, 2 MB, JPG/PNG/WebP)                                                                                                                      | ekrani Moji proizvodi, Dodaj proizvod                                          | —            |
| 7a  | Prodavac: ekran Moja farma (naziv, mjesto, lokacija, adresa, dani i sati preuzimanja, logo, naslovna slika). Mora biti prije koraka 7, jer proizvod pripada farmi. Nova farma čeka Stefanovo odobrenje (u Supabase panelu): dok nije odobrena, vidi je samo vlasnik i niko ne može da naruči od nje                                                                                                                | ekran Moja farma                                                               | —            |
| 8   | Korpa i narudžba sa preuzimanjem (izbor termina), bez online plaćanja                                                                                                                                                                                                                                                                                                                                              | tab Korpa, ekran Narudžbe                                                      | —            |
| 9   | Prodavac vidi narudžbe svoje farme (ime i email kupca, stavke, ukupno, dan preuzimanja, poruka kupca), potvrđuje ili odbija, pa označava „Spremno“ i „Preuzeto“; uz to može da napiše jedan odgovor kupcu. Kupac uz narudžbu piše jednu poruku farmi i vidi status i odgovor, i može da otkaže narudžbu dok je „Čeka potvrdu farme“ (dugme „Otkaži narudžbu“, uz potvrdu). Statusi se tiho osvježavaju svakih 30 s | ekran Narudžbe farme (/seller/orders), poruka u korpi, odgovor u Moje narudžbe | —            |
| 9e  | Kupac: Moje narudžbe po grupama „Na čekanju“, „U toku“, „Završene“; traka „Čeka potvrdu farme: N“ na Početnoj i Nalogu                                                                                                                                                                                                                                                                                             | ekrani Moje narudžbe, Početna, Nalog                                           | —            |
| 9d  | Zaštita baze: granice za narudžbe, dužine teksta, linkove slika, broj proizvoda i slika, sa porukama u aplikaciji                                                                                                                                                                                                                                                                                                  | nova migracija `supabase/migrations/20270101120000_limits.sql`                 | —            |
| 9b  | Telefon: farma i kupac vide telefon jedno drugog samo kad postoji narudžba (kolona i pravilo). Odloženo 2026-12-30: za početak imaju email i poruke                                                                                                                                                                                                                                                                | —                                                                              | —            |
| 10  | Obavještenje prodavcu o novoj narudžbi: push notifikacija + brojač novih narudžbi na ekranu prodavca (ZAPISANO, nije počelo)                                                                                                                                                                                                                                                                                       | push token u bazi, Edge Function / webhook, brojač na ekranu                   | —            |
| 10a | Brisanje naloga (traže ga Apple i Google). Kupac: briše se profil, ime, email i poruka kupca (`buyer_name`, `buyer_email`, `buyer_note`) uklanjaju se iz starih narudžbi. Prodavac: njegova farma i proizvodi se sakrivaju (ne prikazuju se kupcima), ime, email i poruka kupca (`buyer_name`, `buyer_email`, `buyer_note`) uklanjaju se iz starih narudžbi. Radi na serveru (Edge Function), ne iz aplikacije     | ekran Brisanje naloga + server funkcija                                        | —            |
| 11  | Završna provjera: e2e tok kupca i prodavca, screenshotovi vs mockup, izvještaj                                                                                                                                                                                                                                                                                                                                     | report.md                                                                      | —            |

## Odluke (potvrđene 2026-12-27)

1. Objava u App Store/Google Play nije dio MVP-a; prvo testiranje preko Expo Go / internih buildova.
2. Plaćanje u MVP-u: gotovinom/karticom pri preuzimanju (nema online plaćanja).
3. Jedna korpa može imati proizvode od više farmi → dijeli se u posebne narudžbe po farmi.
4. Lokacija kupca: dozvola telefona za lokaciju ili ručni unos grada. (Danas je napravljena samo dozvola telefona sa Podgoricom kao rezervom; ručni unos grada još nije.)

## Dopune (2026-12-29, korak 7a i 7)

1. Telefon farme nije u 7a. Prebačen je u korak 9: telefon farme i kupca vide samo jedno drugom, i to kad postoji narudžba.
2. Zaliha je prekidač Ima / Nema (`products.in_stock`), ne broj.
3. Lokacija farme: dugme "Uzmi moju lokaciju" i izbor mjesta sa liste, oba su uvijek dostupna. Prodavac možda nije na farmi dok popunjava podatke, pa to piše uz dugme.
4. Slika: najviše 2 MB na serveru (bucket), prije slanja se smanjuje na 1280 px i šalje kao JPEG bez GPS/EXIF podataka.
5. Nova farma čeka odobrenje (`farms.approved`, podrazumijevano false). Odobrava Stefan u Supabase panelu; prodavac ne može sam, to provjerava baza (RLS i ovlašćenja po kolonama).
6. `place_orders` odbija prodavce i proizvode farmi koje nisu odobrene; isti ključ narudžbe (`request_id`) za istu korpu i iste termine vraća prve narudžbe umjesto novih.
7. Migracija `20261229120000_seller_approval_images.sql` briše staru `place_orders(jsonb, jsonb)`, pa aplikacija sa `main` ne može da naručuje dok se grana `step-7-seller-products` ne spoji. Primijenjena je na pravu bazu 2026-12-30, uz Stefanovo odobrenje.

8. Korak 9 (2026-12-30): poruke su jedna poruka kupca uz narudžbu (`orders.buyer_note`) i jedan odgovor farme (`orders.seller_note`), najviše 300 znakova svaka. To nije pravi čet; čet se može dodati kasnije. Email kupca (`orders.buyer_email`) upisuje server iz `auth.users`, nikad aplikacija. Telefon je odložen u korak 9b. Poruka nije dio ključa narudžbe: ponovljeno slanje sa izmijenjenom porukom ne pravi drugu narudžbu i vraća prvu.
9. Migracija koraka 9 (`20261230120000_seller_orders.sql`) briše `place_orders` sa tri parametra i pravi onu sa četiri (`p_notes jsonb default '{}'`). Aplikacija sa grane step-9-seller-orders ne može da učita narudžbe bez te migracije, pa se migracija primjenjuje prije spajanja grane. Aplikacija sa `main` i dalje naručuje poslije migracije (poziva bez `p_notes` rade).
10. Otkazivanje kupca (2026-12-31, korak 9): dugme „Otkaži narudžbu“ u Moje narudžbe samo dok je status `pending`, uz potvrdu („Da, otkaži“ / „Odustani“). Piše se samo `status = cancelled` i samo `where id = X and status = pending`; ako je farma u međuvremenu odgovorila, ništa se ne mijenja, lista se učita ponovo i kupac to čita. Bez nove migracije: baza to već dozvoljava (`orders_update_buyer`, grant na `status`, trigger). Migracija koraka 9 je primijenjena na pravu bazu 2026-12-31.

11. Korak 9d (2026-12-31): granice iz reda 9d u checks.md. Migracija se samo piše i testira lokalno; na pravu bazu ide tek uz Stefanovo odobrenje, poslije upita iz njenog zaglavlja. Aplikacija sa `main` radi i poslije nje (isti parametri `place_orders`; predugačko ime skraćuje baza).

12. Korak 9d, posljedice koje treba znati: (a) baza prima samo linkove slika sa adrese projekta `wuxqhsvzymstgjuloofy` (funkcija `public.farm_images_base()`); drugi projekat ili lokalni Supabase mora zamijeniti tu funkciju. (b) Nova slika se prvo šalje, pa se stara briše, zato se na tačno 150 slika ne može ni zamijeniti slika postojećeg proizvoda; izmjena teksta i brisanje rade. (c) Slike koje su ostale bez proizvoda (izgubljen odgovor) broje se u 150, a prodavac ih ne može obrisati iz aplikacije. (d) Granica od 10 i 30 narudžbi ne važi u probnom režimu (bez baze).

## Numeracija

Koraci 7a i 10a su dodati 2026-12-27 bez prenumerisanja, da brojevi 7–11 u kodu, testovima i dokumentima ostanu isti.

## Prije pilota (uslovi, ne korak razvoja)

- Ukloniti probne farme bez vlasnika (`farms.owner_id is null`, seed u `supabase/seed.sql`) i njihove proizvode iz stvarne baze. Pisanje u hostovanu bazu traži Stefanov OK.
- Podesiti vlastiti SMTP za prijavu (ugrađeno slanje šalje samo članovima tima, oko 2 poruke na sat).
- Ukloniti `exp://**` iz Redirect URLs prije objave u prodavnicama.
