# Mapa kodu

Czytaj to zamiast całego kodu. Zmieniasz to, co moduł udostępnia innym? Popraw też ten plik.

## Przepływ

ekran → `dane.zapisz()` → IndexedDB (wiersz + kolejka) → ekran rysuje się od nowa → `sync.js` w tle → `Kod.gs` → Arkusz

## Pliki

| Plik | Udostępnia | Korzysta z |
|---|---|---|
| `js/app.js` | nic; tu są `TRASY` i `MENU` | ekrany, `dane`, `sync` |
| `js/dane.js` | `wiersze(tabela)`, `znajdz(tabela, id)`, `mapa(tabela)`, `zapisz(zmiany)`, `ustawienie(id, domyslnie)`, `zapiszUstawienie(id, wartosc)`, `saldoKonta(konto)`, `kontaAktywne()`, `razem(warunek)`, `doWydania()`, `wczytajPlik(tekst)`, `plikKopii()`, `gdyZmiana(f)`, `kto` | `db`, `pieniadze` |
| `js/pieniadze.js` | `grosze(tekst)`, `kwotaTxt(grosze, waluta)`, `ruch(t)`, `kierunek(typ)`, `saldo(konto, transakcje)`, `filar(t, kategorie)`, `przelew({z, na, kwota, data, nazwa})`, `czyLiczySie(t)`, `TYPY`, `FILARY` | nic, bez DOM |
| `js/transakcje.js` | `podpowiedz(nazwa, rodzaj, transakcje, kategorie)`, `rozbierz(tekst, konta, osoby)`, `czeste(transakcje, od)`, `poKolei`, `bezDrugiejStrony(lista)`, `uprosc(tekst)` | `pieniadze`, bez DOM |
| `js/util.js` | `esc`, `dzien(przesuniecie)`, `komunikat(tekst, cofnij)`, `przycisk`, `wybor`, `przelacznik` | nic |
| `js/ikony.js` | `ikona(nazwa, rozmiar)` | nic |
| `js/sync.js` | `synchronizuj()`, `polacz(url, token)`, `stan`, `gdyStan(f)` | `db`, `api`, `dane` |
| `js/api.js` | `wywolaj(akcja, dane)`, `polaczenie()` | nic |
| `js/db.js` | obsługa IndexedDB, tylko dla `dane` i `sync` | nic |
| `js/ekrany/*.js` | `ekran` | `dane`, `util`, `ikony`, `pieniadze` |
| `js/ekrany/wpisy.js` | `wpis(t, dane)` (wiersz listy), `dodajWpisy(pola[])`, `ustawStatus(idy, status)`, `kontoDomyslne()`, `opcjeKategorii(glowne, wybrana)`, `nazwaDnia(data)` | `dane`, `util`, `ikony`, `pieniadze` |
| `js/ekrany/dodaj.js` | `ekran`, `edytuj(id)` (otwiera wpis z każdego ekranu) | `wpisy`, `transakcje` |
| `js/ekrany/szybkie.js` | `uruchom()`: pole u góry na laptopie | `wpisy`, `transakcje` |
| `js/ekrany/wkrotce.js` | zaślepka ekranu, którego moduł jeszcze nie powstał | nic |
| `apps-script/Kod.gs` | serwer: `ping`, `pobierz`, `zapisz`, nocna kopia, uprawnienia | nic |
| `tests/arkusz-na-niby.js` | `serwer()`: prawdziwy `Kod.gs` na udawanym Arkuszu | nic |

## Jak dodać ekran

1. `js/ekrany/nazwa.js` eksportuje `ekran = { tytul, render(), akcje }`. `render()` zwraca HTML.
2. W `js/app.js` podmień zaślepkę w `TRASY`. Dopisz plik do `PLIKI` w `sw.js`.
3. `<button data-akcja="x" data-id="…">`, `<form data-akcja="x">` i `<input data-zmiana="x">` wywołują `akcje.x(element)`. Potem ekran rysuje się od nowa. `throw new Error('…')` pokazuje dymek, a wpisany tekst zostaje.
4. Pola formularza muszą mieć `name` jedyne na ekranie. Po udanym zapisie wywołaj `form.reset()`.

Zapis: `const { idy, cofnij } = await zapisz([{ tabela, id, pola }]); komunikat('Zapisano', cofnij);`. Bez `id` powstaje nowy wiersz; podaj wtedy `gdyCofniete`, np. `{ status: 'anulowana' }`. Podawaj tylko zmienione pola, bo serwer łączy zmiany dwóch osób pole po polu. Kilka zmian w jednym wywołaniu zapisuje się razem.

## Tabele

Tabela to karta Arkusza. Nowa tabela albo pole nie wymaga zmiany serwera: powstaje przy pierwszym zapisie. Nazwy tabel: `A–Z` i `_`; pól: `a–z`, cyfry i `_`. Wartość to tekst, liczba, `true`/`false` albo `null`. Pola zaczynające się od `kwota` muszą być nieujemną liczbą całkowitą, od `saldo` całkowitą. Serwer dopisuje `rew`, `zmieniono`, `kto`.

| Tabela | Pola |
|---|---|
| `KONTA` | `nazwa`, `waluta`, `saldo_startowe`, `data_salda`, `wlasciciel_id` (`osoby.id` albo `wspolne`), `do_wydania`, `ukryte`, `kolejnosc` |
| `KATEGORIE` | `nazwa`, `grupa` (`potrzeby`, `zachcianki`, `majatek`, `przychod`), `ikona`, `ukryta`, `kolejnosc`; podkategoria ma `rodzic_id` zamiast grupy |
| `OSOBY` | `nazwa`, `rola` (`domownik`, `dziecko`, `rozliczenia`); `osoba-1` to właściciel, `osoba-2` druga osoba |
| `USTAWIENIA` | `wartosc` (JSON); klucze: `podzial`, `partner_widzi_wszystko`, `konto_domyslne:<osoba>` |
| `TRANSAKCJE` | `typ`, `status`, `data`, `konto_id`, `kwota`, `kategoria_id`, `nazwa`, `opis`, `osoba_id`, `filar` (wyjątek od kategorii), `id_pary` (przelew), `planowana_id`, `planowany_termin`, `import_id`, `odcisk`, `dodano` (czas ISO, kolejność w obrębie dnia) |
| `PLANOWANE` | `nazwa`, `typ`, `rodzaj` (`jednorazowa`, `cykliczna`, `subskrypcja`, `rata`), `kwota`, `konto_id`, `konto_do_id`, `kategoria_id`, `osoba_id`, `termin`, `powtarzanie`, `co_ile`, `koniec`, `liczba_rat`, `status` |

`PLANOWANE` nie mają jeszcze ekranu. Pola są ustalone, ale moduł, który je zapisuje, może je zmienić i poprawić tutaj.

## Reguły, które łatwo zepsuć

- Saldo liczy tylko ruchy **po** `data_salda`. Dzięki temu import starszej historii nie zmienia salda.
- Druga osoba nie dostaje z serwera kont `osoba-1` ani wierszy z ich `konto_id`, dopóki właściciel nie włączy zgody. Moduł z danymi konta musi więc używać pola `konto_id`. Wiersz bez `konto_id` widzą obie osoby.
- Ustawienie zapisuje właściciel. Druga osoba tylko klucze kończące się na `:osoba-2`.
- Arkusza nie edytuje się ręcznie: aplikacja nie zauważy takiej zmiany.
