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

| #   | Korak                                                                                                                                                                                                                                                                              | Izlaz                                                        | Paralelno sa |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------ |
| 1   | Postavka repoa: Expo + Expo Router, TS strict, lint, format, testovi, CI, git hookovi                                                                                                                                                                                              | repo + CLAUDE.md                                             | —            |
| 2   | Dizajn sistem iz mockupa: boje, fontovi, dugmad, kartice, ikone kategorija                                                                                                                                                                                                         | `src/ui/*` + styleguide ekran                                | 3            |
| 3   | Baza: tabele farmers, products, orders, order_items + RLS pravila + seed podaci                                                                                                                                                                                                    | `supabase/migrations/*`                                      | 2            |
| 4   | Prijava (email link) i uloge kupac / prodavac                                                                                                                                                                                                                                      | ekrani Prijava, Nalog                                        | —            |
| 5   | Početna: kategorije, proizvodi po kategoriji, kartice sa nazivom farme i udaljenošću, donja navigacija                                                                                                                                                                             | tab Početna                                                  | 6            |
| 6   | Lista obližnjih farmi (sortirana po km od lokacije kupca) + stranica farme                                                                                                                                                                                                         | tab Farme, ekran farme                                       | 5            |
| 7   | Prodavac: dodavanje/izmjena proizvoda sa fotografijom (kamera ili galerija), cijena, zaliha                                                                                                                                                                                        | ekran Moji proizvodi                                         | —            |
| 7a  | Prodavac: ekran Moja farma (naziv, adresa i termini preuzimanja, telefon, logo, naslovna slika). Mora biti prije koraka 7, jer proizvod pripada farmi                                                                                                                              | ekran Moja farma                                             | —            |
| 8   | Korpa i narudžba sa preuzimanjem (izbor termina), bez online plaćanja                                                                                                                                                                                                              | tab Korpa, ekran Narudžbe                                    | —            |
| 9   | Prodavac vidi i potvrđuje narudžbe                                                                                                                                                                                                                                                 | ekran Narudžbe prodavca                                      | —            |
| 10  | Obavještenje prodavcu o novoj narudžbi: push notifikacija + brojač novih narudžbi na ekranu prodavca (ZAPISANO, nije počelo)                                                                                                                                                       | push token u bazi, Edge Function / webhook, brojač na ekranu | —            |
| 10a | Brisanje naloga (traže ga Apple i Google). Kupac: briše se profil, ime kupca se uklanja iz starih narudžbi. Prodavac: njegova farma i proizvodi se sakrivaju (ne prikazuju se kupcima), ime kupca se uklanja iz starih narudžbi. Radi na serveru (Edge Function), ne iz aplikacije | ekran Brisanje naloga + server funkcija                      | —            |
| 11  | Završna provjera: e2e tok kupca i prodavca, screenshotovi vs mockup, izvještaj                                                                                                                                                                                                     | report.md                                                    | —            |

## Odluke (potvrđene 2026-12-27)

1. Objava u App Store/Google Play nije dio MVP-a; prvo testiranje preko Expo Go / internih buildova.
2. Plaćanje u MVP-u: gotovinom/karticom pri preuzimanju (nema online plaćanja).
3. Jedna korpa može imati proizvode od više farmi → dijeli se u posebne narudžbe po farmi.
4. Lokacija kupca: dozvola telefona za lokaciju ili ručni unos grada. (Danas je napravljena samo dozvola telefona sa Podgoricom kao rezervom; ručni unos grada još nije.)

## Numeracija

Koraci 7a i 10a su dodati 2026-12-27 bez prenumerisanja, da brojevi 7–11 u kodu, testovima i dokumentima ostanu isti.

## Prije pilota (uslovi, ne korak razvoja)

- Ukloniti probne farme bez vlasnika (`farms.owner_id is null`, seed u `supabase/seed.sql`) i njihove proizvode iz stvarne baze. Pisanje u hostovanu bazu traži Stefanov OK.
- Podesiti vlastiti SMTP za prijavu (ugrađeno slanje šalje samo članovima tima, oko 2 poruke na sat).
- Ukloniti `exp://**` iz Redirect URLs prije objave u prodavnicama.
