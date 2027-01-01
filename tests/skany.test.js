import test from 'node:test';
import assert from 'node:assert/strict';
import { serwer } from './arkusz-na-niby.js';

const lista = l => { const k = [...l]; return { hasNext: () => k.length > 0, next: () => k.shift() }; };
const folder = nazwa => ({ nazwa, foldery: [], pliki: [], getFiles() { return lista(this.pliki); }, getFoldersByName(n) { return lista(this.foldery.filter(f => f.nazwa === n)); }, createFolder(n) { const f = folder(n); this.foldery.push(f); return f; } });
const wloz = (f, id) => f.pliki.push({ getId: () => id, moveTo(cel) { f.pliki.splice(f.pliki.indexOf(this), 1); cel.pliki.push(this); } });
const drzewo = f => [...f.pliki.map(p => p.getId()), ...f.foldery.flatMap(x => drzewo(x).map(p => x.nazwa + '/' + p))].sort();

test('zatwierdzony skan trafia do roku i miesiąca z dokumentu, reszta zostaje', () => {
  const s = serwer(), glowny = folder('Paragony do sprawdzenia');
  for (const id of ['a', 'b', 'c', 'nowy', 'zla-data']) wloz(glowny, id);
  s.g.DriveApp.searchFolders = () => lista([glowny]);
  assert.equal(s.g.odlozSkany(), 0, 'bez pliku z panelu nic nie rusza');
  const skany = [{ id: 'a', data: '2027-01-02' }, { id: 'b', data: '2027-01-30' }, { id: 'c', data: '2026-12-31' }, { id: 'zla-data', data: '../x' }, { id: 'spoza-folderu', data: '2027-01-01' }];
  s.dysk.push({ getDateCreated: () => 1, getBlob: () => ({ getDataAsString: () => JSON.stringify({ skany }) }) });
  s.g.wlaczOdkladanieSkanow();
  s.g.wlaczOdkladanieSkanow();
  assert.deepEqual(drzewo(glowny), ['2026/12 grudzień/c', '2027/01 styczeń/a', '2027/01 styczeń/b', 'nowy', 'zla-data']);
  assert.equal(glowny.foldery.length, 2, 'nie powiela folderów');
  assert.equal(s.wyzwalacze.filter(t => t.getHandlerFunction() === 'odlozSkany').length, 1);
});
