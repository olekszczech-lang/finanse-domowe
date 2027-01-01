/**
 * Trzeci plik serwera: odkłada zatwierdzone paragony i wyciągi do folderów z rokiem i miesiącem, a wyciągi jeszcze do folderu banku.
 * Panel nie może przenosić plików, których sam nie utworzył, więc w pliku mostu podaje tylko `skany: [{ id, data, krypto? }]`.
 * `krypto` to dowód płatności z OKX (paragon albo screen): trafia do osobnego folderu „Dowody krypto”.
 * O wyciągach mówi tabela WYCIAGI: aplikacja dopisuje wiersz { id pliku, bank, do, status: 'zapisany' } po zapisaniu importu.
 * Włączenie: apps-script/WDROZENIE.md, część 9. Nowe wdrożenie nie jest potrzebne.
 */
const FOLDERY_SKANOW = ['Paragony i wyciągi', 'Paragony do sprawdzenia']; // druga nazwa jest sprzed 1.01.2027
const FOLDER_KRYPTO = 'Dowody krypto';
const MIESIACE_SKANOW = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];

/** Raz, z edytora. Można uruchomić ponownie. */
function wlaczOdkladanieSkanow() {
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'odlozSkany'))
    ScriptApp.newTrigger('odlozSkany').timeBased().everyHours(1).create();
  console.log('Odkładanie skanów włączone. Teraz odłożone: ' + odlozSkany());
}

function odlozSkany() {
  const tresc = most_({ admin: true }).tresc, zatwierdzone = new Map();
  ((tresc && JSON.parse(tresc).skany) || []).forEach(s => zatwierdzone.set(s.id, { data: s.data, krypto: s.krypto === true }));
  karta_('WYCIAGI').wiersze.filter(w => w.status === 'zapisany').forEach(w => zatwierdzone.set(w.id, { data: w.do, bank: w.bank || 'Inny bank' }));
  let ile = 0;
  // Tylko pliki leżące wprost w głównym folderze: niczego innego na Dysku skrypt nie rusza.
  for (const f = DriveApp.searchFolders('(' + FOLDERY_SKANOW.map(n => "title = '" + n + "'").join(' or ') + ") and 'me' in owners and trashed = false"); f.hasNext();) {
    const glowny = f.next(), pliki = [];
    for (const p = glowny.getFiles(); p.hasNext();) pliki.push(p.next());
    pliki.forEach(plik => {
      const z = zatwierdzone.get(plik.getId()) || {}, [, rok, mies] = /^(20\d\d)-(0[1-9]|1[0-2])-\d\d$/.exec(z.data) || [];
      if (!rok) return;
      const cel = podfolder_(podfolder_(z.krypto ? podfolder_(glowny, FOLDER_KRYPTO) : glowny, rok), mies + ' ' + MIESIACE_SKANOW[mies - 1]);
      // Plik wrzucony przez inną osobę może nie dać się przenieść. Wtedy zostaje, a reszta idzie dalej.
      try { plik.moveTo(z.bank ? podfolder_(cel, z.bank) : cel); ile++; } catch (e) { console.log('Nie przeniesiono: ' + plik.getName() + '. ' + e.message); }
    });
  }
  return ile;
}

function podfolder_(folder, nazwa) {
  const f = folder.getFoldersByName(nazwa);
  return f.hasNext() ? f.next() : folder.createFolder(nazwa);
}
