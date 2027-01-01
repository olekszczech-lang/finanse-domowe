/**
 * Trzeci plik serwera: odkłada zatwierdzone skany paragonów do folderów z rokiem i miesiącem dokumentu.
 * Panel nie może przenosić plików, których sam nie utworzył, więc w pliku mostu podaje tylko `skany: [{ id, data }]`.
 * Włączenie: apps-script/WDROZENIE.md, część 9. Nowe wdrożenie nie jest potrzebne.
 */
const FOLDER_SKANOW = 'Paragony do sprawdzenia';
const MIESIACE_SKANOW = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];

/** Raz, z edytora. Można uruchomić ponownie. */
function wlaczOdkladanieSkanow() {
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'odlozSkany'))
    ScriptApp.newTrigger('odlozSkany').timeBased().everyHours(1).create();
  console.log('Odkładanie skanów włączone. Teraz odłożone: ' + odlozSkany());
}

function odlozSkany() {
  const tresc = most_({ admin: true }).tresc, daty = new Map(((tresc && JSON.parse(tresc).skany) || []).map(s => [s.id, s.data]));
  let ile = 0;
  // Tylko pliki leżące wprost w głównym folderze: niczego innego na Dysku skrypt nie rusza.
  for (const f = DriveApp.searchFolders("title = '" + FOLDER_SKANOW + "' and 'me' in owners and trashed = false"); f.hasNext();) {
    const glowny = f.next(), pliki = [];
    for (const p = glowny.getFiles(); p.hasNext();) pliki.push(p.next());
    pliki.forEach(plik => {
      const [, rok, mies] = /^(20\d\d)-(0[1-9]|1[0-2])-\d\d$/.exec(daty.get(plik.getId())) || [];
      if (!rok) return;
      plik.moveTo(podfolder_(podfolder_(glowny, rok), mies + ' ' + MIESIACE_SKANOW[mies - 1]));
      ile++;
    });
  }
  return ile;
}

function podfolder_(folder, nazwa) {
  const f = folder.getFoldersByName(nazwa);
  return f.hasNext() ? f.next() : folder.createFolder(nazwa);
}
