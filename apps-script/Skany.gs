/**
 * Trzeci plik serwera: odkłada zatwierdzone paragony i wyciągi do folderów z rokiem i miesiącem, a wyciągi jeszcze do folderu banku.
 * Panel nie może przenosić plików, których sam nie utworzył, więc w pliku mostu podaje `skany: [{ id, data, folder?, nazwa?, krypto? }]`.
 * `folder` to „Faktury” albo „Paragony” w miesiącu, `nazwa` bez końcówki. Gdy w panelu się zmienią, plik dostaje nowe miejsce i nazwę.
 * `krypto` to płatność z OKX, którą właściciel kazał przygotować jako dowód: trafia do osobnego folderu „Dowody krypto”.
 * O wyciągach mówi tabela WYCIAGI: aplikacja dopisuje wiersz { id pliku, bank, do, status: 'zapisany' } po zapisaniu importu.
 * Włączenie: apps-script/WDROZENIE.md, część 9. Nowe wdrożenie nie jest potrzebne.
 */
const FOLDERY_SKANOW = ['Paragony i wyciągi', 'Paragony do sprawdzenia']; // druga nazwa jest sprzed 1.01.2027
const FOLDER_KRYPTO = 'Dowody krypto';
const PODFOLDERY = ['Faktury', 'Paragony'];
const MIESIACE_SKANOW = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];

/** Raz, z edytora. Można uruchomić ponownie. */
function wlaczOdkladanieSkanow() {
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'odlozSkany'))
    ScriptApp.newTrigger('odlozSkany').timeBased().everyHours(1).create();
  console.log('Odkładanie skanów włączone. Teraz odłożone: ' + odlozSkany());
}

function odlozSkany() {
  const tresc = most_({ admin: true }).tresc, wlasc = PropertiesService.getScriptProperties(), bylo = wlasc.getProperties(), glowne = new Map();
  let ile = 0;
  for (const f = DriveApp.searchFolders('(' + FOLDERY_SKANOW.map(n => "title = '" + n + "'").join(' or ') + ") and 'me' in owners and trashed = false"); f.hasNext();) { const g = f.next(); glowne.set(g.getId(), g); }
  // Plik wrzucony przez inną osobę może nie dać się przenieść. Wtedy zostaje, a reszta idzie dalej.
  const sprobuj = (id, praca) => { try { if (praca()) ile++; return true; } catch (e) { console.log('Nie przeniesiono: ' + id + '. ' + e.message); return false; } };

  const wyciagi = new Map(karta_('WYCIAGI').wiersze.filter(w => w.status === 'zapisany').map(w => [w.id, w]));
  glowne.forEach(glowny => {
    const pliki = [];
    for (const p = glowny.getFiles(); p.hasNext();) pliki.push(p.next());
    pliki.forEach(plik => {
      const w = wyciagi.get(plik.getId()), sciezka = w && miesiac_(w.do);
      if (sciezka) sprobuj(plik.getId(), () => { plik.moveTo(podfoldery_(glowny, sciezka.concat(w.bank || 'Inny bank'))); return true; });
    });
  });

  // Ostatnio nadane miejsce i nazwa są we właściwościach skryptu, więc co godzinę rusza tylko to, co zmieniło się w panelu.
  let zmiany = 0;
  ((tresc && JSON.parse(tresc).skany) || []).forEach(z => {
    const mies = miesiac_(z.data), klucz = 'skan:' + z.id;
    if (!mies) return;
    const sciezka = z.krypto === true ? [FOLDER_KRYPTO].concat(mies) : mies.concat(PODFOLDERY.indexOf(z.folder) >= 0 ? z.folder : []), nazwa = String(z.nazwa || ''), cel = sciezka.join('/') + '|' + nazwa;
    if (bylo[klucz] === cel || zmiany >= 150) return; // shortcut: 150 plików na raz, reszta za godzinę, bo skrypt Google ma 6 minut
    zmiany++;
    if (sprobuj(z.id, () => {
      const plik = DriveApp.getFileById(z.id), glowny = korzen_(plik, glowne);
      if (!glowny) return false; // plik wybrany z innego miejsca na Dysku zostaje, gdzie był
      const folder = podfoldery_(glowny, sciezka), rodzic = plik.getParents().next(), stara = plik.getName(), koncowka = (/\.(?=\w*[a-z])[a-z0-9]{2,5}$/i.exec(stara) || [''])[0];
      const przenies = rodzic.getId() !== folder.getId(), zmien = nazwa && stara !== nazwa + koncowka;
      if (zmien) plik.setName(nazwa + koncowka);
      if (przenies) plik.moveTo(folder);
      return przenies || zmien;
    })) wlasc.setProperty(klucz, cel);
  });
  return ile;
}

/** Data → ['2027', '01 styczeń'] albo null. */
function miesiac_(data) {
  const [, rok, mies] = /^(20\d\d)-(0[1-9]|1[0-2])-\d\d$/.exec(data) || [];
  return rok ? [rok, mies + ' ' + MIESIACE_SKANOW[mies - 1]] : null;
}

/** Główny folder, w którym (także głębiej) leży plik. Niczego spoza niego skrypt nie rusza. */
function korzen_(plik, glowne) {
  let r = plik.getParents();
  for (let i = 0; i < 6 && r.hasNext(); i++) { const f = r.next(); if (glowne.has(f.getId())) return glowne.get(f.getId()); r = f.getParents(); }
  return null;
}

const podfoldery_ = (folder, nazwy) => nazwy.reduce(podfolder_, folder);

function podfolder_(folder, nazwa) {
  const f = folder.getFoldersByName(nazwa);
  return f.hasNext() ? f.next() : folder.createFolder(nazwa);
}
