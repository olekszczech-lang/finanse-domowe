// Namiastka usług Google, żeby prawdziwy Kod.gs dało się uruchomić w testach.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';

class Karta {
  constructor(nazwa) { this.nazwa = nazwa; this.k = [['']]; this.maxW = 1000; this.maxK = 26; }
  getName() { return this.nazwa; }
  getMaxRows() { return this.maxW; }
  getMaxColumns() { return this.maxK; }
  insertRowsAfter(_, n) { this.maxW += n; }
  insertColumnsAfter(_, n) { this.maxK += n; }
  setFrozenRows() {}
  getLastRow() { let n = this.k.length; while (n && this.k[n - 1].every(v => v === '')) n--; return n; }
  getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(...this.k.map(r => r.length))); }
  getRange(w, k, ile, kol) {
    if (w + ile - 1 > this.maxW || k + kol - 1 > this.maxK) throw new Error('Zakres poza arkuszem');
    return {
      getValues: () => Array.from({ length: ile }, (_, i) => Array.from({ length: kol }, (_, j) => this.k[w - 1 + i]?.[k - 1 + j] ?? '')),
      setValues: dane => {
        if (dane.length !== ile || dane.some(r => r.length !== kol)) throw new Error('Zły rozmiar danych');
        dane.forEach((r, i) => { const rzad = this.k[w - 1 + i] ||= []; r.forEach((v, j) => { rzad[k - 1 + j] = komorka(v); }); });
        for (let i = 0; i < this.k.length; i++) this.k[i] ||= [''];
      },
    };
  }
}
// Arkusz sam zamienia tekst: formuły, daty i liczby. Apostrof to wyłącza.
function komorka(v) {
  if (typeof v !== 'string') return v;
  if (v.startsWith("'")) return v.slice(1);
  if (v.startsWith('=')) return '#FORMULA';
  if (/^\d{4}-\d\d-\d\d/.test(v)) return new Date(v);
  if (/^-?\d+$/.test(v)) return Number(v);
  return v;
}

export function serwer() {
  const karty = [], wlasc = new Map(), log = [], wyzwalacze = [], telegram = { nowe: [], wyslane: [] }, dysk = [], siec = { odpowiedz: null };
  const wyjscie = t => ({ t, setMimeType() { return this; } });
  const ss = {
    getSheets: () => karty,
    getSheetByName: n => karty.find(k => k.nazwa === n) || null,
    insertSheet: n => { const k = new Karta(n); karty.push(k); return k; },
    deleteSheet: k => karty.splice(karty.indexOf(k), 1),
  };
  // siec.odpowiedz(url, opcje) zwraca treść albo { kod } zamiast prawdziwego internetu.
  const odpowiedz = (url, o) => { const t = siec.odpowiedz(url, o); return { getResponseCode: () => t.kod || 200, getContentText: () => JSON.stringify(t) }; };
  const g = vm.createContext({
    console: { log: t => log.push(t) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => wlasc.get(k) ?? null, setProperty: (k, v) => wlasc.set(k, v), getProperties: () => Object.fromEntries(wlasc) }) },
    DriveApp: { searchFiles: () => { const l = dysk.filter(f => !f.kosz); return { hasNext: () => l.length > 0, next: () => l.shift() }; } },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { AuthMode: { FULL: 'FULL' }, requireAllScopes: () => { if (siec.brakZgody) throw new Error('Brak zgody'); }, getProjectTriggers: () => wyzwalacze, newTrigger: f => ({ getHandlerFunction: () => f, timeBased() { return this; }, everyDays() { return this; }, everyMinutes() { return this; }, everyHours() { return this; }, atHour() { return this; }, inTimezone() { return this; }, create() { wyzwalacze.push(this); } }) },
    UrlFetchApp: {
      fetch: (url, o) => {
        if (!url.startsWith('https://api.telegram.org/')) return odpowiedz(url, o);
        if (url.endsWith('/sendMessage')) telegram.wyslane.push(JSON.parse(o.payload));
        return { getContentText: () => JSON.stringify({ ok: true, result: url.endsWith('/getUpdates') ? telegram.nowe : {} }) };
      },
      fetchAll: l => l.map(o => odpowiedz(o.url, o)),
    },
    ContentService: { createTextOutput: wyjscie, MimeType: { JSON: 'json' } },
    Utilities: {
      getUuid: () => crypto.randomUUID(), sleep() {}, base64Encode: b => b.toString('base64'), base64Decode: t => Buffer.from(t, 'base64'), newBlob: (bajty, typ, nazwa) => ({ bajty, typ, nazwa }),
      computeHmacSha256Signature: (t, k) => createHmac('sha256', k).update(t).digest(),
      formatDate: (d, strefa) => new Intl.DateTimeFormat('sv-SE', { timeZone: strefa }).format(d),
    },
  });
  for (const p of ['Kod.gs', 'Krypto.gs', 'Skany.gs']) vm.runInContext(readFileSync(new URL('../apps-script/' + p, import.meta.url), 'utf8'), g);
  g.przygotuj();
  const surowo = tresc => g.doPost({ postData: { contents: tresc } }).t;
  return {
    log, ss, surowo, g, wlasc, telegram, wyzwalacze, dysk, siec,
    tokeny: { wlasciciel: wlasc.get('TOKEN_osoba-1'), partner: wlasc.get('TOKEN_osoba-2') },
    wywolaj: (token, akcja, dane = {}) => JSON.parse(surowo(JSON.stringify({ token, akcja, ...dane }))),
  };
}
