# Korak 9: ručna provjera (narudžbe farme, poruke, statusi)

Ovo se ne može potpuno automatizovati: trebaju dva stvarna naloga, stvarna baza i (za tačku 25) pošta.
`npm run e2e:seller` dokazuje izgled i tok na lažnoj bazi, `supabase/tests/rls.sql` dokazuje pravila baze.
Pravila baze su provjerena i na pravoj bazi (migracija primijenjena 2026-12-31, `npm run db:test` = `RLS_TESTS_PASSED: 144 checks`).
**Nijedan ekran nije proban na pravoj bazi sa dva stvarna naloga.** Ovdje se provjerava da sve radi zajedno.

**Prije početka:** migracija `20261230120000_seller_orders.sql` je već primijenjena na pravu bazu (2026-12-31, uz tvoje odobrenje;
dry-run, proba u `begin; … rollback;`, `db push` bez seeda, `db:test` 144 provjere). Ne treba je ponovo primjenjivati.
Možeš samo čitanjem provjeriti: `npx supabase migration list --remote` pokazuje `20261230120000` s obje strane.
Preduslov za spajanje grane je bila ova migracija (aplikacija sa grane čita `buyer_note`, `seller_note`, `buyer_email`): ispunjen je.

Treba ti nalog prodavca sa odobrenom farmom i bar jednim proizvodom koji je "Ima" (korak 7), i nalog kupca (drugi email).
Prijava ide kao u `docs/step4-manual-check.md`. Najlakše: prodavac na računaru (web), kupac na telefonu (Expo Go), ili obratno.

## A. Kupac: poruka farmi

1. Kupac: dodaj proizvod u korpu dugmetom **+** na kartici (kartica se ne otvara, samo se dodaje).
2. **Korpa**: za farmu postoji polje **Poruka farmi (nije obavezna)**. Iznad dugmeta **Naruči** piše
   "Farma vidi tvoje ime, email i poruku."
3. Izaberi termin, upiši "Dolazimo između 10 i 13", pritisni **Naruči**. Otvara se **Moje narudžbe**:
   narudžba je **Čeka potvrdu farme**, sa kutijom **Tvoja poruka farmi**.
4. Probaj i narudžbu bez poruke: nema prazne kutije.

## B. Prodavac: Narudžbe farme

5. Prodavac: tab **Nalog** → dugme **Narudžbe farme** (nema "Moje narudžbe" ni teksta "dolaze u narednim koracima").
6. Kartica narudžbe: ime kupca, email (dodir otvara poštu), šta je naručeno, ukupno, dan preuzimanja, **Poruka kupca**, status **Nova narudžba**.
7. Prodavac koji ručno otvori `/orders` biva prebačen na `/seller/orders`.
8. **Odbij** traži potvrdu (**Da, odbij** / **Odustani**). Za sad pritisni **Odustani**.
9. U polje **Poruka kupcu** upiši "Čekamo vas u petak", pritisni **Potvrdi**. Status postaje **Potvrđeno**,
   dugme postaje **Spremno**, poruka ostaje u polju.

## C. Kupac vidi promjenu (osvježavanje bez dodira)

10. Kupac ima otvoren **Moje narudžbe** i **ništa ne dira**. U roku od oko 30 sekundi pojavljuje se
    **Potvrđeno** i kutija **Odgovor farme** sa "Čekamo vas u petak". Bez treperenja i bez teksta "Učitavam".
11. Prekini internet kupcu na minut: prikazano ostaje na ekranu (bez greške). Vrati internet: sljedeće osvježavanje radi.
12. Prodavac: **Spremno**, pa **Preuzeto**. Kupac vidi **Spremno za preuzimanje**, pa **Preuzeto**.
13. Završena narudžba nema dugmadi i polje za poruku se ne može mijenjati; poruka ostaje vidljiva.

## D. Izmjena poruke i sukob (kupac otkazuje dok prodavac gleda)

14. Nova narudžba (korak A). Prodavac **Potvrdi** sa porukom. Zatim promijeni poruku u polju: pojavljuje se
    **Sačuvaj poruku**; pritisni je. Status ostaje isti, kupac vidi novu poruku.
15. Nova narudžba. Prodavac ima otvoren ekran i vidi **Nova narudžba**. Kupac u **Moje narudžbe** pritisne
    **Otkaži narudžbu**, pa **Da, otkaži** (ne u Supabase panelu: otkazivanje ide preko dugmeta u aplikaciji).
    Kupac vidi **Otkazano**.
16. Prodavac, dok mu je ekran još star (u roku od oko 30 sekundi, prije osvježavanja), pritisne **Potvrdi**:
    pojavljuje se poruka "Narudžba se u međuvremenu promijenila…", lista se osvježava i kartica pokazuje **Otkazano**.
    Status se nije prepisao.
17. Prodavac piše poruku duže od 300 znakova: polje ne dozvoljava više od 300.

## E. Privatnost (dva prodavca)

18. Drugi prodavac (druga farma): u **Narudžbe farme** ne vidi ni narudžbe ni emailove ni poruke prve farme.
19. Kupac nikad ne vidi email prodavca niti tuđe narudžbe.
20. Prodavac ne može da naruči (dugme kaže da prodavci ne mogu naručivati).

## F. Dvostruko slanje i veza

21. Kupac: isključi internet baš prije **Naruči**, pritisni, vrati internet i pritisni opet, ovaj put sa **drugom porukom**.
    U **Moje narudžbe** je **jedna** narudžba, i to sa **prvom** porukom (isti ključ vraća prvu narudžbu).
22. Prodavac: isključi internet, pritisni **Potvrdi**, vrati internet. Ili piše da nije sačuvano, ili da ne zna;
    osvježi listu i pogledaj pravi status. Nikad ne smije izgledati kao da je sačuvano ako nije.

## G. Ostalo iz ove grane

23. **Slike:** dodaj proizvod i brzo dvaput pritisni **Iz galerije**: otvara se jedan izbornik.
24. **Moji proizvodi:** pritisni **Nema** na jednom proizvodu i odmah **Ima** na drugom: vidi se "Čuvanje u toku…",
    drugi dodir dobija poruku, ne nestaje bez traga.
25. (Samo ako imaš poštu u telefonu) dodir na email kupca otvara novu poruku ka toj adresi.

## H. Kupac otkazuje (dugme "Otkaži narudžbu")

26. Kupac, **Moje narudžbe**: dugme **Otkaži narudžbu** ima samo narudžba sa statusom **Čeka potvrdu farme**.
    Potvrđena, spremna, preuzeta i otkazana narudžba nemaju dugme.
27. **Otkaži narudžbu** traži potvrdu (**Da, otkaži** / **Odustani**). **Odustani** ne mijenja ništa.
    **Da, otkaži**: kartica pokazuje **Otkazano** i nema više dugmeta. Prodavac vidi **Otkazano** (do oko 30 sekundi).
28. Farma je prva: prodavac **Potvrdi** narudžbu, a kupac (ekran mu je još star, prije osvježavanja) pritisne **Otkaži narudžbu**
    i **Da, otkaži**. Piše "Farma je već odgovorila na narudžbu, pa se više ne može otkazati ovdje.", kartica pokazuje
    **Potvrđeno**. Narudžba nije otkazana (provjeri samo čitanjem u Table Editoru).
29. Isključi internet kupcu baš prije **Da, otkaži**, pritisni, vrati internet. Poruka ne smije da tvrdi da je otkazano ako nije
    ("Otkazivanje nije sačuvano…" ili "Ne znamo da li je otkazivanje sačuvano…"); poslije osvježavanja kartica pokazuje pravi status.
30. Dva brza dodira na **Da, otkaži**: jedno otkazivanje, nema greške.

## Šta ova provjera NE pokriva

- Telefon (korak 9b, odgođen).
- Brisanje naloga i brisanje `buyer_email` / `buyer_note` (korak 10a).

Javi rezultat po tačkama (prošlo / palo). Dok ne javiš, redovi 9, 9c i 9f u `checks.md` ostaju `unresolved` (red 9db je `pass`).
