# Mapa kodu

Czytaj to zamiast całego kodu. Zmieniasz to, co moduł udostępnia innym? Popraw też ten plik.

## Przepływ

ekran → `dane.zapisz()` → IndexedDB (wiersz + kolejka) → ekran rysuje się od nowa → `sync.js` w tle → `Kod.gs` → Arkusz

## Pliki

| Plik | Udostępnia | Korzysta z |
|---|---|---|
| `js/app.js` | nic; tu są `TRASY`, `MENU` i `ZAKLADKI` (ekrany pod wspólną pozycją menu) | ekrany, `dane`, `sync` |
| `js/dane.js` | `wiersze(tabela)`, `znajdz(tabela, id)`, `mapa(tabela)`, `zapisz(zmiany)`, `ustawienie(id, domyslnie)`, `zapiszUstawienie(id, wartosc)`, `saldoKonta(konto)`, `kontaAktywne()`, `razem(warunek)`, `doWydania()` (tylko złotówki), `kursy()`, `wczytajPlik(tekst)`, `plikKopii()`, `gdyZmiana(f)`, `kto` | `db`, `pieniadze` |
| `js/pieniadze.js` | `grosze(tekst)`, `kwotaTxt(grosze, waluta)`, `ruch(t)`, `kierunek(typ)`, `saldo(konto, transakcje)`, `filar(t, kategorie)`, `przelew({z, na, kwota, data, nazwa})`, `kieszonkowe(wydatek, konto_dziecka_id)` (wydatek rodzica i wpływ dziecka), `zakupDziecka(zakup, dziecko)` (rodzic płaci za dziecko), `czyLiczySie(t)`, `rozliczenie(osoba_id, transakcje)`, `doOddania(t)`, `wZlotych(kwota, waluta, kursy)` (`null`, gdy nie ma kursu), `TYPY`, `FILARY` | nic, bez DOM |
| `js/transakcje.js` | `podpowiedz(nazwa, rodzaj, transakcje, kategorie)`, `rozbierz(tekst, konta, osoby)`, `czeste(transakcje, od)`, `podpowiedziNazw(fraza, typy, transakcje)`, `wczesniejszeKategorie(nazwa, rodzaj, transakcje, kategorie)`, `poKolei`, `bezDrugiejStrony(lista)`, `uprosc(tekst)`, `czytajTagi(tekst)`, `uzywaneTagi(transakcje, ile)`, `pasujeKwota(tekst, kwota)`, `powtorka(nowy, transakcje)`, `czesciPlatnosci(t, transakcje)`, `resztaPlatnosci(t, pola, transakcje)`, `pozaWyciagiem(t, transakcje)`, `transakcjeCsv(lista, dane)` | `pieniadze`, `planowane`, bez DOM |
| `js/glos.js` | `rozpoznaj(tekst, dane)` (powiedziane zdanie → pola formularza i `uwagi`), `rdzen(slowo)` (łączy odmiany). Każda poprawiona głosówka dostaje przykład w `tests/glos.test.js` | `pieniadze`, `planowane`, `transakcje`, bez DOM |
| `js/planowane.js` | `terminy(p, doDnia)`, `wystapienia(planowane, wyjatki, transakcje, doDnia)`, `doWyplaty(otwarte, dzis)`, `bezpiecznie(naKontach, otwarte, konta, dzis)`, `czyWplyw(typ)`, `dodajDni`, `ileDni` | nic; `Kod.gs` ma jego kopię, po zmianie uruchom `node apps-script/wklej-planowane.js` |
| `js/serie.js` | seria z planu: `harmonogram(pola)` (teksty formularza → plan) i `doPol(plan)` (odwrotnie), `stanSerii(p, dane)` (co wolno zmienić), `planSerii`, `podzialNaKonta(w, { kwota, konto_id, caly }, dane)` (druga część to osobna seria z tym samym `seria_id`), `zmianySerii(p, opis, plan, dane)`, `nowaSeriaDoZapisu(pola)`, `odstepTxt(p)`, `odmien(co, n)`, `skonczona(p, dzis)`, `zakresPlanu(rodzaj, dzis)`, `miary`, `DALEKO` | `pieniadze`, `planowane`, bez DOM |
| `js/pozyczki.js` | `pokrycie(osoba_id, typ, transakcje)` (który zwrot za co i ile zostało), `calyZakup(t, mapa)`, `zmianaKwoty(t, kwota, mapa)`, `wybraneW(zwrot)`, `rozliczoneWczesniej(pozyczki)`, `postep(terminy, dzis)`, `ZWROT` | `pieniadze`, bez DOM |
| `js/odroczone.js` | Allegro Pay: `zeSplatami(zmiany, konta)` (dokłada spłatę za 30 dni), `splata(przelew, terminy)` (co zamyka wpłata), `rozloz(…)` (raty, inny termin albo konto), `poStatusie`, `poEdycji`, `pierwszaRata`, `pasujeDoRaty` | `pieniadze`, `planowane`, bez DOM |
| `js/kredyty.js` | `kapital(kredyt, planowane, transakcje)`, `reszta(kwota, oprocentowanie, rata)`, `rataRowna`, `odsetki`, `procent(tekst)`, `RODZAJE_KREDYTU` | `pieniadze`, bez DOM |
| `js/budzet.js` | `budzet(miesiac, dane)`: wpływy, podstawa, wydane i limit każdego filaru, `naPozniej` (odłożone poza Majątkiem); `zakupyNaTermin(miesiac, operacje)`; `sasiedni(miesiac, o)`; `zalicz(t, dane)` (gdzie wpis trafia w budżecie i analizie); `miesiacBudzetu(t)`; `naZlote(kwota, t, konta, kursy)` | `pieniadze`, bez DOM |
| `js/limity.js` | `limitW(k, miesiac, limity)` (limit obowiązujący w miesiącu), `wezly(miesiac, dane)` (wydane, plan i niezapłacone na kategorię i podkategorię), `stanLimitow`, `terminyLimitow(doDnia, dane)` (reszta limitów jako terminy do Planowanych), `raport(miesiac, dane)` (plan a wydatki), `ponadLimit`, `pierwszyMiesiac`, `historia`, `srednia`, `propozycje`, `czesteKonto`. `dane` daje `daneLimitow(doDnia)` z `ekrany/planowane.js` | `budzet`, `planowane`, `pieniadze`, bez DOM |
| `js/odkladanie.js` | `fundusz(otwarte, dane)` (ile powinno czekać na rzadkie wydatki), `odlozoneW(miesiac, transakcje, dane)`, `czySubskrypcja(p)`, `rocznie(p)` | `budzet`, `planowane`, bez DOM |
| `js/majatek.js` | `majatek(dane)`: konta, krypto, pożyczone, długi i razem; `podReka(dane)`: salda i suma bez dzieci, oszczędności i celów; `gdzieCel(cel, …, konta)` (na którym koncie leżą pieniądze na cel), `kontaZMonetami(operacje)` | `pieniadze`, `budzet`, `cele`, bez DOM |
| `js/subkonta.js` | `wydziel(konto, nazwa, dane)`: konto staje się subkontem, a nad nim powstaje nowe konto główne; `noweSubkonto(konto, nazwa, dane)`: puste, konto główne zostaje bez zmian | nic, bez DOM |
| `js/analiza.js` | `analiza(okres, dane)` i `analizaPlanu(otwarte, dane)` (sumy i słupki wykresów), `potrzebyKont(otwarte, dane)` (ile musi być na każdym koncie), `skadPrzelac(konta)` (z którego konta pokryć brak), `planKont(otwarte, okres, dzis, idy)` (terminy w podziale na konta), `bilansPlanu(lista, dzis, ile)` (sumy i bilans planu), `kartkaMiesiaca(miesiac)` (dni do kalendarza), `poprzedni(okres)`, `odcinki(okres, krok)`, `podzialka(min, max)` | `budzet`, `planowane`, `transakcje`, bez DOM |
| `js/util.js` | `esc`, `dzien(przesuniecie)`, `komunikat(tekst, cofnij)`, `przycisk`, `wybor`, `przelacznik` | nic |
| `js/ikony.js` | `ikona(nazwa, rozmiar)` | nic |
| `js/sync.js` | `synchronizuj()`, `polacz(url, token)`, `stan`, `gdyStan(f)` | `db`, `api`, `dane` |
| `js/api.js` | `wywolaj(akcja, dane)`, `polaczenie()` | nic |
| `js/db.js` | obsługa IndexedDB, tylko dla `dane` i `sync` | nic |
| `js/ekrany/*.js` | `ekran` | `dane`, `util`, `ikony`, `pieniadze` |
| `js/wyciagi.js` | `wczytajWyciag(tekst)` (Erste, Revolut z konta i skonsolidowany, karta OKX), `dopasuj(wyciag, konto, dane)` (propozycja `co` dla każdej operacji), `doZapisu(pozycje, konto_id, otwarte, transakcje)`, `rodzajWpisu(co, znak, otwarte, kategoria_id)` (kategoria, osoba albo plan → pola wpisu) | `pieniadze`, `transakcje`, `planowane`, bez DOM |
| `js/pdf.js` | `liniePdf(bajty)`: linie tekstu z PDF karty OKX | nic, bez DOM |
| `js/ekrany/wpisy.js` | `wpis(t, dane)` (wiersz listy), `dodajWpisy(pola[], inneZmiany[])`, `osobaZImienia(tekst)`, `mimoPowtorki(wpis)` (pyta przed drugim takim samym), `ustawStatus(idy, status)`, `kontoDomyslne()`, `opcjeKategorii(glowne, wybrana)`, `kafle(lista, wybrana, akcja)` (siatka ikon kategorii), `klasaKonta(konto)` i `kropka(konto)` (kolor konta), `subkonta(konto)`, `wciecie(konto)`, `razemZSubkontem(konto)`, `nazwaDnia(data)`, `nazwaMiesiaca(m)`, `zakresTxt({ od, doDnia })`, `tagiTxt(tagi)` | `dane`, `util`, `ikony`, `pieniadze` |
| `js/ekrany/dodaj.js` | `ekran`, `edytuj(id)` (otwiera wpis z każdego ekranu), `edytujSerie(id)` (to samo dla `PLANOWANE`), `nowaWPlanie(pola, powiazania)`. Rodzaj wpisu wybiera typ albo zapis do `PLANOWANE`. `#nowy-glos`, `#nowy-wydatek`, `#nowy-przelew` i `#nowy-przychod` to skróty do formularza; trzy pierwsze są w `manifest.webmanifest` | `wpisy`, `transakcje`, `planowane`, `serie` |
| `js/ekrany/glos.js` | `sluchaj(f, dotad)` (okno nagrywania, oddaje zdanie do `f`), `zapiszGlosowke(id, pola)`. Formularz wypełnia i z wynikiem porównuje `dodaj.js` | `dane`, `wpisy` |
| `js/ekrany/szybkie.js` | `uruchom()`: pole u góry na laptopie | `wpisy`, `transakcje` |
| `js/ekrany/planowane.js` | `ekran`, `platnosc(w, gdzie)` (wiersz z przyciskami; `gdzie`, gdy ta sama płatność jest na ekranie drugi raz) i `akcjePlatnosci` (trzeba dodać do akcji ekranu), `kartaZaleglych(ile)`, `stanWydatkow()`, `pieniadzePodReka()`, `doOdlozenia()`, `ileZaleglych()`, `otwarte(doDnia)` (niezapłacone terminy), `otwarteDlaParagonow()`, `otwarteDlaImportu()`, `splatyOdroczone(konto_id)`, `wszystkieTerminy(serie, doDnia)`, `wplata(w)` (wpisy zamykające termin), `wierszSerii(p)`, `dataTxt(data)`. Edycję otwiera w `dodaj.js` przez `import()`, bo tamten plik importuje ten | `wpisy`, `planowane`, `serie` |
| `js/ekrany/transakcje.js` | `ekran`, `pokaz(filtry)` (otwiera listę z filtrami); podaje dalej `nazwaMiesiaca`, `zakresTxt` z `wpisy.js` | `wpisy`, `transakcje` |
| `js/ekrany/pozyczki.js` | `ekran`: kto komu ile oddaje, wpisy i zwroty; `bilansPozyczek()` | `pozyczki`, `wpisy`, `planowane`, `dodaj`, `odroczone`, `kredyty` |
| `js/ekrany/dlug.js` | `kartaDlugu({…})`: karta z kwotą i paskiem postępu | `ikony`, `util` |
| `js/ekrany/odroczone.js`, `js/ekrany/kredyty.js` | karty (`{ strona, zostalo, gotowe, html }`), formularze i akcje dla ekranu Pożyczki | `odroczone`, `kredyty`, `planowane`, `wpisy` |
| `js/ekrany/budzet.js` | `ekran`, `kartaBudzetu()` (paski na Start) | `budzet`, `planowane`, `transakcje` |
| `js/ekrany/analiza.js` | `ekran`: cashflow, wydatki, wpływy i plan na wykresach; `slupki(…)` i `akcjeWykresu` dla innych ekranów | `analiza`, `planowane`, `transakcje` |
| `js/ekrany/majatek.js` | `ekran`, `zapiszMigawke()` (raz dziennie z `app.js`) | `majatek`, `pozyczki`, `krypto`, `analiza` |
| `js/ekrany/konta.js` | `ekran`, `odswiezKursy()` (raz dziennie z `app.js`) | `dane`, `api` |
| `js/ekrany/import.js` | `pobierzWyciagi`, `kartaWyciagow`, `ekran`: plik z urządzenia albo z folderu na Dysku, wybór typu, kategorii i podziału każdej operacji, zapis | `wyciagi`, `pdf`, `wpisy`, `planowane`, `api` |
| `js/skrzynka.js` | `wczytajMost(tekst)` (plik z panelu), `doZatwierdzenia(most, dane)`, `pasujacePlatnosci(p, transakcje, dzis)`, `rozpisz(pozycja, cel, otwarte)` (jedna płatność na kilka wpisów), `rozpiszNaKonta(pozycja, cele, otwarte)` (jeden paragon zapłacony z kilku kont) | `pieniadze`, `planowane`, `transakcje`, `wyciagi`, bez DOM |
| `js/ekrany/skrzynka.js` | `ekran`, `podziel(id)` (formularz podziału wpisu), `pobierzMost()`, `adresPanelu()`, `kartaSkrzynki()` | `skrzynka`, `wpisy`, `planowane`, `api`, `db` |
| `js/ekrany/kieszonkowe.js` | `ekran`, `kartaKieszonkowego()` (Start, tylko gdy jest co wypłacić), `wyplac(el)` | `planowane`, `wpisy` |
| `js/cele.js` | `stanCelu(cel, transakcje, dane)`: odłożone, wydane, ile zostało, procent, wpisy | `pieniadze`, `budzet`, bez DOM |
| `js/oszczednosci.js` | `pozycje(…)` (cele i rzadkie płatności z planu z horyzontem), `gdzie(…)` (gdzie leżą oszczędności), `plan(lista, wolne, dzis, sposob)` (podział puli na cele, ile brakuje i ile na miesiąc), `wedlugWag(pula, cele)`, `PRIORYTETY`, `podzial(kwota, plan)`, `podpowiedz(kiedy, dzis)`, `zblizaSie(lista, dzis)` (komu zostało mniej czasu, niż mówi termin), `doPrzeniesienia(x, nowy, naKontach)` (ile przełożyć po zmianie terminu), `doZbierania(p, dane)`, `rodzajKonta(k)` i `zmianaRodzaju(k, h)` (pola `horyzont`, `oszczednosci` i `do_wydania` zawsze razem), `OKRESY` | `budzet`, `cele`, `majatek`, `odkladanie`, `planowane`, bez DOM |
| `js/ekrany/oszczednosci.js` | `ekran`: trzy horyzonty, „Najpierw odłóż”, wybór terminu | `oszczednosci`, `okx`, `krypto`, `planowane` |
| `js/ekrany/cele.js` | `ekran`: cele oszczędnościowe | `cele`, `wpisy`, `planowane`, `dodaj` |
| `js/krypto.js` | `portfel(operacje, ceny)`, `stanKonta(operacje, konto_id)`, `podatek(operacje)` (lata do PIT-38), `dziennikCsv`, `braki(operacje)` (kontrola przed PIT-38), `rozdzielWplate(monety, wplata)`, `liczba(tekst)`, `RODZAJE` | nic, bez DOM |
| `js/strategie.js` | `stanStrategii(s, operacje, cena)` (kupiono, sprzedano, zostało, wynik), `wolneOperacje(s, operacje)`, `propozycja(…)` i `propozycjaSprzedazy(…)` (przykładowe sygnały) | `krypto`, bez DOM |
| `js/ekrany/strategie.js` | zakładka Strategie w Krypto: `strategie({…})` → `{ html, akcje }`; `krypto.js` podaje mu ceny | `strategie`, `krypto`, `okx` |
| `js/dowody.js` | `sprawdzDowody({ operacje, platnosci, wyciagi, dowody })` (co potwierdza każdą transakcję krypto), `bezDowodu(lista)` (braki w grupach miesiąc, konto, rodzaj) | `planowane`, bez DOM |
| `js/ekrany/dowody.js` | zakładka Dowody w Krypto: `dowody({ pit, symbol })` → `{ html, akcje }`, `ileBezDowodu(pit)` | `dowody`, `krypto`, `skrzynka`, `api` |
| `js/okx.js` | `zdarzenia(ruchy)` (surowe wiersze z OKX → wpłata, zakup, Pay, Earn…), `doOperacji(z, konto_id, idMonety, cena)`, `kosztWymiany(o)`, `wymianyWBanku(wplaty, transakcje, konta)`, `partie(operacje, konto_id)` (ile zostało z każdego zakupu i na co), `wPay(operacje, konto_id, saldo)` (saldo Pay w podziale na cele), `HORYZONTY` | `pieniadze`, `krypto`, bez DOM |
| `js/instrukcje.js` | `INSTRUKCJE`: treść instrukcji, klucz to nazwa ekranu | nic, bez DOM |
| `js/ekrany/instrukcje.js` | `ekran`, `pytajnik(id)` („?” otwierający instrukcję; ekran z nagłówkiem ma go sam) | `instrukcje` |
| `js/ekrany/okx.js` | zakładka OKX w Krypto: `okxHtml(cenaZl)`, `akcjeOkx(idMonety)`, `pobierzSamo(idMonety)`, `kontoOkx()`, `kontaGield()` | `okx`, `krypto`, `subkonta`, `api`, `db`, `wpisy` |
| `js/ekrany/krypto.js` | `ekran`, `kartaKrypto()` (Start), `wczytajCeny()`, `odswiez()`, `portfelKrypto()`, `cenyMonet()` | `krypto`, `api`, `db`, `wpisy` |
| `js/wskazniki.js` | `zCen(dni)` (korytarz, średnie, RSI, zmienność), `altcoiny(top)`, `fundingRoczny`, `ruchKodu(tygodnie)`, `oceny(…)` (słowne podsumowanie), `poziomy(swiece)` i `probaHistorii(poziomy, prowizja)` (krótki termin) | nic, bez DOM |
| `js/ekrany/krotko.js` | Analiza → Krótki termin: `krotkoHtml(monety, instrukcja)`, `pobierzSwiece(monety)`, `akcjeKrotko` | `wskazniki`, `krypto`, `api`, `db` |
| `js/ekrany/wskazniki.js` | zakładka Analiza w Krypto: `analizaHtml(rynek, monety, instrukcja)`, `pobierzAnalize(idy)` | `wskazniki`, `api`, `db` |
| `js/ekrany/zgloszenia.js` | `ekran` (podpowiada ekran, z którego ktoś przyszedł), `przyciskZgloszenia` (nagłówek każdego ekranu) | `planowane`, `ustawienia`, `instrukcje` |
| `apps-script/Krypto.gs` | drugi plik serwera, akcja `krypto` z polem `co`: `rynek`, `wykres`, `szukaj`, `kurs` (NBP), `okx` (saldo, Earn, ruchy od `od`), `cenyOkx` (cena w EUR z podanej minuty), `analiza` (surowe dane do wskaźników), `swiece` (15 min, 1 h, 4 h w EUR), `dowod` (zapis pliku w folderze „Dowody krypto”); alerty co 15 minut | `Kod.gs`, `Skany.gs` |
| `apps-script/Skany.gs` | trzeci plik serwera: co godzinę przenosi zatwierdzone pliki z folderu „Paragony i wyciągi”: paragony do `RRRR/MM miesiąc` (pole `skany` w pliku mostu), wyciągi do `RRRR/MM miesiąc/Bank` (tabela `WYCIAGI`) | `Kod.gs` (`most_`, `karta_`) |
| `apps-script/Kod.gs` | serwer: `ping`, `pobierz`, `zapisz`, `most` (plik z panelu na Dysku), `wyciagi` (lista wyciągów z folderu „Paragony i wyciągi” albo treść jednego), nocna kopia, uprawnienia, przypomnienia na Telegramie | nic |
| `tests/arkusz-na-niby.js` | `serwer()`: prawdziwy `Kod.gs` na udawanym Arkuszu | nic |

## Jak dodać ekran

1. `js/ekrany/nazwa.js` eksportuje `ekran = { tytul, render(), akcje }`. `render()` zwraca HTML.
2. W `js/app.js` dopisz go do `TRASY` i `MENU` (albo do `ZAKLADKI`, gdy dzieli pozycję menu z innym ekranem). Dopisz plik do `PLIKI` w `sw.js`, a instrukcję ekranu do `js/instrukcje.js` (pilnuje tego test). Zmieniasz działanie ekranu? Popraw też jego instrukcję.
3. `<button data-akcja="x" data-id="…">`, `<form data-akcja="x">` i `<input data-zmiana="x">` wywołują `akcje.x(element)`. Potem ekran rysuje się od nowa. `throw new Error('…')` pokazuje dymek, a wpisany tekst zostaje.
4. Pola formularza muszą mieć `name` jedyne na ekranie. Po udanym zapisie wywołaj `form.reset()`.

Zapis: `const { idy, cofnij } = await zapisz([{ tabela, id, pola }]); komunikat('Zapisano', cofnij);`. Bez `id` powstaje nowy wiersz; podaj wtedy `gdyCofniete`, np. `{ status: 'anulowana' }`. Podawaj tylko zmienione pola, bo serwer łączy zmiany dwóch osób pole po polu. Kilka zmian w jednym wywołaniu zapisuje się razem.

## Publikacja

Stronę publikuje GitHub Pages z `main` po każdym scaleniu. Gdy przebieg „pages build and deployment” utknie w kolejce bez żadnego zadania, nie uruchamiaj go ponownie: takiego przebiegu nie da się już anulować. Nowy uruchomi dopiero kolejny commit na `main`.

## Tabele

Tabela to karta Arkusza. Nowa tabela albo pole nie wymaga zmiany serwera: powstaje przy pierwszym zapisie. Nazwy tabel: `A–Z` i `_`; pól: `a–z`, cyfry i `_`. Wartość to tekst, liczba, `true`/`false` albo `null`. Pola zaczynające się od `kwota` muszą być nieujemną liczbą całkowitą, od `saldo` całkowitą. Serwer dopisuje `rew`, `zmieniono`, `kto`.

| Tabela | Pola |
|---|---|
| `KONTA` | `nazwa`, `waluta`, `saldo_startowe`, `data_salda`, `wlasciciel_id` (`osoby.id` albo `wspolne`), `do_wydania`, `nadrzedne_id` (subkonto: `id` konta głównego, ta sama waluta), `oszczednosci` (konto oszczędnościowe, poza sumą w Planowanych), `horyzont` (`biezace`, `krotko`, `srednio`, `dlugo`; puste: jeszcze niewybrany), `ukryte`, `kolejnosc`, `kolor` (klucz z `KOLORY` w `wpisy.js`; puste to kolor automatyczny); konto dziecka także `cel_nazwa`, `kwota_celu`; konto odroczone (Allegro Pay) ma `splata_z`: id konta, z którego idą spłaty |
| `KATEGORIE` | `nazwa`, `grupa` (`potrzeby`, `zachcianki`, `majatek`, `przychod`), `ikona`, `ukryta`, `kolejnosc`, `kwota_limitu` (limit sprzed tabeli `LIMITY`, już nie zapisywany); podkategoria ma `rodzic_id` zamiast grupy |
| `LIMITY` | `id` = `<kategoria_id>:<RRRR-MM>`: `kategoria_id` (główna albo podkategoria), `od` (miesiąc, od którego działa), `kwota` (na miesiąc, `null`: bez limitu), `z_konta_id` (skąd idzie w Planowanych; nie `konto_id`, żeby limit widziały obie osoby), `status` (`zapisana`, `anulowana`) |
| `OSOBY` | `nazwa`, `rola` (`domownik`, `dziecko`, `rozliczenia`); `osoba-1` to właściciel, `osoba-2` druga osoba |
| `USTAWIENIA` | `wartosc` (JSON); klucze: `podzial`, `budzet_dochod` (stała podstawa w groszach albo `null`), `partner_widzi_wszystko`, `konto_domyslne:<osoba>`, `przypomnienia` (`zalegle`, `przed`, `dzis`, `tydzien`, `wplywy`), `kursy` (`{ data, EUR, USD }`), `fundusz_od` (dzień włączenia albo `null`), `odkladanie` (grosze na miesiąc), `podzial_puli` (`wagi` albo `kolejno`), `telegram` (zapisuje serwer po połączeniu bota), `krypto_nietypowe`, `krypto_konto_okx` |
| `TRANSAKCJE` | `typ`, `status`, `data`, `konto_id`, `kwota`, `kategoria_id`, `nazwa`, `opis`, `osoba_id`, `nastepny_miesiac` (`true` tylko przy `przychod`: budżet liczy go miesiąc później), `filar` (wyjątek od kategorii; `majatek` na wypływie przelewu oznacza odłożone), `id_pary` (przelew, kieszonkowe albo zakup dziecka), `planowana_id`, `planowany_termin`, `platnosc_id` (wspólny dla wpisów z jednej płatności: `paragon:<id>`, `mama:<RRRR-MM>`, `podzial:<id wpisu>`, `splata:<uuid>`), `splata_id` (zakup odroczony: wspólny z serią spłaty), `kredyt_id` (tylko nadpłata), `kwota_rozliczona` (pożyczka: ile rozliczono poza aplikacją), `rozlicza` (tylko zwrot: id spłacanych wpisów po przecinku), `cel_id` (tylko `wydatek` i `przelew-wyplyw`), `tagi` (małe litery, po przecinku bez spacji), `import_id` (jedna partia; `cashew` to historia), `odcisk` (operacja z wyciągu, po nim import poznaje, że już ją ma), `dodano` (czas ISO, kolejność w obrębie dnia) |
| `PLANOWANE` | seria: `nazwa`, `typ`, `kwota`, `konto_id`, `kategoria_id`, `osoba_id`, `termin` (pierwszy), `powtarzanie` (`tydzien`, `miesiac`, `rok` albo puste), `co_ile`, `koniec` (ostatni możliwy dzień), `liczba_rat`, `konto_dziecka_id` (tylko kieszonkowe), `konto_do_id`, `splata_id`, `data_zakupu` (spłata zakupu odroczonego), `kredyt_id`, `seria_id` (id pierwszej serii, gdy zmiana kwoty albo podział na dwa konta zrobiły z niej kilka), `subskrypcja` (`true`, `false` albo puste: decyduje kategoria), `horyzont` (jak w `KONTA`), `filar`, `cel_id`, `tagi`, `opis` (cztery ostatnie przechodzą na wpis przy zapłacie), `garaz_id`, `garaz_stan` (koszt auta z panelu), `panel_id` (płatność dodana w panelu), `status` (`aktywna`, `anulowana`) |
| `PLANOWANE_WYJATKI` | zmiana jednego terminu, `id` = `<planowana_id>:<termin>`: `planowana_id`, `termin`, `konto_id` (jak w serii), `przelozono_na`, `kwota` (zapamiętana przy wpłacie), `status` (`pominieta`) |
| `KREDYTY` | `nazwa`, `rodzaj`, `kwota` (kapitał na `data_stanu`), `kwota_poczatkowa` (tylko do paska postępu), `data_stanu`, `stan_czas` (czas ISO, gdy stan wpisano na dziś: wpłaty z tego dnia zapisane później też się liczą), `oprocentowanie` (procent rocznie), `konto_id` (kto widzi), `status` |
| `KRYPTO_MONETY` | `id` z CoinGecko (np. `bitcoin`), `symbol`, `nazwa`, `obserwowana`, `cel_udzial` (docelowy procent portfela) |
| `KRYPTO_OPERACJE` | `rodzaj` (`kupno`, `sprzedaz`, `platnosc`, `zamiana`, `nagroda`, `przeniesienie`, `koszty`, `pay`, `zpay`, `termin`), `data`, `moneta_id`, `ilosc`, `kwota` i `kwota_prowizji` (grosze PLN), `waluta` i `kurs` (gdy przeliczone), `moneta_za_id` i `ilosc_za` (oddane w zamianie; w przeniesieniu: ilość wysłana), `konto_za_id` (skąd przeniesiono), `kwota_eur_oddana` i `kwota_eur_dostana` (centy, wymiana z OKX wobec ceny giełdowej), `horyzont` (`biezace`, `krotko`, `srednio`, `dlugo` albo puste: niewybrany, a przy `pay` bieżące), `z_horyzontu` (z jakiego terminu schodzi zamiana albo `termin`), `strategia_id` (zakup albo sprzedaż w strategii), `konto_id`, `status`, `dodano`; `id` = `okx:<id z OKX_RUCHY>` albo `okx:zlecenie:<ordId>` |
| `OKX_RUCHY` | surowa historia z OKX, `id` = `kasa:<billId>`, `handel:<billId>` albo `zamiana:<tradeId>`: `zrodlo`, `data`, `czas` (ISO), `symbol`, `ilosc` (w `kasa` i `handel` ze znakiem), `symbol_za`, `ilosc_za` (tylko `zamiana`), `typ_okx` (`kasa` i `handel` mają osobne listy kodów), `zlecenie` (tylko `handel`), `stan_po`, `kurs` (EUR, NBP), `konto_id` |
| `MAJATEK` | `id` = `RRRR-MM`: `saldo_konta`, `saldo_krypto`, `saldo_pozyczone`, `saldo_dlugi` (dodatnie), `data` ostatniego zapisu, `konto_id` (konto właściciela, żeby druga osoba nie dostała tych kwot bez zgody) |
| `KRYPTO_ALERTY` | `moneta_id`, `rodzaj` (`powyzej`, `ponizej`, `trend`, `termin`), `prog` (USD), `status` (`aktywny`, `wyslany`, `anulowana`), `wyslano`; sygnał strategii także `strategia_id`, `konto_id`, `co` (`kup`, `sprzedaj`; puste: `kup`), `kwota` (za ile kupić, puste: cała reszta), `procent` (jaką część monet sprzedać), `tygodnie` (tylko `trend`), `termin` |
| `STRATEGIE` | `nazwa`, `moneta_id`, `kwota` (cały plan), `potrzebne_od` (dzień, bliski daje ostrzeżenie), `konto_id` (kto widzi), `osoba_id`, `status` (`aktywna`, `zakonczona`, `anulowana`), `dodano` |
| `ZGLOSZENIA` | `rodzaj` (`problem`, `pomysl`), `ekran` (id ekranu albo puste), `tresc`, `status` (`nowe`, `zrobione`, `anulowana`), `osoba_id`, `wersja`, `urzadzenie`, `dodano` (czas ISO), `odpowiedz` (zdanie od Claude, który odznacza zgłoszenia prosto w Arkuszu) |
| `ZRZUTY` | `id` = zgłoszenie; `czesc_1`…`czesc_4`: JPEG w base64 pocięty na komórki po 48000 znaków, puste po zamknięciu zgłoszenia |
| `GLOSOWKI` | wpis głosem, w którym czegoś zabrakło: `tekst`, `powod` (`niepelne`, `poprawione`, `porzucone`, `mikrofon`), `brakuje`, `rozpoznano` i `zapisano` (JSON z polami formularza, `zapisano` to prawidłowa odpowiedź), `konto_id` (kto widzi), `osoba_id`, `wersja`, `dodano`, `status` (`nowe`, `zrobione`; odznacza Claude w Arkuszu) |
| `SKRZYNKA` | `id` = `platnosc_id` pozycji z panelu, `status` (`pominieta`) |
| `DOWODY` | `id` = id pliku na Dysku, `nazwa`, `co` (`karta`, `gielda`), `konto_id`, `wpis_id` (jedna transakcja: `id` z `TRANSAKCJE` albo `KRYPTO_OPERACJE`; puste: cały okres), `od`, `do`, `status` (`zapisany`, `anulowana`), `dodano` |
| `WYCIAGI` | `id` = id pliku na Dysku, `status` (`zapisany`, `pominieta`), `bank` (nazwa folderu), `od`, `do`, `konto_id`. Pliki `zapisany` przenosi `Skany.gs` |
| `CELE` | `nazwa`, `ikona`, `kwota_celu`, `termin` (dzień albo `null`), `horyzont` (jak w `KONTA`), `priorytet` (`wysoki`, `zwykly`, `niski`; puste: zwykły), `status` (`aktywny`, `anulowana` = zakończony). Wpis należy do celu przez `cel_id` w `TRANSAKCJE`, przy przelewie tylko na wypływie |

Termin jest zapłacony, gdy suma transakcji z jego `planowana_id` i `planowany_termin` sięga kwoty. Import albo inny moduł zamyka zaległość, wpisując te dwa pola do transakcji.

## Import wyciągów

- Nowy bank: funkcja w `js/wyciagi.js`, która zwraca `{ bank, waluta, doDnia, saldo, wiersze }`, i rozpoznanie w `wczytajWyciag`. Wiersz: `data`, `zaksiegowano` (gdy bank ją podaje), `kwota` ze znakiem, `saldo` po operacji, `nazwa`, `opis` oraz flagi `sklep`, `wlasny`, `gotowka`, `zwrot`. Gdy bank podaje numer operacji, `odcisk` ustaw od razu. Czego plik nie wyjaśnia, to błąd, a nie pominięty wiersz.
- Nie zmieniaj sposobu liczenia `odcisk`: stare operacje przestałyby być rozpoznawane i dodałyby się drugi raz.
- Operacje do dnia ostatniego wpisu z `import_id: 'cashew'` na tym koncie są pomijane.
- Ręczny wpis z tą samą kwotą na innym koncie albo wpis lub paragon z tego samego sklepu, z dnia obok i z kwotą różną do 10% (na dowolnym koncie) to możliwy duplikat (`co: 'pytaj'`). Bez decyzji import się nie zapisze. Gdy bank dodał zakup wcześniej, a paragon trafił potem na inne konto, para wpisów jest w `pomylki`; `poprawKonto()` zostawia wpis z paragonu na koncie z banku. Ta decyzja jest dobrowolna.
- W podglądzie operacja zostaje w karcie i grupie z pierwszej propozycji (`start`, `karta`), żeby nie uciekała po wyborze. Podział (`czesci`) to kilka wpisów ze wspólnym `platnosc_id` i `odcisk`; pierwsza część bierze resztę kwoty.
- Przelew, którego drugiej strony nie znamy, to jeden wiersz bez `id_pary`. Import drugiego konta dopisuje mu parę.

## Paragony i mama z panelu

- Zdjęcia czyta osobny, prywatny panel. Zapisuje na Dysku właściciela plik `finanse-domowe-most.json` z całym stanem, a `Kod.gs` oddaje najnowszy. Aplikacja niczego do panelu nie odsyła, a plik pobiera przy starcie i po każdym powrocie na ekran.
- Plik: `{ format: 'finanse-domowe-most', wersja: 1, panel, czas, paragony: [{ id, data, sklep, kwota, konto?, transakcja?, pliki?, czesci: [{ co: 'dom'|'auto'|'mama'|'dziecko'|'reszta', kat, kwota, opis }] }], mama: [{ miesiac, stan: 'otwarte'|'wyslane'|'rozliczone', raty: [{ nazwa, kwota, ile }], vat, zakupy }], wpisy?: [{ id, data, nazwa, kwota, typ, kategoria_id?, konto?, osoba_id?, osoba?, filar?, cel_id?, tagi?, notatka? }] }`. Kwoty w groszach, części dają kwotę paragonu. `konto` to `id` z `KONTA`: panel rozpoznaje je po 4 ostatnich cyfrach karty. Przy `dziecko` pole `kat` to `id` z `OSOBY`, a zatwierdzenie używa `zakupDziecka`.
- `transakcja` to `id` z `TRANSAKCJE` wybrane w panelu, który czyta ten Arkusz łącznikiem Google Sheets. `pasujacePlatnosci` stawia ją na pierwszym miejscu, a innym paragonom jej nie podpowiada. Gdy zniknęła, jest już zajęta albo ma inną kwotę, dopasowanie działa jak bez niej.
- `pliki` to numery zdjęć albo PDF-ów paragonu na Dysku. `zdjeciaParagonu(platnosc_id)` robi z nich odnośnik przy transakcji i na ekranie Paragony; w `TRANSAKCJE` nic się nie zapisuje.
- `wpisy` to ręczne dodawanie w panelu, z polami jak w `TRANSAKCJE`. `osoba` to imię kogoś, kogo nie ma w `OSOBY`: zatwierdzenie zakłada wiersz z rolą `rozliczenia`. Panel czyta konta, kategorie i osoby sam z Arkusza.
- `serie?: [{ id, nazwa, typ, kwota, termin, powtarzanie?, co_ile?, liczba_rat?, koniec?, subskrypcja?, kategoria_id?, konto?, filar?, cel_id?, tagi?, notatka? }]` to planowane płatności dodane ręcznie w panelu, z polami jak w `PLANOWANE`. Zatwierdzona seria ma `panel_id`, po którym znika z listy.
- `plan?: [{ id, nazwa, kwota, termin, szacunek? }]` to koszty auta z Garażu. Zatwierdzony koszt to jednorazowa seria w `PLANOWANE` z `garaz_id` (auto, czynność i data ostatniego wykonania) i `garaz_stan` („kwota|termin” ostatnio uzgodnione z Garażem). Po montażu części data w id się zmienia, więc `kosztyAuta` przenosi otwarty termin tej samej czynności na nowe id zamiast dodawać drugi. Panel czyta te serie i wpłaty prosto z Arkusza. Część paragonu z `plan` zamyka pasujący koszt.
- `stale?: [{ nazwa, kat, kwota }]` to miesięczny koszt stałych zakupów, policzony w panelu. `staleZakupy` pokazuje go przy limicie kategorii; to tylko podpowiedź, nic się nie zapisuje.
- `dowody?: [{ id, data, symbol, ilosc? }]` to kupno i sprzedaż monet odczytane ze screenów OKX. Potwierdzają operację w zakładce Dowody.
- `skany?: [{ id, data, krypto? }]` to pliki z Dysku, z których powstały zapisane dokumenty; `krypto: true` to paragon albo screen płatności OKX, odkładany do „Dowody krypto/RRRR/MM miesiąc”. Czyta je tylko `Skany.gs`, aplikacja je pomija.
- `mama[].vat` widać w Planowanych jako wpływ (`ustawZwrotyVat`), dopóki rozliczenie miesiąca nie jest zatwierdzone, pominięte albo zamknięte w panelu. To tylko widok: nie ma wiersza w `PLANOWANE`, a zapis robi zatwierdzenie rozliczenia.
- Jedna płatność na kilka rzeczy to kilka wpisów ze wspólnym `platnosc_id`, a ich suma to kwota z banku. Import porównuje sumę całej grupy i wpisuje wszystkim ten sam `odcisk`.
- Paragon zapłacony kartą i gotówką to wpisy z tym samym `platnosc_id` na dwóch kontach. Import liczy sumę osobno dla każdego konta.
- Płatność z wyciągu w tym samym sklepie, do 1 dnia i do 10% różnicy (np. kaucja) to tylko propozycja (`podobnePlatnosci`). Po zatwierdzeniu zostaje kwota z banku (`doKwotyBanku`).
- Kaucja za butelki ma podkategorie z `KAUCJE` (js/transakcje.js): „Kaucje” w kosztach i „Zwrot za kaucje” we wpływach. `zalozKaucje` dodaje je po synchronizacji. W pliku z panelu to część z `kat: 'kaucja'`, a oddana ma też `zwrot: true`.
- Spłata Allegro Pay bez konta ze `splata_z` to zwykły wydatek „AllegroPay”. `splataZakupu` łączy ją z paragonem do 45 dni po zakupie, a import pyta, czy to zatwierdzony już paragon. Spłata za kilka zakupów maleje o każdy z nich (`zeSplaty`), a wszystkie jej wpisy mają ten sam `odcisk`.
- Paragon nigdy nie tworzy drugiego wydatku: gdy płatność już jest, dzieli jej wpis.

## Krypto

- Ceny i giełdy odpytuje tylko serwer. Klucze są we właściwościach skryptu, a CSP aplikacji nie wpuszcza innych adresów.
- Zamiana monety na monetę przenosi koszt zakupu i nie wchodzi do PIT-38. Nagroda ma koszt 0. Zmiana kursu nie jest przychodem w budżecie.
- `KRYPTO_OPERACJE` nie zmieniają sald kont ani budżetu. Wpłata na giełdę to przelew, a płatność kartą krypto to wydatek w `TRANSAKCJE`. PIT-38 czyta te wydatki przez `zKarty()` z kont w ustawieniu `krypto_karty` (domyślnie z „OKX” albo „Bybit” w nazwie), niczego nie kopiuje do `KRYPTO_OPERACJE`. Dlatego Majątek pomija saldo konta, które ma operacje krypto.
- `koszty` z datą 1 stycznia to bilans z PIT-38 za poprzedni rok. Zastępuje nadwyżkę z wcześniejszych wpisów, nie dodaje się do niej.
- Dowody dotyczą dokładnie tego, co `doPit()` bierze do PIT-38. Wyciąg z `WYCIAGI` potwierdza tylko płatności kartą na swoim koncie, nigdy kupno monet. Operacja o `id` z `okx:` jest potwierdzona danymi z API, ale ekran pokazuje ją osobno, jako bez pliku. Operacja z wyciągu wczytanego z urządzenia nie ma dowodu, bo pliku nie ma na Dysku. Trwający miesiąc nie jest brakiem.
- Strategia to plan, a nie pieniądze: nie zmienia sald ani Oszczędności. Wydane i sprzedane liczy się z operacji z jej `strategia_id`, które zalicza użytkownik. Trend (dni z rzędu powyżej albo poniżej średniej z 200 dni) liczy tylko serwer, w `trend_()`, zawsze dla bitcoina.
- OKX: serwer oddaje surowe ruchy, a znaczenie nadaje im `js/okx.js`, więc nowy kod ruchu nie wymaga wdrożenia. Operacje powstają z `OKX_RUCHY` przy każdym pobraniu, a `id` pilnuje, żeby nie powstały dwa razy. Wpłata przechodzi na konto handlowe i tam jest zakup (`handel`), więc historia konta (`kasa`) go nie pokazuje. Konto handlowe OKX oddaje tylko z 3 miesięcy.
- EUR wpływa na konto główne OKX, a zasilenie Pay to operacja `pay` (monety wychodzą z portfela, bez PIT-38) i zwykły przelew na subkonto po cenie giełdowej. Dlatego bez subkonta Pay nic się nie pobiera.
- Analiza rynku opisuje stan i nie doradza kupna ani sprzedaży. Źródła z małym limitem (bitcoin-data.com, GitHub) serwer pamięta we właściwościach `KRYPTO_LANCUCH` i `KRYPTO_KOD`; po błędzie zostaje ostatnia wartość z datą.
- Ekran, który skończył coś pobierać w tle, prosi o odświeżenie: `dispatchEvent(new Event('odrysuj'))`.

## Reguły, które łatwo zepsuć

- Subkonto to osobne konto z własnym saldem. Saldo konta głównego go nie zawiera, więc każda suma kont liczy je raz. Wydatki i wyciągi idą na to z pary, które jest do wydania: w banku na główne, w OKX na Pay.
- Waluty: kwota wpisu jest w walucie konta. Sumy w złotych liczy `wZlotych()` po ostatnim kursie, a `null` znaczy, że nie ma kursu, i nie wolno go traktować jak zera.
- Analiza liczy wpływ w dniu, w którym przyszedł, a Budżet w `miesiacBudzetu()`, więc wpływy obu mogą się różnić o wypłatę z `nastepny_miesiac`.
- Fundusz i „Najpierw odłóż” tylko zmniejszają „Bezpiecznie do wydania”. Nie tworzą wpisów, a doliczanie ich do salda policzyłoby pieniądze dwa razy.
- Mniejsza kwota do zwrotu dzieli zakup: pożyczka zostaje w swoim wierszu, a reszta to `wydatek` o id `wlasne:<id pożyczki>`. Zwrot bez `rozlicza` pokrywa zakup o tej samej kwocie, a gdy go nie ma, najstarsze. `splata-oddana` z `planowana_id` to dług długoterminowy i nie zamyka bieżących rozliczeń z tą osobą. Długi dzieci to te same wpisy z `osoba_id` dziecka, więc Pożyczki i Kieszonkowe pokazują jedną kwotę.
- Zwrot za zakup to `przychod` z kategorią wydatku: zmniejsza wydatki w budżecie, nie powiększa dochodu.
- Do 50/30/20 wchodzą wydatki, raty pożyczek z planu (`splata-oddana` z `planowana_id`, zawsze potrzeby) i odkładanie na długi termin: przelew z `filar: majatek` na konto z `horyzont: dlugo`, a na giełdzie zakup z `horyzont: dlugo` zamiast przelewu. Reszta odłożonych to `naPozniej`. Ruchy na koncie dziecka są poza budżetem, bo kieszonkowe liczy się raz, przy wypłacie.
- Odłożone na cel to wpisy z `cel_id`, które `zalicz()` daje do `majatek` (każdy termin, tak samo „Najpierw odłóż” i Analiza). Do długiego terminu zawęża dopiero `budzet()`. Przelew na cel musi mieć `filar: majatek`. Przelew z `cel_id` bez `filar` to przełożenie już odłożonych pieniędzy na inne konto: `gdzieCel()` zmienia miejsce, a kwota celu i budżet zostają. Zwykły wpływ nie jest odłożony, bo późniejszy przelew policzyłby go drugi raz.
- Operacja `termin` przepina część partii (`moneta_id`, `ilosc`) albo Pay (sama `kwota`) z `z_horyzontu` na `horyzont`. Nie zmienia ilości, kosztu ani PIT-38, więc każdy nowy rachunek na `KRYPTO_OPERACJE` ma ją pominąć.
- Oszczędności: horyzont wybiera tylko użytkownik, data najwyżej podpowiada. Zapis jest jeden w całej aplikacji, a nazwy są w `HORYZONTY` z `js/okx.js`. Saldo konta z monetami pomija się, bo liczą się monety z `partie()`. Płatność, na którą zbiera włączony fundusz, jest w `zFunduszu`, poza wszystkimi sumami, bo jego kwota to wyliczenie, a nie odłożone pieniądze, a płatność z `cel_id` jest już w celu.
- Kieszonkowe to seria w `PLANOWANE` z `konto_dziecka_id`. Wypłata to dwa wpisy z tym samym `id_pary`: `wydatek` rodzica (z `planowana_id`) i `przychod` na koncie dziecka (bez niego, bo termin byłby opłacony dwa razy). Anulowanie i edycja obejmują oba.
- Zakup dziecka z pieniędzy rodzica to też para z `id_pary`: `pozyczka-udzielona` rodzica (`osoba_id` dziecka) i `wydatek` na koncie dziecka. Oba są poza budżetem. `platnosc_id` z paragonu ma tylko strona rodzica. Zwrot to sama `splata-otrzymana` na dowolnym koncie rodzica (`osoba_id` dziecka, bez `id_pary`), bo saldo dziecka obniżył już zakup.
- Zakup odroczony (konto ze `splata_z`) to zwykły wydatek z tego konta, a spłata to przelew na nie (seria `przelew-wyplyw` z `konto_do_id`), więc budżet liczy go raz. Nowe wpisy zapisuj przez `dodajWpisy()` albo `zeSplatami()`, bo inaczej spłata nie trafi do planu. Konto odroczone nie może mieć `do_wydania`.
- `kwota_rozliczona` zamyka dług bez ruchu na koncie. Ile jest do oddania, mówi `doOddania(t)`, nie `t.kwota`.
- Kapitał kredytu liczy się z wpisów: spłacone terminy serii z `kredyt_id` i nadpłaty z `kredyt_id` po `data_stanu`.
- Saldo liczy tylko ruchy **po** `data_salda`. Dzięki temu import starszej historii nie zmienia salda.
- Druga osoba nie dostaje z serwera kont `osoba-1` ani wierszy z ich `konto_id`, dopóki właściciel nie włączy zgody. Moduł z danymi konta musi więc używać pola `konto_id`. Wiersz bez `konto_id` widzą obie osoby.
- Ustawienie zapisuje właściciel. Druga osoba tylko klucze kończące się na `:osoba-2`.
- Kwotę i terminy serii, w której coś już zapłacono, zmienia się nową serią: stara dostaje `koniec`. Zmiana `termin` w miejscu zgubiłaby wpłaty.
- Arkusza nie edytuje się ręcznie: aplikacja zauważy zmianę tylko wtedy, gdy wiersz dostanie `rew` większe niż każde inne w Arkuszu. Tak odznacza się zgłoszenia.
