/**
 * Serwer aplikacji Finanse domowe. Skrypt jest przypięty do osobnego Arkusza Google.
 * Instrukcja wdrożenia: apps-script/WDROZENIE.md. Tokenów nie ma w kodzie: tworzy je przygotuj().
 *
 * Nowy moduł zwykle NIE wymaga zmiany tego pliku: tabela to karta Arkusza o nazwie z wielkich liter,
 * a brakujące karty i kolumny powstają przy pierwszym zapisie.
 * Kolumny konto_id i wlasciciel_id decydują o tym, co widzi druga osoba.
 */
const WLASCICIEL = 'osoba-1';
const PARTNER = 'osoba-2';
const STALE = ['id', 'rew', 'zmieniono', 'kto'];
const FOLDER_KOPII = 'Finanse domowe – kopie';

// ---------- uruchamiane ręcznie z edytora ----------

/** Pierwsze uruchomienie: tokeny i nocna kopia. Można uruchomić ponownie, tokeny zostają. */
function przygotuj() {
  [WLASCICIEL, PARTNER].forEach(o => { if (!wlasciwosci_().getProperty('TOKEN_' + o)) nowyToken_(o); });
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'nocnaKopia'))
    ScriptApp.newTrigger('nocnaKopia').timeBased().everyDays(1).atHour(3).create();
  sprawdz();
  pokazTokeny();
}
function pokazTokeny() {
  console.log('Token właściciela: ' + wlasciwosci_().getProperty('TOKEN_' + WLASCICIEL));
  console.log('Token drugiej osoby: ' + wlasciwosci_().getProperty('TOKEN_' + PARTNER));
}
/** Po zgubieniu telefonu: stary token przestaje działać od razu. */
function nowyTokenWlasciciela() { nowyToken_(WLASCICIEL); pokazTokeny(); }
function nowyTokenDrugiejOsoby() { nowyToken_(PARTNER); pokazTokeny(); }

/** Zapisuje trudne wartości do karty próbnej, odczytuje je i sprząta. */
function sprawdz() {
  const pola = { tekst: '=1+1', data: '2026-01-02', cyfry: '0012', apostrof: "'a", kwota: 1234, tak: true };
  const kto = { osoba_id: WLASCICIEL, admin: true };
  const w = zapisz_([{ tabela: 'PROBA', id: 'proba', pola: pola }], kto);
  const odczyt = karta_('PROBA').wiersze.filter(x => x.id === 'proba')[0];
  arkusz_().deleteSheet(arkusz_().getSheetByName('PROBA'));
  const zle = Object.keys(pola).filter(k => odczyt[k] !== pola[k]);
  if (w.bledy.length || zle.length) throw new Error('Próba zapisu nie powiodła się: ' + JSON.stringify([w.bledy, zle, odczyt]));
  console.log('Próba zapisu i odczytu: OK');
}

function nocnaKopia() {
  const foldery = DriveApp.getFoldersByName(FOLDER_KOPII);
  const folder = foldery.hasNext() ? foldery.next() : DriveApp.createFolder(FOLDER_KOPII);
  const nazwa = 'Finanse domowe ' + Utilities.formatDate(new Date(), 'Europe/Warsaw', 'yyyy-MM-dd');
  DriveApp.getFileById(arkusz_().getId()).makeCopy(nazwa, folder);
  const kopie = [];
  for (const p = folder.getFiles(); p.hasNext();) { const f = p.next(); if (/^Finanse domowe \d{4}-\d\d-\d\d$/.test(f.getName())) kopie.push(f); }
  kopie.sort((a, b) => b.getName() < a.getName() ? -1 : 1).slice(30).forEach(f => f.setTrashed(true));
}

// ---------- wejście z aplikacji ----------

function doGet() { return ContentService.createTextOutput('Serwer Finanse domowe działa. Ten adres wklej w aplikacji.'); }

function doPost(e) {
  let odp;
  try {
    const z = JSON.parse(e.postData.contents);
    const kto = ktoTo_(z.token);
    if (z.akcja === 'ping') odp = {};
    else if (z.akcja === 'pobierz') odp = pobierz_(Number(z.od) || 0, kto);
    else if (z.akcja === 'zapisz') odp = zapisz_(z.zmiany, kto);
    else throw new Error('Nieznana akcja.');
    odp.ok = true;
    odp.kto = kto;
  } catch (blad) {
    odp = { ok: false, blad: blad.message };
  }
  return ContentService.createTextOutput(JSON.stringify(odp)).setMimeType(ContentService.MimeType.JSON);
}

function ktoTo_(token) {
  const osoba = [WLASCICIEL, PARTNER].filter(o => token && token === wlasciwosci_().getProperty('TOKEN_' + o))[0];
  if (!osoba) throw new Error('Token nie pasuje. Sprawdź, czy jest wklejony w całości.');
  return { osoba_id: osoba, admin: osoba === WLASCICIEL };
}

function pobierz_(od, kto) {
  // Kursor czytamy przed kartami: zapis w trakcie pobierania trafi do następnego pobrania.
  const kursor = Number(wlasciwosci_().getProperty('REW')) || 0;
  const niewidoczne = niewidoczneKonta_(kto);
  const wiersze = [], ukryte = [];
  arkusz_().getSheets().map(s => s.getName()).filter(poprawnaTabela_).forEach(tabela => {
    karta_(tabela).wiersze.forEach(w => {
      if (!(w.rew > od)) return;
      if (!czyUkryty_(tabela, w, niewidoczne)) wiersze.push({ tabela: tabela, dane: w });
      else if (od) ukryte.push({ tabela: tabela, id: w.id });
    });
  });
  return { wiersze: wiersze, ukryte: ukryte, kursor: kursor, zakres: niewidoczne.sort().join() };
}

/** zmiany: [{ tabela, id, pola }]. Łączy same zmienione pola, więc dwie osoby nie nadpiszą sobie całego wpisu. */
function zapisz_(zmiany, kto) {
  if (!Array.isArray(zmiany) || zmiany.length > 200) throw new Error('Nieprawidłowa paczka zmian.');
  const blokada = LockService.getScriptLock();
  blokada.waitLock(30000);
  try {
    const rew = (Number(wlasciwosci_().getProperty('REW')) || 0) + 1;
    const czas = new Date().toISOString();
    const niewidoczne = niewidoczneKonta_(kto);
    const karty = {}, bledy = [], log = [];
    zmiany.forEach(z => {
      const powod = bladZmiany_(z);
      if (powod) { bledy.push({ tabela: z && z.tabela, id: z && z.id, blad: powod }); return; }
      const k = karty[z.tabela] = karty[z.tabela] || karta_(z.tabela);
      const byl = k.poId[z.id];
      const odmowa = brakPrawa_(z, byl, kto, niewidoczne);
      if (odmowa) { bledy.push({ tabela: z.tabela, id: z.id, blad: odmowa }); return; }
      const w = byl || (k.poId[z.id] = { id: z.id });
      if (!byl) k.wiersze.push(w);
      const przed = {};
      Object.keys(z.pola).forEach(p => {
        if (k.naglowki.indexOf(p) < 0) k.naglowki.push(p);
        przed[p] = w[p] === undefined ? null : w[p];
        w[p] = z.pola[p];
      });
      w.rew = rew; w.zmieniono = czas; w.kto = kto.osoba_id;
      k.zmienione[z.id] = true;
      log.push([czas, kto.osoba_id, z.tabela, z.id, JSON.stringify(przed), JSON.stringify(z.pola)]);
    });
    if (log.length) {
      Object.keys(karty).forEach(t => zapiszKarte_(karty[t]));
      dopiszLog_(log);
      SpreadsheetApp.flush();
      wlasciwosci_().setProperty('REW', String(rew)); // dopiero gdy wiersze są w Arkuszu
    }
    return { bledy: bledy };
  } finally { blokada.releaseLock(); }
}

// ---------- uprawnienia ----------

/** Druga osoba nie widzi kont właściciela, chyba że włączył to w Ustawieniach. */
function niewidoczneKonta_(kto) {
  if (kto.admin) return [];
  const zgoda = karta_('USTAWIENIA').poId['partner_widzi_wszystko'];
  if (zgoda && zgoda.wartosc === 'true') return [];
  return karta_('KONTA').wiersze.filter(k => k.wlasciciel_id === WLASCICIEL).map(k => k.id);
}
function czyUkryty_(tabela, w, niewidoczne) {
  return niewidoczne.indexOf(tabela === 'KONTA' ? w.id : w.konto_id) >= 0;
}
function brakPrawa_(z, byl, kto, niewidoczne) {
  if (kto.admin) return '';
  if (z.tabela === 'OSOBY') return 'Osoby zmienia właściciel aplikacji.';
  if (z.tabela === 'USTAWIENIA' && !z.id.endsWith(':' + kto.osoba_id)) return 'To ustawienie zmienia właściciel aplikacji.';
  if (z.tabela === 'KONTA' && z.pola.wlasciciel_id === WLASCICIEL) return 'Konto właściciela może dodać tylko właściciel.';
  if ((byl && czyUkryty_(z.tabela, byl, niewidoczne)) || niewidoczne.indexOf(z.pola.konto_id) >= 0) return 'Brak dostępu do tego konta.';
  return '';
}

// ---------- Arkusz ----------

function poprawnaTabela_(n) { return typeof n === 'string' && /^[A-Z][A-Z_]{1,30}$/.test(n) && n !== 'LOG'; }

function bladZmiany_(z) {
  if (!z || !poprawnaTabela_(z.tabela)) return 'Nieprawidłowa tabela.';
  if (typeof z.id !== 'string' || !/^[\w:.-]{1,80}$/.test(z.id)) return 'Nieprawidłowe id.';
  if (!z.pola || typeof z.pola !== 'object') return 'Brak pól.';
  const zle = Object.keys(z.pola).filter(p => {
    const v = z.pola[p];
    if (p === 'id') return v !== z.id;
    if (!/^[a-z][a-z0-9_]{0,40}$/.test(p) || STALE.indexOf(p) >= 0) return true;
    if (/^kwota/.test(p) && v !== null) return !(Number.isSafeInteger(v) && v >= 0);
    if (/^saldo/.test(p) && v !== null) return !Number.isSafeInteger(v);
    return !(v === null || typeof v === 'boolean' || (typeof v === 'number' && isFinite(v)) || (typeof v === 'string' && v.length < 49000));
  });
  return zle.length ? 'Nieprawidłowe pole: ' + zle.join(', ') : '';
}

function karta_(tabela) {
  const s = arkusz_().getSheetByName(tabela);
  const dane = s ? s.getDataRange().getValues() : [];
  const naglowki = dane.length && dane[0][0] === 'id' ? dane[0].slice() : STALE.slice();
  const wiersze = [], poId = {};
  dane.slice(1).forEach((r, i) => {
    if (r[0] === '') return;
    const w = {};
    naglowki.forEach((n, j) => { if (r[j] !== '') w[n] = r[j]; });
    Object.defineProperty(w, 'nr', { value: i + 2 }); // poza JSON
    wiersze.push(w);
    poId[w.id] = w;
  });
  return { tabela: tabela, naglowki: naglowki, wiersze: wiersze, poId: poId, zmienione: {}, wysokosc: Math.max(dane.length, 1) };
}

function zapiszKarte_(k) {
  if (!Object.keys(k.zmienione).length) return;
  const s = arkusz_().getSheetByName(k.tabela) || arkusz_().insertSheet(k.tabela);
  const komorki = w => k.naglowki.map(n => doKomorki_(w[n]));
  const nowe = k.wiersze.filter(w => !w.nr);
  zmiesc_(s, k.wysokosc + nowe.length, k.naglowki.length);
  s.getRange(1, 1, 1, k.naglowki.length).setValues([k.naglowki]);
  s.setFrozenRows(1);
  k.wiersze.filter(w => w.nr && k.zmienione[w.id]).forEach(w => s.getRange(w.nr, 1, 1, k.naglowki.length).setValues([komorki(w)]));
  if (nowe.length) s.getRange(k.wysokosc + 1, 1, nowe.length, k.naglowki.length).setValues(nowe.map(komorki));
}

function dopiszLog_(wpisy) {
  const s = arkusz_().getSheetByName('LOG') || arkusz_().insertSheet('LOG');
  if (!s.getLastRow()) s.getRange(1, 1, 1, 6).setValues([['czas', 'kto', 'tabela', 'id', 'przed', 'po']]);
  const od = s.getLastRow() + 1;
  zmiesc_(s, od + wpisy.length - 1, 6);
  s.getRange(od, 1, wpisy.length, 6).setValues(wpisy.map(w => w.map(v => doKomorki_(v.slice(0, 49000)))));
}

function zmiesc_(s, wierszy, kolumn) {
  if (s.getMaxRows() < wierszy) s.insertRowsAfter(s.getMaxRows(), wierszy - s.getMaxRows());
  if (s.getMaxColumns() < kolumn) s.insertColumnsAfter(s.getMaxColumns(), kolumn - s.getMaxColumns());
}

/** Apostrof mówi Arkuszowi „to tekst”: bez niego data stałaby się datą, a „=…” formułą. */
function doKomorki_(v) {
  if (v === null || v === undefined) return '';
  return typeof v === 'string' && v !== '' ? "'" + v : v;
}

function arkusz_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function wlasciwosci_() { return PropertiesService.getScriptProperties(); }
function nowyToken_(osoba) { wlasciwosci_().setProperty('TOKEN_' + osoba, (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '')); }
