import test from 'node:test';
import assert from 'node:assert/strict';
import { serwer } from './arkusz-na-niby.js';

const lista = l => { const k = [...l]; return { hasNext: () => k.length > 0, next: () => k.shift() }; };
const folder = (nazwa, rodzic) => ({ nazwa, rodzic, foldery: [], pliki: [], getId() { return this; }, getParents: () => lista(rodzic ? [rodzic] : []), getFiles() { return lista(this.pliki); }, getFoldersByName(n) { return lista(this.foldery.filter(f => f.nazwa === n)); }, createFolder(n) { const f = folder(n, this); this.foldery.push(f); return f; } });
const wloz = (f, id, nazwa = id) => { const p = { f, nazwa, ruchy: 0, getId: () => id, getName: () => p.nazwa, setName(n) { if (id === 'cudzy') throw new Error('Brak dostępu'); p.nazwa = n; p.ruchy++; }, getParents: () => lista([p.f]), moveTo(cel) { if (id === 'cudzy') throw new Error('Brak dostępu'); p.f.pliki.splice(p.f.pliki.indexOf(p), 1); cel.pliki.push(p); p.f = cel; p.ruchy++; } }; f.pliki.push(p); return p; };
const drzewo = f => [...f.pliki.map(p => p.getName()), ...f.foldery.flatMap(x => drzewo(x).map(p => x.nazwa + '/' + p))].sort();

test('paragony i faktury trafiają do podfolderów miesiąca, wyciąg do folderu banku, reszta zostaje', () => {
  const s = serwer(), glowny = folder('Paragony i wyciągi'), obcy = folder('Inny folder'), pliki = {};
  for (const [id, n] of [['cudzy'], ['a', 'IMG_1.JPG'], ['b', 'scan.pdf'], ['c'], ['okx', 'okx.jpg'], ['nowy'], ['zla-data']]) pliki[id] = wloz(glowny, id, n);
  pliki.obcy = wloz(obcy, 'obcy');
  s.g.DriveApp.searchFolders = () => lista([glowny]);
  s.g.DriveApp.getFileById = id => { if (!pliki[id]) throw new Error('Nie ma pliku'); return pliki[id]; };
  assert.equal(s.g.odlozSkany(), 0, 'bez pliku z panelu nic nie rusza');
  let skany = [{ id: 'cudzy', data: '2027-01-02', folder: 'Paragony', nazwa: 'x' }, { id: 'a', data: '2027-01-02', folder: 'Paragony', nazwa: 'brak FV Sklep 2027-01-02' }, { id: 'b', data: '2027-01-30', folder: 'Faktury', nazwa: 'FV Sklep 2027-01-30' }, { id: 'c', data: '2026-12-31' },
    { id: 'okx', data: '2027-01-02', folder: 'Paragony', nazwa: 'brak FV Kino 2027-01-02 OKX Pay' }, { id: 'zla-data', data: '../x' }, { id: 'obcy', data: '2027-01-01', folder: '../x', nazwa: 'y' }, { id: 'skasowany', data: '2027-01-01' }];
  s.dysk.push({ getDateCreated: () => 1, getBlob: () => ({ getDataAsString: () => JSON.stringify({ skany }) }) });
  for (const id of ['w1', 'w2', 'w-czeka']) wloz(glowny, id);
  s.wywolaj(s.tokeny.wlasciciel, 'zapisz', { zmiany: [['w1', 'Erste', 'zapisany'], ['w2', 'OKX', 'zapisany'], ['w-czeka', 'Erste', 'pominieta']].map(([id, bank, status]) => ({ tabela: 'WYCIAGI', id, pola: { bank, status, od: '2026-12-01', do: '2026-12-31' } })) });
  s.g.wlaczOdkladanieSkanow();
  s.g.wlaczOdkladanieSkanow();
  const reszta = ['2026/12 grudzień/Erste/w1', '2026/12 grudzień/OKX/w2', '2026/12 grudzień/c'], zostaje = ['cudzy', 'nowy', 'w-czeka', 'zla-data'];
  assert.deepEqual(drzewo(glowny), [...reszta, '2027/01 styczeń/Faktury/FV Sklep 2027-01-30.pdf', '2027/01 styczeń/Paragony/brak FV Kino 2027-01-02 OKX Pay.jpg', '2027/01 styczeń/Paragony/brak FV Sklep 2027-01-02.JPG', ...zostaje]);
  assert.deepEqual(drzewo(obcy), ['obcy'], 'pliku spoza głównego folderu nie rusza');
  assert.equal(glowny.foldery.length, 2, 'nie powiela folderów');
  assert.equal(s.wyzwalacze.filter(t => t.getHandlerFunction() === 'odlozSkany').length, 1);

  // Przyszła faktura, a właściciel kazał przygotować dowody krypto.
  const ruchy = pliki.b.ruchy;
  skany = skany.map(z => z.id === 'a' ? { ...z, folder: 'Faktury', nazwa: 'FV Sklep 2027-01-02' } : z.id === 'okx' ? { ...z, krypto: true } : z);
  assert.equal(s.g.odlozSkany(), 2);
  assert.equal(s.g.odlozSkany(), 0, 'bez zmian w panelu nic nie rusza');
  assert.equal(pliki.b.ruchy, ruchy);
  assert.deepEqual(drzewo(glowny), [...reszta, '2027/01 styczeń/Faktury/FV Sklep 2027-01-02.JPG', '2027/01 styczeń/Faktury/FV Sklep 2027-01-30.pdf', 'Dowody krypto/2027/01 styczeń/brak FV Kino 2027-01-02 OKX Pay.jpg', ...zostaje]);
});
