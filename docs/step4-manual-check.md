# Korak 4: ručna provjera prijave (oko 5 emailova, podijeli na nekoliko sati)

Ovo ne može da se automatizuje, jer treba stvarno sanduče. Prije početka u Supabase panelu
(Authentication) moraju biti podešeni Site URL, Redirect URLs i šabloni, vidi README, dio "Prijava".
Koristi email koji pripada članu tima Supabase organizacije (ugrađeno slanje emailova šalje samo njima, oko 2 poruke na sat).

Pokretanje: `npm start`, pa `w` za web ili skeniraj QR kod u Expo Go.

## A. Registracija kupca (web, `http://localhost:8081`)

1. Tab **Nalog** → vidi "Prijavi se" i "Registruj se" (bez naloga). Tab Početna i Farme rade bez prijave.
2. **Registruj se** → upiši ime, izaberi **Kupac**, upiši email → **Pošalji link**.
3. Stiže email sa linkom i kodom od 6 cifara (provjeri i spam).
4. Klikni link u istom pregledaču. Treba da se otvori "Prijavljujem te…", pa tab **Nalog** sa tvojim imenom, emailom i ulogom **Kupac**.
5. U Supabase panelu, Table Editor → `profiles`: red sa tvojim imenom i `role = buyer`.

## B. Narudžba

6. Dodaj proizvode iz dvije različite farme u korpu, zatvori tab i otvori aplikaciju ponovo: korpa je sačuvana.
7. Tab **Korpa** → izaberi termin za svaku farmu → **Naruči**. Otvara se **Moje narudžbe** sa dvije narudžbe (po jedna za farmu), status "Čeka potvrdu farme", ukupno tačno.
8. Table Editor → `orders` i `order_items`: dva reda u `orders` i stavke sa cijenama iz `products`.
9. Nalog → **Odjavi se**. Moje narudžbe traži prijavu. Dodaj neki proizvod (korpa je prazna poslije narudžbe): Korpa pokazuje "Prijavi se da naručiš".

## C. Prijava postojećeg naloga, kod i povratak u korpu

10. U korpi (dodaj nešto) → **Prijavi se da naručiš** → "Imam nalog" → email → **Pošalji link**.
11. Ovaj put ne klikći link: upiši **kod od 6 cifara** iz emaila → **Potvrdi kod**. Vraćaš se u korpu, prijavljen.
12. Moje narudžbe: vide se narudžbe iz koraka 7.
13. Prijava sa emailom koji nema nalog ("Imam nalog") treba da kaže "Nema naloga sa tim emailom. Registruj se." i ne smije napraviti nalog.

## D. Prodavac

14. Odjavi se, **Registruj se** sa drugim emailom i ulogom **Prodavac**. Nalog pokazuje ulogu **Prodavac** i napomenu.
15. Korpa sa prodavcem: dugme "Prodavci ne mogu naručivati" (isključeno) i napomena.
16. U `profiles` red sa `role = seller`. Pokušaj ponovo "Registruj se" sa istim emailom kao kupac sa ulogom Prodavac: uloga ostaje **Kupac**.

## E. Telefon (Expo Go)

17. Ponovi A i C na telefonu. Link iz emaila otvori u mejl aplikaciji na istom telefonu. Ako Expo Go ne prihvati link, koristi kod od 6 cifara (korak 11), a javi mi pa to rješavamo.

Javi mi šta nije prošlo (korak i poruka na ekranu). Kad sve prođe, red 4 u `checks.md` prelazi u `pass`.
