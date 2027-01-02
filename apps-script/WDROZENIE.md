# Uruchomienie serwera (około 10 minut, najlepiej na laptopie)

Tokeny traktuj jak hasła: nie wklejaj ich do czatu ani do repozytorium.

## 1. Arkusz i kod

1. Otwórz [nowy Arkusz Google](https://sheets.new) i nazwij go „Finanse domowe”. Ma być nowy, bez związku z arkuszem firmowym.
2. Wybierz **Rozszerzenia → Apps Script**.
3. Usuń wszystko z pliku `Kod.gs` i wklej całą zawartość pliku [Kod.gs](https://raw.githubusercontent.com/olekszczech-lang/finanse-domowe/main/apps-script/Kod.gs). Zapisz (Ctrl+S).

## 2. Pierwsze uruchomienie

1. Na pasku nad kodem wybierz funkcję **przygotuj** i kliknij **Uruchom**.
2. Google poprosi o uprawnienia do Arkusza (dane), Dysku (nocna kopia) i działania w tle. Przy ostrzeżeniu o niezweryfikowanej aplikacji wybierz **Zaawansowane → Otwórz projekt**. To Twój własny skrypt.
3. Na dole, w dzienniku wykonywania, powinno pojawić się „Próba zapisu i odczytu: OK” i dwa tokeny. Tokeny zobaczysz ponownie, uruchamiając **pokazTokeny**.

## 3. Wdrożenie

1. Kliknij **Wdróż → Nowe wdrożenie**, a przy kole zębatym wybierz **Aplikacja internetowa**.
2. Ustaw **Wykonaj jako: Ja** oraz **Kto ma dostęp: Każdy**. Danych i tak pilnuje token.
3. Kliknij **Wdróż** i skopiuj adres kończący się na `/exec`.

## 4. Połączenie

1. W aplikacji otwórz **Ustawienia → Arkusz Google**, wklej adres i **token właściciela**, kliknij **Połącz**.
2. Na telefonie drugiej osoby zrób to samo z **tokenem drugiej osoby**. Nie udostępniaj jej samego Arkusza: tam widać wszystko.

## 5. Przypomnienia na Telegramie (niekonieczne, 5 minut)

Bot wysyła nazwy i kwoty płatności przez serwery Telegrama. Token bota traktuj jak hasło.

1. W Telegramie napisz do [@BotFather](https://t.me/BotFather) `/newbot`, podaj nazwę i skopiuj token. Potem otwórz swojego nowego bota i napisz do niego „start”.
2. W Arkuszu wybierz **Rozszerzenia → Apps Script**. Jeśli masz starszy kod, podmień całą zawartość `Kod.gs` na [aktualną](https://raw.githubusercontent.com/olekszczech-lang/finanse-domowe/main/apps-script/Kod.gs) i zapisz (Ctrl+S). Nowego wdrożenia nie trzeba.
3. Po lewej wybierz **Ustawienia projektu** (koło zębate) → **Właściwości skryptu → Dodaj właściwość skryptu**. Nazwa: `TELEGRAM_TOKEN`, wartość: token. Zapisz.
4. Wróć do edytora, wybierz funkcję **polaczTelegram** i kliknij **Uruchom**. Google poprosi o nową zgodę na łączenie się z zewnętrzną usługą. Bot od razu przyśle wiadomość próbną.

O czym przypominać, wybierasz w aplikacji: **Ustawienia → Przypomnienia na Telegramie**.

## 6. Paragony i mama z panelu

Panel „Rozliczenia z mamą” zapisuje na Twoim Dysku plik `finanse-domowe-most.json`, a serwer oddaje go aplikacji. Panel i Arkusz muszą być na tym samym koncie Google.

1. W Arkuszu wybierz **Rozszerzenia → Apps Script**, podmień całą zawartość `Kod.gs` na [aktualną](https://raw.githubusercontent.com/olekszczech-lang/finanse-domowe/main/apps-script/Kod.gs) i zapisz (Ctrl+S).
2. Wybierz **Wdróż → Zarządzaj wdrożeniami → Edytuj (ołówek) → Wersja: Nowa wersja → Wdróż**. Adres i tokeny zostają te same.
3. Otwórz panel i pod przyciskiem „Dodaj paragon lub fakturę” kliknij **Wyślij do aplikacji Finanse**. Przy pierwszym razie Claude zapyta o zgodę na zapis na Dysku. Później panel wysyła każdy zapisany dokument sam. Zanim zamkniesz panel, poczekaj, aż pokaże godzinę wysłania.
4. W aplikacji otwórz **Paragony**. Dane pobierają się przy każdym powrocie do aplikacji.

## 7. Krypto: ceny, alerty i konto OKX

Moduł tylko czyta dane. Klucze trafiają wyłącznie do właściwości skryptu, nigdy do aplikacji, czatu ani repozytorium.

**Kod (jeśli robisz część 6 po raz pierwszy, zrób to razem, z jednym wdrożeniem)**

1. W Arkuszu wybierz **Rozszerzenia → Apps Script** i podmień całą zawartość `Kod.gs` na [aktualną](https://raw.githubusercontent.com/olekszczech-lang/finanse-domowe/main/apps-script/Kod.gs).
2. Przy napisie **Pliki** kliknij **+ → Skrypt**, nazwij go `Krypto`, usuń to, co w nim jest, i wklej [Krypto.gs](https://raw.githubusercontent.com/olekszczech-lang/finanse-domowe/main/apps-script/Krypto.gs). Zapisz oba pliki (Ctrl+S).

**Darmowy klucz do cen**

3. Załóż konto na [CoinGecko API](https://www.coingecko.com/en/api/pricing), wybierz darmowy plan **Demo** i utwórz klucz. Bez klucza ceny często się nie pobiorą, bo limit dzielisz z innymi użytkownikami Google.
4. Wybierz **Ustawienia projektu** (koło zębate) → **Właściwości skryptu → Dodaj właściwość skryptu**. Nazwa: `COINGECKO_KLUCZ`, wartość: klucz. Zapisz.

**Konto OKX (niekonieczne)**

5. Zaloguj się na laptopie na [my.okx.com](https://my.okx.com), otwórz menu profilu i wybierz **API and connections → Create API key**.
   - Nazwa dowolna, w polu **Used for** wybierz **API trading**.
   - Uprawnienia: **tylko Read**. Nie zaznaczaj Trade ani Withdraw. Adres IP zostaw pusty, bo Google nie ma stałego adresu.
   - Wymyśl **Passphrase**: 8–32 znaki, w tym mała i wielka litera, cyfra i znak specjalny.
   - Potwierdź kodami. **Secret key widać tylko raz**, więc od razu przejdź do następnego punktu.
6. Dodaj trzy właściwości skryptu: `OKX_KLUCZ` (API key), `OKX_SEKRET` (secret key) i `OKX_HASLO` (passphrase).

**Sprawdzenie i wdrożenie**

7. W edytorze wybierz funkcję **sprawdzGieldy** i kliknij **Uruchom**. W oknie Google zaznacz wszystkie zgody, także na łączenie się z zewnętrzną usługą. Jeśli dziennik nadal pisze o braku uprawnień, uruchom funkcję jeszcze raz. W dzienniku zobaczysz, które źródła działają. Wynik nie zawiera kluczy ani kwot. Bybit EU może odmówić, bo blokuje adresy z USA, a z takich często korzysta Google.
8. Wybierz **Wdróż → Zarządzaj wdrożeniami → Edytuj (ołówek) → Wersja: Nowa wersja → Wdróż**. Adres i tokeny zostają te same.
9. Dla alertów uruchom raz funkcję **wlaczAlertyKrypto**. Najpierw musi działać bot z części 5. Rynek jest sprawdzany co 15 minut.

**Aktualizacja z 31.12.2026: strategie, analiza rynku, krótki termin oraz wpłaty, zakupy (także z konta handlowego), Pay i Earn z OKX**

Klucze zostają te same. Podmień zawartość pliku `Krypto` na [aktualną](https://raw.githubusercontent.com/olekszczech-lang/finanse-domowe/main/apps-script/Krypto.gs), zapisz (Ctrl+S) i zrób punkt 8. Potem w aplikacji otwórz **Krypto → OKX** i **Krypto → Analiza**.

Jeśli przy danych o rozwoju projektów często widać „brak danych”, dodaj właściwość `GITHUB_KLUCZ`. Klucz utworzysz na [GitHubie](https://github.com/settings/personal-access-tokens/new): zostaw dostęp **Public repositories** i nie dodawaj żadnych uprawnień.

## 8. Odtworzenie danych z kopii

Zrób to, gdy Arkusz zniknął albo ktoś go zepsuł. Pomyłkę w pojedynczym wpisie popraw w aplikacji. Na próbę możesz przejść punkty 1–4 i nic nie zmieniać na telefonach: stary Arkusz działa dalej.

1. Na Dysku otwórz folder „Finanse domowe – kopie”. Przy ostatniej dobrej kopii wybierz **⋮ → Utwórz kopię** i pracuj na tej nowej, żeby nocna kopia jej nie usunęła po 30 dniach.
2. W nowym Arkuszu wybierz **Rozszerzenia → Apps Script**. Kod kopiuje się razem z Arkuszem. Podmień `Kod.gs` na [aktualny](https://raw.githubusercontent.com/olekszczech-lang/finanse-domowe/main/apps-script/Kod.gs) i zapisz.
3. Uruchom **przygotuj**. W dzienniku pojawią się **nowe tokeny**, bo właściwości skryptu się nie kopiują.
4. Wdróż jak w części 3. Dostaniesz nowy adres. Otwórz aplikację w oknie prywatnym przeglądarki, połącz ją nowym adresem i tokenem i sprawdź salda oraz ostatnie wpisy.
5. Jeśli to próba, usuń wdrożenie (**Wdróż → Zarządzaj wdrożeniami → Archiwizuj**) i nowy Arkusz. Jeśli to prawdziwe odtworzenie, idź dalej.
6. Na każdym urządzeniu wybierz **Ustawienia → Pobierz kopię danych**, potem **Odłącz urządzenie** i połącz je z nowym adresem. Wpisy nowsze niż kopia odzyskasz przyciskiem **Wczytaj plik startowy albo kopię**, na jednym urządzeniu: doda tylko te, których brakuje.
7. W nowym skrypcie dodaj od nowa właściwości z części 5 i 7 (`TELEGRAM_TOKEN`, `COINGECKO_KLUCZ`, `OKX_…`), uruchom **polaczTelegram** i **wlaczAlertyKrypto**. W starym skrypcie, jeśli jeszcze istnieje, usuń wyzwalacze (ikona zegara), bo przypomnienia przyjdą dwa razy.

## 9. Paragony i wyciągi z Dysku

Do folderu „Paragony i wyciągi” na Dysku wrzucasz skany paragonów i wyciągi z banków. Panel sam pobiera zdjęcia i PDF-y paragonów, a wyciągi zostawia dla Importu w aplikacji. Ten skrypt co godzinę przenosi zatwierdzone pliki do podfolderów: fakturę na przykład do „2027 → 01 styczeń → Faktury”, paragon do „2027 → 01 styczeń → Paragony” z nazwą „brak FV, sklep, data”, a wyciąg do „2027 → 01 styczeń → Erste”. Płatności z OKX mają w nazwie „OKX Pay”. Do osobnego folderu „Dowody krypto” trafiają dopiero po kliknięciu w Panelu „Przygotuj dowody krypto”. Decyduje data na paragonie i ostatni dzień wyciągu. Nowe wdrożenie nie jest potrzebne.

1. W Arkuszu wybierz **Rozszerzenia → Apps Script**. Jeśli po lewej jest już plik `Skany`, otwórz go. Jeśli nie, przy napisie **Pliki** kliknij **+ → Skrypt** i nazwij go `Skany`.
2. Usuń to, co w nim jest, i wklej [Skany.gs](https://raw.githubusercontent.com/olekszczech-lang/finanse-domowe/main/apps-script/Skany.gs). Zapisz (Ctrl+S).
3. Wybierz funkcję **wlaczOdkladanieSkanow** i kliknij **Uruchom**. W dzienniku pojawi się „Odkładanie skanów włączone”. Kolejne uruchomienie niczego nie dubluje.

Gdy podmienisz w Panelu paragon na fakturę albo zmienisz sklep lub datę, skrypt poprawi folder i nazwę. Rusza tylko pliki z folderu „Paragony i wyciągi” i niczego nie usuwa. Paragon odrzucony w panelu i niezapisany wyciąg zostają na miejscu.

## 10. Wyciągi z Dysku Google

Wyciągi wrzucone do folderu „Paragony i wyciągi” same pojawiają się w Imporcie. Po zapisaniu skrypt z części 9 odkłada je do folderu miesiąca i banku. Druga osoba ich nie widzi.

1. W Arkuszu wybierz **Rozszerzenia → Apps Script**, podmień całą zawartość `Kod.gs` na [aktualną](https://raw.githubusercontent.com/olekszczech-lang/finanse-domowe/main/apps-script/Kod.gs) i zapisz (Ctrl+S).
2. Wybierz **Wdróż → Zarządzaj wdrożeniami → Edytuj (ołówek) → Wersja: Nowa wersja → Wdróż**. Adres i tokeny zostają te same.
3. Wrzuć wyciąg wprost do folderu „Paragony i wyciągi” i otwórz w aplikacji **Import**. Aplikacja poznaje wyciąg po nazwie: każdy CSV, „historia_…” z Erste oraz PDF, który ma w nazwie „stmt”, „statement” albo „wyciąg”.

## 11. Dowody transakcji krypto

W aplikacji w Krypto jest zakładka **Dowody**. Wgrany tam plik trafia na Dysk do „Paragony i wyciągi → Dowody krypto → 2026 → 12 grudzień”. Potrzebny jest też plik `Skany` z części 9.

1. W Arkuszu wybierz **Rozszerzenia → Apps Script**, otwórz plik `Krypto`, podmień całą zawartość na [aktualną](https://raw.githubusercontent.com/olekszczech-lang/finanse-domowe/main/apps-script/Krypto.gs) i zapisz (Ctrl+S).
2. Wybierz **Wdróż → Zarządzaj wdrożeniami → Edytuj (ołówek) → Wersja: Nowa wersja → Wdróż**. Wystarczy jedno wdrożenie, jeśli robisz razem część 10.

## Później

- **Zmiana kodu serwera:** wklej nowy `Kod.gs`, potem **Wdróż → Zarządzaj wdrożeniami → Edytuj (ołówek) → Wersja: Nowa wersja → Wdróż**. Adres zostaje ten sam.
- **Zgubiony telefon:** uruchom **nowyTokenWlasciciela** albo **nowyTokenDrugiejOsoby**. Stary token od razu przestaje działać.
- **Kopie:** co noc na Dysku w folderze „Finanse domowe – kopie”, zostaje 30 ostatnich.
