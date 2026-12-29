import { wiersze, kontaAktywne, znajdz, zapisz, zapiszUstawienie, saldoKonta, razem, kursy, kto } from '../dane.js';
import { polaczenie, wywolaj } from '../api.js';
import { grosze, kwotaTxt } from '../pieniadze.js';
import { esc, dzien, komunikat, przycisk, wybor, przelacznik } from '../util.js';
import { ikona } from '../ikony.js';
import { KOLORY, kropka, subkonta, wciecie, razemZSubkontem } from './wpisy.js';
import { kontoOkx } from './krypto.js';
import { wydziel } from '../subkonta.js';

let otwarte = null, dodawanie = false;

const nazwaOsoby = id => id === 'wspolne' ? 'Wspólne' : id === kto.osoba_id ? 'Twoje' : znajdz('OSOBY', id)?.nazwa || (id === 'osoba-1' ? 'Właściciel' : 'Druga osoba');
function wlasciciele() {
  const osoby = wiersze('OSOBY').filter(o => o.rola === 'domownik' || o.rola === 'dziecko').map(o => o.id);
  const idy = new Set([kto.osoba_id, 'wspolne', 'osoba-1', 'osoba-2', ...osoby]);
  if (!kto.admin) idy.delete('osoba-1'); // serwer i tak by to odrzucił
  return [...idy].map(id => [id, nazwaOsoby(id)]);
}

function konto(k) {
  const on = otwarte === k.id, w = k.waluta || 'PLN';
  const opis = nazwaOsoby(k.wlasciciel_id) + (k.oszczednosci ? ', oszczędności' : '') + (k.do_wydania ? '' : ', poza kwotą do wydania'), razem = razemZSubkontem(k);
  const mozna = kto.admin && !k.ukryte && !k.nadrzedne_id && !k.splata_z && !subkonta(k).length && znajdz('OSOBY', k.wlasciciel_id)?.rola !== 'dziecko';
  return `<div class="pozycja${wciecie(k)}"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(k.id)}">
    <span class="opis"><b>${kropka(k)}${esc(k.nazwa)}</b><small>${esc(opis)}${razem && '. ' + razem}</small></span><strong>${kwotaTxt(saldoKonta(k), w)}</strong>${ikona('dol', 20)}</button>
  ${on ? `<div class="szczegoly">
    <form data-akcja="nazwa" data-id="${esc(k.id)}"><label for="kn">Nazwa</label><div class="obok"><input id="kn" name="nazwa" maxlength="60" required value="${esc(k.nazwa)}"><button class="ciemny">Zmień</button></div></form>
    <form data-akcja="popraw" data-id="${esc(k.id)}"><label for="ks">Saldo się nie zgadza?</label><div class="obok"><input id="ks" name="saldo" inputmode="decimal" autocomplete="off" placeholder="Prawdziwe saldo" required><button class="ciemny">Popraw saldo</button></div></form>
    ${k.splata_z ? '<small>Zakupy na tym koncie to dług. Od „bezpiecznie do wydania” odejmują się jego spłaty z Planowanych.</small>' : przelacznik('Licz do „bezpiecznie do wydania”', k.do_wydania, { akcja: 'przelacz', id: k.id, pole: 'do_wydania' }) + przelacznik('Konto oszczędnościowe, poza sumą w Planowanych', k.oszczednosci, { akcja: 'przelacz', id: k.id, pole: 'oszczednosci' })}
    ${mozna ? `<form data-akcja="subkonto" data-id="${esc(k.id)}"><label for="kp">Wydziel subkonto</label><div class="obok"><input id="kp" name="subkonto" maxlength="30" required placeholder="np. Pay" aria-describedby="kp-opis"><button class="ciemny">Wydziel</button></div>
      <small id="kp-opis">Dotychczasowe wpisy i saldo przejdą do subkonta. ${esc(k.nazwa)} zostanie kontem głównym z saldem 0, a operacje krypto zostaną przy nim.</small></form>` : ''}
    <span class="etykieta">Kolor</span><div class="kolory" role="group" aria-label="Kolor konta">${[['', 'Automatyczny'], ...Object.entries(KOLORY)].map(([w, n]) => `<button type="button" class="kol-${w || 'brak'}" aria-pressed="${(k.kolor || '') === w}" aria-label="${n}" title="${n}" data-akcja="kolor" data-id="${esc(k.id)}" data-wartosc="${w}">${(k.kolor || '') === w ? ikona('ptaszek', 20) : w ? '' : 'A'}</button>`).join('')}</div>
    <span class="etykieta">Czyje konto</span>${wybor(wlasciciele(), k.wlasciciel_id, { akcja: 'wlasciciel', id: k.id }, 'Czyje konto')}
    ${przelacznik('Ukryj konto, którego już nie używasz', k.ukryte, { akcja: 'przelacz', id: k.id, pole: 'ukryte' })}
  </div>` : ''}</div>`;
}

/** Raz dziennie średnie kursy NBP dla walut kont. Zapisuje właściciel, a druga osoba dostaje je z Arkusza. Bez odpowiedzi zostają poprzednie. */
export async function odswiezKursy() {
  const waluty = [...new Set(wiersze('KONTA').map(k => k.waluta || 'PLN'))].filter(w => w !== 'PLN'), k = kursy();
  if (!kto.admin || !polaczenie() || !waluty.length || (k.data === dzien() && waluty.every(w => k[w]))) return;
  try {
    const nowe = { data: dzien() };
    for (const w of waluty) nowe[w] = (await wywolaj('krypto', { co: 'kurs', waluta: w, data: dzien() })).kurs;
    await zapiszUstawienie('kursy', nowe);
  } catch { /* brak internetu albo starszy serwer: ekran Konta mówi, czego nie ma w sumie */ }
}

export const ekran = {
  tytul: 'Konta',
  render() {
    const aktywne = kontaAktywne(), ukryte = wiersze('KONTA').filter(k => k.ukryte);
    const obce = [...new Set(aktywne.map(k => k.waluta || 'PLN'))].filter(w => w !== 'PLN'), kurs = kursy(), bez = obce.filter(w => !kurs[w]);
    const opis = [obce.length > bez.length && 'Kurs NBP: ' + obce.filter(w => kurs[w]).map(w => `${w} ${kurs[w].toLocaleString('pl-PL', { minimumFractionDigits: 4 })}`).join(', ') + '.', bez.length && `Bez kont w ${bez.join(' i ')}, bo nie ma jeszcze kursu.`].filter(Boolean).join(' ');
    return `<div class="duza"><span class="etykieta">Razem na kontach</span><strong>${kwotaTxt(razem())}</strong>${opis ? `<small>${esc(opis)}</small>` : ''}</div>
    <section class="karta lista">${aktywne.map(konto).join('') || '<p class="pusto">Nie masz jeszcze kont. Dodaj pierwsze albo wczytaj plik startowy w <a href="#ustawienia">Ustawieniach</a>.</p>'}</section>
    ${dodawanie ? `<form class="karta waska" data-akcja="dodaj"><h2>Nowe konto</h2>
      <label for="nn">Nazwa</label><input id="nn" name="nowa_nazwa" maxlength="60" required placeholder="np. OKX">
      <label for="ns">Saldo na dziś</label><input id="ns" name="nowe_saldo" inputmode="decimal" autocomplete="off" placeholder="0,00">
      <label for="nw">Waluta</label><select id="nw" name="nowa_waluta"><option>PLN</option><option>EUR</option><option>USD</option></select>
      <div class="obok"><button class="glowny">Zapisz konto</button>${przycisk('Anuluj', { akcja: 'dodawanie' })}</div></form>`
    : przycisk('Dodaj konto', { akcja: 'dodawanie' }, 'glowny')}
    ${ukryte.length ? `<h2>Ukryte</h2><section class="karta lista">${ukryte.map(konto).join('')}</section>` : ''}`;
  },
  akcje: {
    otworz(el) { otwarte = otwarte === el.dataset.id ? null : el.dataset.id; },
    dodawanie() { dodawanie = !dodawanie; },
    async dodaj(form) {
      const nazwa = form.nowa_nazwa.value.trim(), saldo = grosze(form.nowe_saldo.value || '0');
      if (!nazwa) throw new Error('Podaj nazwę konta.');
      if (saldo === null) throw new Error('Nie rozumiem kwoty. Wpisz ją na przykład tak: 1250,50.');
      // Saldo z wczoraj, żeby dzisiejsze wydatki dodane za chwilę już je zmniejszały.
      const pola = { nazwa, waluta: form.nowa_waluta.value, saldo_startowe: saldo, data_salda: dzien(-1), wlasciciel_id: kto.osoba_id, do_wydania: true, ukryte: false, kolejnosc: wiersze('KONTA').length };
      const { cofnij } = await zapisz([{ tabela: 'KONTA', pola, gdyCofniete: { ukryte: true } }]);
      form.reset();
      dodawanie = false;
      odswiezKursy();
      komunikat('Dodano konto ' + nazwa, cofnij);
    },
    async nazwa(form) {
      const nazwa = form.nazwa.value.trim();
      if (!nazwa) throw new Error('Podaj nazwę konta.');
      const { cofnij } = await zapisz([{ tabela: 'KONTA', id: form.dataset.id, pola: { nazwa } }]);
      komunikat('Nazwa zmieniona na ' + nazwa, cofnij);
    },
    async subkonto(form) {
      const k = znajdz('KONTA', form.dataset.id), nazwa = form.subkonto.value.trim(), id = crypto.randomUUID();
      if (!nazwa) throw new Error('Podaj nazwę subkonta.');
      const zmiany = wydziel(k, nazwa, { id, dzis: dzien(-1), operacje: wiersze('KRYPTO_OPERACJE') });
      if (kontoOkx() === k.id) zmiany.push({ tabela: 'USTAWIENIA', id: 'krypto_konto_okx', pola: { wartosc: JSON.stringify(id) }, gdyCofniete: { wartosc: '""' } });
      const { cofnij } = await zapisz(zmiany);
      komunikat(`Wydzielono ${k.nazwa} ${nazwa}`, cofnij);
    },
    async popraw(form) {
      const k = znajdz('KONTA', form.dataset.id), cel = grosze(form.saldo.value);
      if (cel === null) throw new Error('Nie rozumiem kwoty. Wpisz ją na przykład tak: 1250,50.');
      const { cofnij } = await zapisz([{ tabela: 'KONTA', id: k.id, pola: { saldo_startowe: (k.saldo_startowe || 0) + cel - saldoKonta(k) } }]);
      form.reset();
      komunikat(`Saldo ${k.nazwa} poprawione na ${kwotaTxt(cel, k.waluta)}`, cofnij);
    },
    async przelacz(el) {
      const { id, pole } = el.dataset, wlacz = !znajdz('KONTA', id)[pole];
      // Oszczędności nie są też pieniędzmi do wydania.
      await zapisz([{ tabela: 'KONTA', id, pola: { [pole]: wlacz, ...(pole === 'oszczednosci' && wlacz ? { do_wydania: false } : {}) } }]);
    },
    async kolor(el) { await zapisz([{ tabela: 'KONTA', id: el.dataset.id, pola: { kolor: el.dataset.wartosc || null } }]); },
    async wlasciciel(el) { await zapisz([{ tabela: 'KONTA', id: el.dataset.id, pola: { wlasciciel_id: el.dataset.wartosc } }]); },
  },
};
