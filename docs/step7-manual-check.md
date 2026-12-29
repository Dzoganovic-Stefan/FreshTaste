# Korak 7a i 7: ručna provjera (prodavac, farma, proizvodi, slike)

Ovo se ne može potpuno automatizovati: treba stvarna prijava, stvarna baza i telefon.
`npm run e2e:seller` dokazuje izgled i tok ekrana na lažnoj bazi. `npm run db:test` dokazuje pravila u pravoj bazi.
Ovdje se provjerava ono što ostaje: da sve radi zajedno, sa pravim emailom, pravom bazom i slikom sa telefona.

**Prije početka:** migracija `20261229120000_seller_approval_images.sql` mora biti primijenjena na tvoju bazu, i
`npm run db:test` mora završiti sa `RLS_TESTS_PASSED`. Treba ti nalog prodavca (registracija sa ulogom **Prodavac**)
i nalog kupca (drugi email). Prijava ide kao u `docs/step4-manual-check.md`.

## A. Farma (prodavac, telefon ili web)

1. Prijavi se kao prodavac. Tab **Nalog** → vidi **Moja farma** i **Moji proizvodi**.
2. **Moji proizvodi** prije farme → odmah te vraća na **Moja farma** (prvo se pravi farma).
3. **Moja farma**: upiši naziv, mjesto, adresu. Pritisni **Uzmi moju lokaciju** (ili izaberi mjesto sa liste). Izaberi dane i sate.
4. Dodaj naslovnu sliku i logo (kamera ili galerija). **Napravi farmu**.
5. Pojavljuje se **Čeka odobrenje**. U Supabase panelu, Storage → `farm-images` → folder sa id-jem farme: dva fajla, svaki manji od 2 MB.
6. Provjera GPS podataka: preuzmi jedan fajl iz bucketa i otvori ga u alatu za metapodatke (na Macu: Preview → Tools → Show Inspector → tab "i", ili `exiftool` ako ga imaš).
   Ne smije da ima GPS, model telefona ni vrijeme snimanja.

## B. Odobrenje

7. Odjavi se, prijavi kao **kupac**. Tab **Farme** i **Početna**: nove farme **nema**. Kupac koji otvori `/seller/farm` biva vraćen na Nalog.
8. U Supabase panelu: Table Editor → `farms` → red nove farme → `approved` = true → Save.
9. Kupac osvježi aplikaciju: farma je sad u listi **Farme**, sa udaljenošću.
10. Vrati `approved` na false i provjeri da farma opet nestaje kupcu (ali prodavac je i dalje vidi).

## C. Proizvodi (prodavac)

11. **Moji proizvodi** → **+ Dodaj proizvod**: slika iz **kamere**, naziv, kategorija, cijena (npr. 9,50), jedinica. Sačuvaj.
12. Proizvod je u listi sa cijenom 9,50 €. Prebaci **Nema**, pa **Ima**.
13. **Izmijeni**: promijeni cijenu i zamijeni sliku. U bucketu je stari fajl obrisan, a novi tu.
14. **Obriši** → **Da, obriši**: proizvod nestaje i njegov fajl je obrisan iz bucketa.
15. (Odobrena farma) Kupac vidi proizvod na Početnoj, i **Nema** ga skriva.

## D. Narudžba i dvostruko slanje

16. Kupac naruči proizvod (korpa → termin → **Naruči**). Nastaje jedna narudžba.
17. Isključi internet baš prije **Naruči**, pritisni, vrati internet i pritisni opet: u **Moje narudžbe** ne smije biti dvije iste narudžbe.
18. Prodavac pokuša da naruči (ima proizvode u korpi): dugme kaže "Prodavci ne mogu naručivati".
19. Dok je farma ponovo na `approved = false`, narudžbe kupca iz te farme se i dalje vide, sa tekstom **Farma trenutno nije dostupna**.

Javi mi koji koraci prolaze, a koji ne (sa brojem koraka).
