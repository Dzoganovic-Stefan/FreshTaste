# FreshTaste

Mobilna aplikacija koja povezuje lokalne crnogorske farme sa kupcima: domaći proizvodi sa pravim fotografijama i preuzimanje u blizini.
Expo (React Native) + Supabase.

## Pokretanje

```bash
npm install
npm start        # skeniraj QR kod u Expo Go aplikaciji na telefonu
npm run check    # lint, format, typecheck, testovi
```

Rad se vodi kroz `plan.md`, `checks.md`, `progress.md` i `CLAUDE.md`.

## Baza (Supabase)

- Ključevi: kopiraj `.env.example` u `.env` i upiši `EXPO_PUBLIC_SUPABASE_URL` i `EXPO_PUBLIC_SUPABASE_ANON_KEY` (publishable ključ). Bez njih ili sa nevažećim URL-om aplikacija koristi probne podatke. Tajni (secret/service_role) ključ nikad ne ide u `EXPO_PUBLIC_*`.
- Migracije i probni podaci su u `supabase/`. Prijava u CLI: `npx supabase login`, pa `npx supabase link --project-ref <ref>`.
- `npm run db:push` primjenjuje samo migracije na povezani projekat. `npm run db:push:demo` uz njih dodaje i probne farme; ne pokretati ga na bazi koju koriste pravi kupci. `npm run db:test` pokreće RLS testove (sve se poništava, ništa ne ostaje u bazi).
- `npm run e2e` radi na probnim podacima (ključevi se isključuju), `npm run e2e:live` na pravoj bazi. `npm run e2e:seller` pravi web build sa lažnom adresom baze i sam odgovara na sve zahtjeve (prijava, tabele, slike), pa ne dira pravi projekat; dokazuje izgled i tok ekrana prodavca, a ne pravu bazu.

## Prijava (Supabase Auth)

Prijava je email link bez lozinke, uz kod od 6 cifara iz iste poruke. Registracija bira ulogu (kupac ili prodavac) i ime, a uloga se kasnije ne mijenja. Pregled farmi radi bez naloga, a prijava se traži kad kupac naručuje.

Podešavanje u Supabase panelu (projekat → Authentication):

1. **Sign In / Providers → Email**: uključeno, "Allow new users to sign up" na ON.
2. **URL Configuration**: Site URL `http://localhost:8081`. Redirect URLs: `freshtaste://**`, `exp://**` (samo za Expo Go, ukloniti prije objave u prodavnicama) i `http://localhost:8081/**`. Kad se pojavi pravi web domen, dodati ga ovdje.
3. **Emails → Templates**: i "Magic Link" i "Confirm signup" treba da sadrže `{{ .ConfirmationURL }}` (link) i `{{ .Token }}` (kod od 6 cifara). Novi korisnici dobijaju "Confirm signup", postojeći "Magic Link".
4. **Slanje emailova**: ugrađeno slanje ide samo članovima tima i oko 2 poruke na sat. Za prave korisnike podesiti vlastiti SMTP (Authentication → Emails → SMTP Settings).

Ručna provjera: `docs/step4-manual-check.md`.

## Odobravanje farmi (admin)

Nova farma prodavca ima `approved = false`. Dok se ne odobri, farmu i njene proizvode vidi samo vlasnik i niko ne može da naruči od nje (to provjerava baza, ne ekran). Prodavac ne može sam da je odobri: kolona `approved` nije u njegovim ovlašćenjima.

Odobravanje u Supabase panelu: **Table Editor → `farms` → red farme → `approved` = true → Save**. Povlačenje odobrenja je isto, sa `false`. Probne farme (bez vlasnika) migracija označava kao odobrene.

Slike farmi i proizvoda su u bucketu `farm-images` (javan za gledanje, samo JPG/PNG/WebP, najviše 2 MB po fajlu). Dodaje i briše samo vlasnik farme, i to u folderu svoje farme.
