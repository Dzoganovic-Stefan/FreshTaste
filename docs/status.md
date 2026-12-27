# FreshTaste: stanje projekta, 27.12.2026

Snimljeno iz grane `step-4-auth` (commit `33056bf`). Poslednji commit u projektu je od 12.12.2026, znači 15 dana bez promjena u kodu.
Ovo je snimak prije priprema za spajanje. Od tada: `format:check` je popravljen (`step-3-supabase`), `app.json` je commitovan, a `plan.md`, `progress.md` i `checks.md` su ažurirani (`step-4-auth`). Trenutno stanje je u `progress.md`.
Vizuelna mapa ekrana: `docs/status-map.html` (otvara se u pregledaču, bez interneta).

## Kratko

- U `main` su spojeni koraci 1, 2, 5, 6 i 8 (PR #1 do #5). Sve to radi na probnim podacima.
- Koraci 3 (baza) i 4 (prijava) su napisani i poslati na GitHub, ali **nisu spojeni u main**. Grana `step-4-auth` stoji iznad `step-3-supabase`, pa se spajaju tim redom.
- Koraci 7, 9, 10 i 11 nisu počeli. Ne postoji nijedan ekran za prodavca osim naloga.
- `npm run check` danas pada (vidi dolje). Nije greška u aplikaciji nego u formatiranju jednog fajla.
- 16 ekrana na mapi: **3 gotovo, 7 djelimično, 6 nije počelo.**

## npm run check: tačan rezultat

Pokrenuto 27.12.2026 u grani `step-4-auth`. **Izlaz: exit 1.**

| Dio            | Rezultat                                                                               |
| -------------- | -------------------------------------------------------------------------------------- |
| `lint`         | prošao                                                                                 |
| `format:check` | **pao**: `[warn] supabase/config.jsonc`, "Code style issues found in the above file"   |
| `typecheck`    | u `check` se nije izvršio (lanac staje na prvoj grešci). Pokrenut posebno: exit 0      |
| `test`         | u `check` se nije izvršio. Pokrenut posebno: 17 suitova, **103 testa prošla**, 0 palih |

Fajl `supabase/config.jsonc` došao je u commitu `ddf8105` (korak 3) neformatiran. Vjerovatan uzrok: u `package.json` lint-staged formatira samo `*.{json,md,yml}`, a `.jsonc` nije na spisku, pa ga pre-commit hook nikad nije dotakao. Nisam popravljao jer sam smio da napravim samo dva nova fajla.

## Gdje se dokumenti i kod ne slažu (vjerujem kodu)

1. **`checks.md`, koraci 3 i 4:** piše da je `npm run check` bio exit 0. Danas je exit 1 (format). Testovi i typecheck prolaze, pa je ostalo samo formatiranje.
2. **`progress.md`, odjeljak Plan:** piše "Blocked: step 3 (Supabase) waits for project URL + anon key". U kodu korak 3 postoji, primijenjen je na Stefanov projekat `fresh_taste` i u `checks.md` je `pass`. Taj red je zastario.
3. **`plan.md`:** na vrhu "Status: NACRT, čeka Stefanovo odobrenje. Ništa se ne gradi prije odobrenja", a gotovo je sedam koraka. Piše i da je repo `farm-market`, a repo je `FreshTaste`. Četiri "Odluke za koje mi treba tvoja potvrda" i dalje stoje nepotvrđene, iako ih kod već primjenjuje (plaćanje pri preuzimanju, podjela korpe po farmi, lokacija telefona sa Podgoricom kao rezervom).
4. **`checks.md`, korak 8:** `unresolved`, a korak je spojen u main (PR #5). Tačno je za pravu bazu (nije provjereno do kraja), ali na probnim podacima radi i spojen je.
5. **`checks.md`, korak 5:** kao dokaz navodi `e2e:live` i screenshotove `step3-live-*.png`. Ti fajlovi postoje samo u grani step-3/step-4, ne u `main`.
6. **`checks.md`, korak 1, drugi red** (pre-commit hook blokira loše commitove): `unresolved`. Hookovi postoje u `.git/hooks` (`pre-commit` i `pre-push`, datum fajlova 27.12.), ali da li stvarno blokiraju: **nije provjereno**. Primjer iznad (`config.jsonc`) pokazuje da hook ne pokriva sve fajlove.
7. **`app.json`** ima necommitovanu izmjenu koju nijedan dokument ne spominje (vidi "Čeka mene").
8. Stanje PR-ova i CI-a na GitHubu: **nije provjereno** (`gh` nije prijavljen u ovom računaru).

## Urađeno u ovoj sesiji

Ova sesija je samo pregled. Kod aplikacije i baza nisu mijenjani. Nova su dva fajla: ovaj (`docs/status.md`) i `docs/status-map.html`.

- Grana: `step-4-auth`. Spojeno u main: ne (fajlovi su novi i necommitovani).
- Dokaz: `git status` pokazuje samo `docs/status.md`, `docs/status-map.html` i ranije postojeću izmjenu `app.json`.
- Pokrenuo sam: `npm run check`, `npm run typecheck`, `npm test`, `expo export --platform web` (probni podaci), i svoju skriptu koja snima ekrane na 390 px. Konzola u pregledaču je bez grešaka.
- Nisam pokretao: `npm run e2e` (prepisuje postojeće screenshotove u `docs/evidence/`), `e2e:live` i `db:test` (pišu u stvarnu bazu, traže tvoje odobrenje, a `.env` ni ne postoji).
- Nisam dirao `progress.md` ni `checks.md` jer je dozvoljeno samo dva nova fajla. Zato oni i dalje imaju zastarjele redove navedene gore.
- Novi screenshotovi (Početna, Farme, Stranica farme, Korpa, Moje narudžbe) snimljeni su danas iz `step-4-auth` na probnim podacima i ugrađeni su samo u `status-map.html`. Stari u `docs/evidence/` su ostali netaknuti. Stari su bili stariji od posljednje izmjene tih ekrana, jer je korak 4 poslije njih mijenjao početnu, korpu, narudžbe i nalog.

## Urađeno ranije

| Korak | Šta                                             | Grana                  | U main?                     | Dokaz                                                                                                                                                            |
| ----- | ----------------------------------------------- | ---------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Postavka repoa, lint, testovi, CI, hookovi      | `step-1-setup`         | Da, PR #1 (`7276786`)       | `checks.md`: pass, Stefan otvorio u Expo Go 11.12. Pre-commit hook: nije provjereno. Screenshot `docs/evidence/step1-home-390.png`                               |
| 2     | Dizajn sistem + styleguide ekran                | `step-2-design-system` | Da, PR #2 (`b38ffd8`)       | `design-system.test.tsx` (prolazi danas), screenshotovi `step2-*.png`                                                                                            |
| 5     | Početna: kategorije, proizvodi, farme u blizini | `step-5-home`          | Da, PR #3 (`c2119a5`)       | `home-screen.test.tsx` (prolazi danas), `step5-*.png`. e2e 18/18 piše u `checks.md`, danas nisam ponovo pokretao                                                 |
| 6     | Lista farmi po km + stranica farme              | `step-6-farms`         | Da, PR #4 (`43976e9`)       | `geo.test.ts`, `catalog.test.ts`, `farms.test.tsx` (prolaze danas), `step6-*.png`                                                                                |
| 8     | Korpa, termin preuzimanja, narudžbe po farmi    | `step-8-cart`          | Da, PR #5 (`6a50098`)       | `cart-logic.test.ts`, `pickup.test.ts`, `cart.test.tsx` (prolaze danas), `step8-*.png`. Samo u memoriji, narudžbe nestaju pri restartu                           |
| 3     | Baza: tabele, RLS, `place_orders`, seed         | `step-3-supabase`      | **Ne** (grana je poslana)   | Primijenjeno na projekat `fresh_taste`. `npm run db:test`: 56 provjera prošlo (tako piše u `checks.md`, danas nisam pokretao). `db-parity.test.ts` prolazi       |
| 4     | Prijava linkom ili kodom od 6 cifara, uloge     | `step-4-auth`          | **Ne** (stoji iznad step-3) | 103 testa prolaze danas. `e2e:live` sa presretnutim OTP-om (iz `checks.md`). `step4-register-390.png`, `step4-check-email-390.png`. Pravi email: nije provjereno |

## Započeto, a nije završeno

| Šta                                                             | Grana                | U main? | Stanje i dokaz                                                                                                                                                            |
| --------------------------------------------------------------- | -------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Korak 3 (baza) čeka spajanje                                    | `step-3-supabase`    | Ne      | Kod i testovi gotovi. Nije spojeno. Spajanje: nije provjereno (ne znam da li PR postoji, `gh` nije prijavljen)                                                            |
| Korak 4 (prijava) čeka ručnu provjeru i spajanje                | `step-4-auth`        | Ne      | Automatika prolazi. `checks.md` red 4 = `unresolved`: pravi email i kod nikad nisu isprobani, a stranice samo za prodavca ne postoje. Vodič: `docs/step4-manual-check.md` |
| Korak 8 sa bazom: narudžba iz korpe u Supabase                  | `step-4-auth`        | Ne      | Kod poziva `place_orders` (testirano sa lažnim klijentom i u `rls.sql`). Prava narudžba od početka do kraja: nije provjereno. `checks.md` red 8 = `unresolved`            |
| `app.json`: EAS projectId, `owner`, Android dozvole za lokaciju | nema (necommitovano) | Ne      | Izmjena je bila u radnom folderu prije ove sesije. Ne znam ko je pravio ni zašto: nije provjereno                                                                         |
| `format:check` pada                                             | `step-3-supabase`    | Ne      | `supabase/config.jsonc` neformatiran, `npm run check` pada                                                                                                                |

## Šta treba uraditi, redom, sa procjenom vremena

Procjene su moje (radno vrijeme sa mnom, bez čekanja na tebe), nisu mjerene.

1. **Popravak `format:check`** (dodati `*.jsonc` u lint-staged, formatirati `config.jsonc`) i odluka o `app.json`. Oko 15 minuta.
2. **Spojiti korak 3, pa korak 4 u main** (nakon tvoje ručne provjere). Oko 30 minuta uz tebe, plus CI.
3. **Korak 7: Moja farma, Moji proizvodi, Dodaj proizvod sa slikom.** Dodati paket za biranje slike, bucket u Supabase storage sa pravilima, tri ekrana, e2e. Oko 1 do 1,5 radni dan. Pisanje u bazu traži tvoje odobrenje.
   - Korak "Moja farma" nije u `plan.md`. Bez njega prodavac ne može da doda proizvod, jer demo farme nemaju vlasnika.
4. **Korak 9: Narudžbe prodavca** (lista, Potvrdi/Odbij, kupac vidi novi status). Oko 0,5 do 1 radni dan. Baza je već spremna.
5. **Korak 10: obavještenje prodavcu** (push token, Edge Function, brojač). Oko 1 radni dan, plus tvoje podešavanje FCM/APNs naloga. Traži pravi telefon, ne radi u Expo Go na webu.
6. **Brisanje naloga.** Nije u planu. Oko 3 do 5 sati (Edge Function sa tajnim ključem, ekran, test). Apple i Google ovo traže prije objave.
7. **Korak 11: završna provjera**, e2e za kupca i prodavca, `report.md`. Oko 0,5 do 1 radni dan.
8. **Ažurirati `plan.md`, `progress.md`, `checks.md`** da odgovaraju stanju (zastarjeli redovi gore). Oko 20 minuta.

Zbir: oko 4 do 5 radnih dana do kraja MVP-a, bez čekanja na tvoje korake.

## Šta čeka mene (Stefan)

- **Odluka o `app.json`:** commitovati (EAS projectId `1f894de7-…`, owner `dzoganovics`, dozvole za lokaciju na Androidu) ili odbaciti. EAS projekat znači da je nešto već napravljeno na Expo nalogu. Bilo kakav plaćeni EAS build traži tvoje pitanje prije.
- **Ručna provjera prijave** po `docs/step4-manual-check.md` (oko 10 minuta). Prije toga u Supabase panelu: Site URL, Redirect URLs, i oba šablona emaila ("Magic Link" i "Confirm signup") moraju sadržati `{{ .Token }}` (README, dio "Prijava"). Dok to ne uradiš, korak 4 ostaje `unresolved`.
- **Spajanje PR-ova** `step-3-supabase`, pa `step-4-auth`. Ja ne spajam.
- **Potvrda četiri odluke iz `plan.md`** (objava u prodavnicama van MVP-a, plaćanje pri preuzimanju, korpa se dijeli po farmi, lokacija telefona ili grad). Kod ih već koristi.
- **Odluka: dodati "Moja farma" i "Brisanje naloga" u plan** (nema ih u `plan.md`).
- **Svaki upis u stvarnu Supabase bazu** (bucket za slike u koraku 7, nove migracije) traži tvoj OK, po `CLAUDE.md`.
- **Vlastiti SMTP** za prave korisnike. Ugrađeno slanje u Supabase-u šalje samo članovima tima, oko 2 poruke na sat.
- **Push (korak 10):** FCM/APNs podaci. Može imati trošak (Apple Developer nalog), pa prije toga pitam.
- **Fotografije:** prave fotografije farmi i proizvoda (po `CLAUDE.md` su proizvodi i logoi prave fotografije prodavaca). Do tada su "Fotografija" okviri.

## Ekrani (zbir sa mape)

Pravilo: **Gotovo** = u `checks.md` je `pass` i spojeno je u main. **Djelimično** = kod postoji, ali provjera nije završena ili grana nije spojena. **Nije počelo** = nema koda.

| Ekran                         | Status      | Korak          | Fajl                                             | Grana                         | U main?                            |
| ----------------------------- | ----------- | -------------- | ------------------------------------------------ | ----------------------------- | ---------------------------------- |
| Početna                       | Gotovo      | 5              | `src/app/(tabs)/index.tsx`                       | `step-5-home`                 | Da (PR #3)                         |
| Farme                         | Gotovo      | 6              | `src/app/(tabs)/farms.tsx`                       | `step-6-farms`                | Da (PR #4)                         |
| Stranica farme                | Gotovo      | 6              | `src/app/farm/[id].tsx`                          | `step-6-farms`                | Da (PR #4)                         |
| Korpa                         | Djelimično  | 8              | `src/app/(tabs)/cart.tsx`                        | `step-8-cart` + `step-4-auth` | probna verzija da, ona sa bazom ne |
| Prijava / Registracija        | Djelimično  | 4              | `src/app/login.tsx`                              | `step-4-auth`                 | Ne                                 |
| Provjeri email (kod)          | Djelimično  | 4              | `src/app/login.tsx`, `src/app/auth/callback.tsx` | `step-4-auth`                 | Ne                                 |
| Moje narudžbe                 | Djelimično  | 8 (i 4)        | `src/app/orders.tsx`                             | `step-8-cart` + `step-4-auth` | probna verzija da, ona iz baze ne  |
| Nalog (kupac)                 | Djelimično  | 4              | `src/app/(tabs)/account.tsx`                     | `step-4-auth`                 | Ne                                 |
| Registracija (uloga Prodavac) | Djelimično  | 4              | `src/app/login.tsx`                              | `step-4-auth`                 | Ne                                 |
| Nalog (prodavac)              | Djelimično  | 4              | `src/app/(tabs)/account.tsx`                     | `step-4-auth`                 | Ne                                 |
| Brisanje naloga               | Nije počelo | nije u plan.md | —                                                | —                             | Ne postoji                         |
| Moja farma                    | Nije počelo | nije u plan.md | —                                                | —                             | Ne postoji                         |
| Moji proizvodi                | Nije počelo | 7              | —                                                | —                             | Ne postoji                         |
| Dodaj proizvod sa slikom      | Nije počelo | 7              | —                                                | —                             | Ne postoji                         |
| Narudžbe prodavca             | Nije počelo | 9              | —                                                | —                             | Ne postoji                         |
| Obavještenje o narudžbi       | Nije počelo | 10             | —                                                | —                             | Ne postoji                         |

Dodatno, nije na mapi: `/styleguide` (razvojni ekran iz koraka 2, Gotovo, spojeno).

Napomena o slikama u `status-map.html`: pet ekrana (Početna, Farme, Stranica farme, Korpa, Moje narudžbe) imaju novi screenshot od danas. Prijava i Provjeri email koriste postojeće screenshotove `step4-register-390.png` i `step4-check-email-390.png` (aktuelni, poslednji put mijenjani u `33056bf`). Ekrani "Nalog (kupac)" i "Nalog (prodavac)" su crteži iz koda, jer se prijavljeno stanje ne može snimiti bez pravog emaila. Šest ekrana koji ne postoje su mockupi i na mapi piše "Mockup, nije napravljeno".
