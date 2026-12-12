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
- `npm run db:push` primjenjuje migracije i seed na povezani projekat. `npm run db:test` pokreće RLS testove (sve se poništava, ništa ne ostaje u bazi).
- `npm run e2e` radi na probnim podacima (ključevi se isključuju), `npm run e2e:live` na pravoj bazi.
