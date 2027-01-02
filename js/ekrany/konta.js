import { wiersze, kontaAktywne, znajdz, zapisz, zapiszUstawienie, saldoKonta, razem, kursy, kto } from '../dane.js';
import { polaczenie, wywolaj } from '../api.js';
import { grosze, kwotaTxt } from '../pieniadze.js';
import { esc, dzien, komunikat, przycisk, wybor, przelacznik } from '../util.js';
import { ikona } from '../ikony.js';
import { KOLORY, dodajWpisy, kropka, subkonta, wciecie, razemZSubkontem } from './wpisy.js';
import { kontoOkx, kontoPay } from './okx.js';
import { wydziel, noweSubkonto } from '../subkonta.js';
import { HORYZONTY } from '../okx.js';
import { rodzajKonta, zmianaRodzaju } from '../oszczednosci.js';
import { korektaSalda } from '../transakcje.js';

let otwarte = null, dodawanie = false;

const nazwaOsoby = id => id === 'wspolne' ? 'Wspólne' : id === kto.osoba_id ? 'Twoje' : znajdz('OSOBY', id)?.nazwa || (id === 'osoba-1' ? 'Właściciel' : 'Druga osoba');
function wlasciciele() {
  const osoby = wiersze('OSOBY').filter(o => o.rola === 'domownik' || o.rola === 'dziecko').map(o => o.id);
  const idy = new Set([kto.osoba_id, 'wspolne', 'osoba-1', 'osoba-2', ...osoby]);
  if (!kto.admin) idy.delete('osoba-1'); // serwer i tak by to odrzucił
  return [...idy].map(id => [id, nazwaOsoby(id)]);
}

const opcjeRodzaju = wybrany => Object.entries(HORYZONTY).map(([h, n]) => `<option value="${h}"${h === wybrany ? ' selected' : ''}>${n}</option>`).join('');

function konto(k) {
  const on = otwarte === k.id, w = k.waluta || 'PLN';
  const opis = nazwaOsoby(k.wlasciciel_id) + (k.oszczednosci ? ', ' + (HORYZONTY[rodzajKonta(k)]?.toLowerCase() || 'oszczędności bez terminu') : '') + (k.do_wydania ? '' : ', poza kwotą do wydania'), razem = razemZSubkontem(k);
  const dziecka = znajdz('OSOBY', k.wlasciciel_id)?.rola === 'dziecko', okx = [kontoOkx(), kontoPay()?.id].includes(k.id), rodzaj = rodzajKonta(k);
  const mozna = kto.admin && !k.ukryte && !k.nadrzedne_id && !k.splata_z && !(okx && subkonta(k).length) && !dziecka;
  return `<div class="pozycja${wciecie(k)}"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(k.id)}">
    <span class="opis"><b>${kropka(k)}${esc(k.nazwa)}</b><small>${esc(opis)}${razem && '. ' + razem}</small></span><strong>${kwotaTxt(saldoKonta(k), w)}</strong>${ikona('dol', 20)}</button>
  ${on ? `<div class="szczegoly">
    <form data-akcja="nazwa" data-id="${esc(k.id)}"><label for="kn">Nazwa</label><div class="obok"><input id="kn" name="nazwa" maxlength="60" required value="${esc(k.nazwa)}"><button class="ciemny">Zmień</button></div></form>
    <form data-akcja="popraw" data-id="${esc(k.id)}"><label for="ks">Saldo się nie zgadza?</label><div class="obok"><input id="ks" name="saldo" inputmode="decimal" autocomplete="off" placeholder="Prawdziwe saldo" required><button class="ciemny">Popraw saldo</button></div></form>
    ${k.splata_z ? '<small>Zakupy na tym koncie to dług. Od „bezpiecznie do wydania” odejmują się jego spłaty z Planowanych.</small>' : przelacznik('Licz do „bezpiecznie do wydania”', k.do_wydania, { akcja: 'przelacz', id: k.id, pole: 'do_wydania' }) + (okx ? przelacznik('Konto oszczędnościowe, poza sumą w Planowanych', k.oszczednosci, { akcja: 'przelacz', id: k.id, pole: 'oszczednosci' }) + '<small>Termin monet i części OKX Pay wybierasz w Oszczędnościach, w „Przesuń środki”.</small>' : '')}
    ${k.splata_z || okx || dziecka ? '' : `<label for="kr">Rodzaj konta</label><select id="kr" data-zmiana="rodzajKonta" data-id="${esc(k.id)}">${rodzaj ? '' : '<option value="">Oszczędności, wybierz termin</option>'}${opcjeRodzaju(rodzaj)}</select><small>Konto z terminem jest w Oszczędnościach, a nie w „Masz teraz”. Możesz to zmienić w każdej chwili.</small>`}
    ${mozna ? `<form data-akcja="subkonto" data-id="${esc(k.id)}"><label for="kp">Nowe subkonto</label><input id="kp" name="subkonto" maxlength="30" required placeholder="${okx ? 'np. Pay' : 'np. krótki termin'}" aria-describedby="kp-opis">
      ${okx ? '' : `<label for="kpr">Rodzaj subkonta</label><select id="kpr" name="subkonto_rodzaj">${opcjeRodzaju('krotko')}${subkonta(k).length ? '' : '<option value="wydziel">Dotychczasowe wpisy i saldo</option>'}</select>`}
      <div class="obok"><button class="ciemny">Dodaj subkonto</button></div>
      <small id="kp-opis">${okx ? `Dotychczasowe wpisy i saldo przejdą do subkonta. ${esc(k.nazwa)} zostanie kontem głównym z saldem 0, a operacje krypto zostaną przy nim.` : `Subkonto zacznie od zera, a ${esc(k.nazwa)} zachowa saldo i wpisy. Pieniądze przeniesiesz przelewem.${subkonta(k).length ? '' : ' Przy „Dotychczasowe wpisy i saldo” jest odwrotnie.'}`}</small></form>` : ''}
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
      <label for="nr">Rodzaj</label><select id="nr" name="nowy_rodzaj">${opcjeRodzaju('biezace')}</select>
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
      const pola = { nazwa, waluta: form.nowa_waluta.value, saldo_startowe: saldo, data_salda: dzien(-1), wlasciciel_id: kto.osoba_id, do_wydania: true, ...zmianaRodzaju({}, form.nowy_rodzaj.value), ukryte: false, kolejnosc: wiersze('KONTA').length };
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
      const rodzaj = form.subkonto_rodzaj?.value || 'wydziel';
      if (rodzaj !== 'wydziel') {
        const { cofnij } = await zapisz([noweSubkonto(k, nazwa, { dzis: dzien(-1), ile: subkonta(k).length, pola: { do_wydania: rodzaj === 'biezace', ...zmianaRodzaju({}, rodzaj) } })]);
        form.reset();
        return komunikat(`Dodano ${k.nazwa} ${nazwa}`, cofnij);
      }
      const zmiany = wydziel(k, nazwa, { id, dzis: dzien(-1), operacje: wiersze('KRYPTO_OPERACJE') });
      if (kontoOkx() === k.id) zmiany.push({ tabela: 'USTAWIENIA', id: 'krypto_konto_okx', pola: { wartosc: JSON.stringify(id) }, gdyCofniete: { wartosc: '""' } });
      const { cofnij } = await zapisz(zmiany);
      komunikat(`Wydzielono ${k.nazwa} ${nazwa}`, cofnij);
    },
    async popraw(form) {
      const k = znajdz('KONTA', form.dataset.id), cel = grosze(form.saldo.value);
      if (cel === null) throw new Error('Nie rozumiem kwoty. Wpisz ją na przykład tak: 1250,50.');
      const roznica = cel - saldoKonta(k), tresc = `Saldo ${k.nazwa} poprawione na ${kwotaTxt(cel, k.waluta)}`;
      form.reset();
      if (!roznica) return komunikat('Saldo już się zgadza');
      if (!k.data_salda || k.data_salda < dzien()) return dodajWpisy([korektaSalda(k.id, roznica, dzien())], [], `${tresc}. Dodano wpis „Korekta salda”`);
      // Dzisiejszy wpis nie zmieniłby salda, które jest podane na dziś albo później.
      const { cofnij } = await zapisz([{ tabela: 'KONTA', id: k.id, pola: { saldo_startowe: (k.saldo_startowe || 0) + roznica } }]);
      komunikat(tresc, cofnij);
    },
    async przelacz(el) {
      const { id, pole } = el.dataset, wlacz = !znajdz('KONTA', id)[pole];
      // Oszczędności nie są też pieniędzmi do wydania.
      await zapisz([{ tabela: 'KONTA', id, pola: { [pole]: wlacz, ...(pole === 'oszczednosci' && wlacz ? { do_wydania: false } : {}) } }]);
    },
    async rodzajKonta(el) {
      const k = znajdz('KONTA', el.dataset.id);
      if (!el.value) return;
      const pola = zmianaRodzaju(k, el.value), { cofnij } = await zapisz([{ tabela: 'KONTA', id: k.id, pola }]);
      komunikat(`${k.nazwa}: ${HORYZONTY[el.value].toLowerCase()}${'do_wydania' in pola ? pola.do_wydania ? ', wlicza się do „bezpiecznie do wydania”' : ', poza „bezpiecznie do wydania”' : ''}`, cofnij);
    },
    async kolor(el) { await zapisz([{ tabela: 'KONTA', id: el.dataset.id, pola: { kolor: el.dataset.wartosc || null } }]); },
    async wlasciciel(el) { await zapisz([{ tabela: 'KONTA', id: el.dataset.id, pola: { wlasciciel_id: el.dataset.wartosc } }]); },
  },
};
