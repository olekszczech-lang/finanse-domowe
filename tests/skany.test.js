import test from 'node:test';
import assert from 'node:assert/strict';
import { serwer } from './arkusz-na-niby.js';

const lista = l => { const k = [...l]; return { hasNext: () => k.length > 0, next: () => k.shift() }; };
const folder = nazwa => ({ nazwa, foldery: [], pliki: [], getFiles() { return lista(this.pliki); }, getFoldersByName(n) { return lista(this.foldery.filter(f => f.nazwa === n)); }, createFolder(n) { const f = folder(n); this.foldery.push(f); return f; } });
const wloz = (f, id) => f.pliki.push({ getId: () => id, getName: () => id, moveTo(cel) { if (id === 'cudzy') throw new Error('Brak dostępu'); f.pliki.splice(f.pliki.indexOf(this), 1); cel.pliki.push(this); } });
const drzewo = f => [...f.pliki.map(p => p.getId()), ...f.foldery.flatMap(x => drzewo(x).map(p => x.nazwa + '/' + p))].sort();

test('zatwierdzony paragon trafia do roku i miesiąca, wyciąg też do folderu banku, reszta zostaje', () => {
  const s = serwer(), glowny = folder('Paragony i wyciągi');
  for (const id of ['cudzy', 'a', 'b', 'c', 'okx', 'nowy', 'zla-data']) wloz(glowny, id);
  s.g.DriveApp.searchFolders = () => lista([glowny]);
  assert.equal(s.g.odlozSkany(), 0, 'bez pliku z panelu nic nie rusza');
  const skany = [{ id: 'cudzy', data: '2027-01-02' }, { id: 'a', data: '2027-01-02' }, { id: 'b', data: '2027-01-30' }, { id: 'c', data: '2026-12-31' }, { id: 'okx', data: '2027-01-02', krypto: true }, { id: 'zla-data', data: '../x' }, { id: 'spoza-folderu', data: '2027-01-01' }];
  s.dysk.push({ getDateCreated: () => 1, getBlob: () => ({ getDataAsString: () => JSON.stringify({ skany }) }) });
  for (const id of ['w1', 'w2', 'w-czeka']) wloz(glowny, id);
  s.wywolaj(s.tokeny.wlasciciel, 'zapisz', { zmiany: [['w1', 'Erste', 'zapisany'], ['w2', 'OKX', 'zapisany'], ['w-czeka', 'Erste', 'pominieta']].map(([id, bank, status]) => ({ tabela: 'WYCIAGI', id, pola: { bank, status, od: '2026-12-01', do: '2026-12-31' } })) });
  s.g.wlaczOdkladanieSkanow();
  s.g.wlaczOdkladanieSkanow();
  assert.deepEqual(drzewo(glowny), ['2026/12 grudzień/Erste/w1', '2026/12 grudzień/OKX/w2', '2026/12 grudzień/c', '2027/01 styczeń/a', '2027/01 styczeń/b', 'Dowody krypto/2027/01 styczeń/okx', 'cudzy', 'nowy', 'w-czeka', 'zla-data']);
  assert.equal(glowny.foldery.length, 3, 'nie powiela folderów');
  assert.equal(s.wyzwalacze.filter(t => t.getHandlerFunction() === 'odlozSkany').length, 1);
});
