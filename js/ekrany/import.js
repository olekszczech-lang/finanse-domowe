// Import wyciągu: wybór pliku, podgląd z propozycjami i zapis.
import { wiersze, znajdz, mapa, zapisz, kontaAktywne, kto } from '../dane.js';
import { kwotaTxt, saldo } from '../pieniadze.js';
import { uprosc } from '../transakcje.js';
import { liniePdf } from '../pdf.js';
import { wczytajWyciag, dopasuj, doZapisu } from '../wyciagi.js';
import { esc, komunikat, przycisk } from '../util.js';
import { opcjeKategorii, kategorieDla, osobyRozliczen, dlaKogo } from './wpisy.js';
import { otwarteDlaImportu as otwarte, dataTxt } from './planowane.js';

let s = null; // { wyciag, konto_id, pozycje, juz, historia, historiaDo }

const pasujaceKonta = () => kontaAktywne().filter(k => (k.waluta || 'PLN') === s.wyciag.waluta);
function dopasujDoKonta(konto_id) {
  s = { ...s, konto_id, pozycje: [], juz: 0, historia: 0 };
  if (konto_id) Object.assign(s, dopasuj(s.wyciag, znajdz('KONTA', konto_id), { transakcje: wiersze('TRANSAKCJE'), konta: wiersze('KONTA'), osoby: wiersze('OSOBY'), kategorie: mapa('KATEGORIE'), otwarte: otwarte(), kto: kto.osoba_id }));
}

/** Jednakowe operacje z tą samą propozycją to jeden wiersz, żeby nie klikać 14 razy tego samego sklepu. */
function grupy() {
  const m = new Map();
  for (const p of s.pozycje) {
    const k = [uprosc(p.nazwa), p.znak, p.zwrot, p.co, p.podobny?.id].join('|');
    m.set(k, [...(m.get(k) || []), p]);
  }
  return [...m.values()];
}

const opcja = (w, n, wybrana) => `<option value="${esc(w)}"${w === wybrana ? ' selected' : ''}>${esc(n)}</option>`;
function opcje([p]) {
  const [rodzaj, id] = p.co.split(/:(.*)/s), minus = p.znak < 0, bez = znajdz('TRANSAKCJE', id);
  // Bez wyboru nie da się zapisać, bo pomyłka to drugi raz ten sam wydatek.
  const t = p.podobny, zamien = t && opcja('zamien:' + t.id, `Ten sam zakup: ${t.nazwa}, ${dataTxt(t.data)}, ${kwotaTxt(Math.abs(t.suma), s.wyciag.waluta)}, ${znajdz('KONTA', t.konto_id)?.nazwa}`, p.co);
  if (p.co === 'pytaj') return `${opcja('pytaj', 'Wybierz: ten sam zakup czy nowy?', p.co)}${zamien}${opcja(p.propozycja, 'Nowa płatność', p.co)}${opcja('pomin', 'Pomiń', p.co)}`;
  const szczegolna = t ? zamien : rodzaj === 'wpis' ? opcja(p.co, `Już dodane: ${bez.nazwa}, ${dataTxt(bez.data)}`, p.co)
    : rodzaj === 'para' ? opcja(p.co, `Przelew, druga strona: ${znajdz('KONTA', bez.konto_id)?.nazwa}`, p.co)
    : rodzaj === 'plan' ? opcja(p.co, 'Zaplanowane: ' + znajdz('PLANOWANE', id.slice(0, id.lastIndexOf(':')))?.nazwa, p.co) : '';
  return `${szczegolna}${opcja('', 'Bez kategorii', p.co)}${opcja('pomin', 'Pomiń', p.co)}
    <optgroup label="${minus ? 'Przelew własny na konto' : 'Przelew własny z konta'}">${kontaAktywne().filter(k => k.id !== s.konto_id && (k.waluta || 'PLN') === s.wyciag.waluta).map(k => opcja('konto:' + k.id, (k.splata_z && minus ? 'Spłata: ' : 'Przelew: ') + k.nazwa, p.co)).join('')}${opcja('konto:', 'Przelew: inne moje konto', p.co)}</optgroup>
    ${osobyRozliczen().length ? `<optgroup label="Rozliczenia">${osobyRozliczen().map(o => opcja('osoba:' + o.id, minus ? dlaKogo(o) : 'Oddaje: ' + o.nazwa, p.co)).join('')}</optgroup>` : ''}
    ${minus ? '' : `<optgroup label="Przychód">${opcjeKategorii(kategorieDla('przychod'), p.co)}</optgroup>`}
    <optgroup label="${minus ? 'Wydatek' : 'Zwrot za zakup'}">${opcjeKategorii(kategorieDla('wydatek'), p.co)}</optgroup>`;
}

function operacja(g) {
  const [p] = g, dni = g.map(x => x.data).sort(), kiedy = dni[0] === dni.at(-1) ? dataTxt(dni[0]) : dataTxt(dni[0]) + ' – ' + dataTxt(dni.at(-1));
  return `<div class="operacja"><span class="opis"><b>${esc(p.nazwa)}</b><small>${g.length > 1 ? 'Razy ' + g.length + ', ' : ''}${kiedy}${uprosc(p.opis) === uprosc(p.nazwa) || g.length > 1 ? '' : ', ' + esc(p.opis.slice(0, 90))}</small></span>
    <strong${p.znak > 0 ? ' class="k-majatek"' : ''}>${p.znak > 0 ? '+' : '−'}${kwotaTxt(g.reduce((x, y) => x + y.kwota, 0), s.wyciag.waluta)}</strong>
    <select data-zmiana="co" name="co_${esc(p.odcisk)}" data-id="${esc(p.odcisk)}" aria-label="Co to jest: ${esc(p.nazwa)}, ${kiedy}">${opcje(g)}</select></div>`;
}
const karta = (tytul, opis, lista) => lista.length ? `<section class="karta lista"><div class="naglowek"><h2>${tytul}</h2></div><p class="cichy">${opis}</p>${lista.map(operacja).join('')}</section>` : '';
const nowe = () => s.pozycje.filter(p => !/^(pomin$|pytaj$|wpis:|zamien:)/.test(p.co));

/** Saldo konta po imporcie obok salda z wyciągu: najprostszy sprawdzian, czy niczego nie brakuje i nic się nie powtarza. */
function porownanie(zmiany) {
  const { saldo: zBanku, doDnia, waluta } = s.wyciag, konto = znajdz('KONTA', s.konto_id);
  if (zBanku === null || konto.data_salda > doDnia) return '';
  const zmienione = new Map(zmiany.filter(z => z.tabela === 'TRANSAKCJE' && !z.pola.typ).map(z => [z.id, z.pola]));
  const po = saldo(konto, [...wiersze('TRANSAKCJE').map(t => ({ ...t, ...zmienione.get(t.id) })), ...zmiany.filter(z => z.pola.typ).map(z => z.pola)].filter(t => t.data <= doDnia));
  return po === zBanku ? `<p>Po imporcie saldo na ${dataTxt(doDnia)} zgadza się z wyciągiem: <b>${kwotaTxt(po, waluta)}</b>.</p>`
    : `<p class="uwaga">Saldo na ${dataTxt(doDnia)} nie zgadza się z wyciągiem. W aplikacji po imporcie: ${kwotaTxt(po, waluta)}, w banku: ${kwotaTxt(zBanku, waluta)}. Szukaj wpisu dodanego dwa razy albo z inną kwotą.</p>`;
}

function podglad() {
  const { wyciag, konto_id, pozycje, juz, historia, historiaDo } = s, konta = pasujaceKonta(), wszystkie = grupy(), n = nowe().length;
  const sprawdz = g => ['', 'konto:'].includes(g[0].co), zApki = g => /^(wpis|para|plan|zamien):/.test(g[0].co), pytaj = g => g[0].co === 'pytaj';
  const info = [juz && `Już zaimportowane wcześniej: ${juz}.`, historia && `Pominięte, bo do ${dataTxt(historiaDo)} masz historię z Cashew: ${historia}.`].filter(Boolean).join(' ');
  return `<section class="karta"><h2>${wyciag.bank}, wyciąg do ${dataTxt(wyciag.doDnia)}</h2>${wyciag.nierozliczone ? `<p class="cichy">Bank jeszcze nie rozliczył: ${wyciag.nierozliczone}. Te operacje wczytasz z następnym wyciągiem.</p>` : ''}
      <label for="i-konto">Konto w aplikacji</label><select id="i-konto" name="i_konto" data-zmiana="konto"><option value="">Wybierz konto</option>${konta.map(k => opcja(k.id, k.nazwa, konto_id)).join('')}</select>
      ${konto_id ? `<p>Nowe wpisy: <b>${n}</b>. ${info}</p>${porownanie(doZapisu(pozycje, konto_id, otwarte(), mapa('TRANSAKCJE')))}` : ''}
      <div class="obok">${konto_id && pozycje.length ? przycisk(n ? 'Zapisz wpisy: ' + n : 'Zapisz', { akcja: 'zapisz' }, 'glowny') : ''}${przycisk('Zamknij plik', { akcja: 'zamknij' })}</div></section>
    ${karta('Możliwe duplikaty', 'Masz już podobny zakup z innego konta albo z trochę inną kwotą. „Ten sam zakup” przeniesie go na to konto i wpisze kwotę z banku.', wszystkie.filter(pytaj))}
    ${karta('Do sprawdzenia', 'Tych operacji nie rozpoznaję. Wybór zapamiętam na następny raz. Bez wyboru też się zapiszą i znajdziesz je w Transakcjach.', wszystkie.filter(sprawdz))}
    ${karta('Połączone z tym, co już masz', 'Te operacje nie powstaną drugi raz albo zamkną zaplanowaną płatność.', wszystkie.filter(zApki))}
    ${karta('Rozpoznane', 'Popraw tylko to, co się nie zgadza.', wszystkie.filter(g => !sprawdz(g) && !zApki(g) && !pytaj(g)))}`;
}

export const ekran = {
  tytul: 'Import wyciągu',
  render: () => `${s ? podglad() : `<section class="karta waska"><h2>Wybierz wyciąg</h2>
    <p>Erste: lista operacji w CSV. Revolut: wyciąg z konta albo skonsolidowany w CSV, po polsku. Karta OKX: miesięczny wyciąg w PDF.</p>
    <label class="link">Wybierz plik<input type="file" data-zmiana="plik" class="tylko-czytnik"></label>
    <p class="cichy">Najpierw zobaczysz podgląd. Okresy mogą się nakładać, bo zapisane operacje nie dodadzą się drugi raz. Plik zostaje na tym urządzeniu.</p></section>`}`,
  akcje: {
    async plik(el) {
      const plik = el.files[0];
      if (!plik) return;
      const bajty = await plik.arrayBuffer();
      el.value = '';
      let tekst;
      if (new TextDecoder().decode(bajty.slice(0, 5)) === '%PDF-') tekst = (await liniePdf(new Uint8Array(bajty))).join('\n');
      else try { tekst = new TextDecoder('utf-8', { fatal: true }).decode(bajty); } catch { tekst = new TextDecoder('windows-1250').decode(bajty); }
      s = { wyciag: wczytajWyciag(tekst) };
      const konta = pasujaceKonta().filter(k => uprosc(k.nazwa).includes(uprosc(s.wyciag.bank)));
      dopasujDoKonta((konta.find(k => k.nadrzedne_id) || konta[0])?.id || ''); // wyciąg karty OKX dotyczy subkonta Pay
    },
    konto(el) { dopasujDoKonta(el.value); },
    co(el) { for (const p of grupy().find(g => g[0].odcisk === el.dataset.id)) p.co = el.value; },
    zamknij() { s = null; },
    async zapisz() {
      // Synchronizacja mogła w międzyczasie przynieść te same wpisy z drugiego urządzenia.
      const sa = new Set(wiersze('TRANSAKCJE').filter(t => t.konto_id === s.konto_id).map(t => t.odcisk)), terminy = otwarte();
      if (s.pozycje.some(p => sa.has(p.odcisk) || (p.co.startsWith('plan:') && !terminy.some(w => 'plan:' + w.klucz === p.co)))) {
        dopasujDoKonta(s.konto_id);
        throw new Error('Dane zmieniły się w międzyczasie. Podgląd jest odświeżony, sprawdź go jeszcze raz.');
      }
      if (s.pozycje.some(p => p.co === 'pytaj')) throw new Error('Najpierw wybierz przy możliwych duplikatach, czy to ten sam zakup.');
      const n = nowe().length, { cofnij } = await zapisz(doZapisu(s.pozycje, s.konto_id, terminy, mapa('TRANSAKCJE')));
      s = null;
      komunikat(n ? 'Zaimportowane wpisy: ' + n : 'Zapisano połączenia', cofnij);
    },
  },
};
