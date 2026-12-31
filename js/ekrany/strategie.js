// Zakładka Strategie w Krypto. Aplikacja pilnuje warunków i przypomina, a kupuje człowiek.
import { wiersze, znajdz, zapisz, kto } from '../dane.js';
import { grosze, kwotaTxt } from '../pieniadze.js';
import { liczba } from '../krypto.js';
import { podpowiedz } from '../oszczednosci.js';
import { stanStrategii, wolneZakupy, propozycja } from '../strategie.js';
import { esc, dzien, komunikat, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { kontaGield, kontoOkx } from './okx.js';
import { nazwaDnia } from './wpisy.js';

const RODZAJE = [['ponizej', 'Spadek ceny'], ['trend', 'Zmiana trendu'], ['termin', 'Termin']];
const KOLEJNOSC = RODZAJE.map(([r]) => r);
let plan = null; // otwarty formularz strategii: { id? }
let sygnal = null; // otwarty formularz sygnału: { strategia_id, id?, rodzaj }

const naTekst = g => g == null ? '' : (g / 100).toFixed(2).replace('.', ',').replace(',00', '');
const operacje = () => wiersze('KRYPTO_OPERACJE');
const sygnaly = id => wiersze('KRYPTO_ALERTY').filter(a => a.strategia_id === id && a.status !== 'anulowana')
  .sort((a, b) => KOLEJNOSC.indexOf(a.rodzaj) - KOLEJNOSC.indexOf(b.rodzaj) || (b.prog || 0) - (a.prog || 0));
const wylacz = lista => lista.filter(a => a.status === 'aktywny').map(a => ({ tabela: 'KRYPTO_ALERTY', id: a.id, pola: { status: 'anulowana' } }));
const tygodni = n => n === 1 ? '1 tydzień' : `${n} ${n % 10 > 1 && n % 10 < 5 && (n < 10 || n > 20) ? 'tygodnie' : 'tygodni'}`;

/** krypto.js podaje to, co sam pobiera: rynek(), notowanie(id), symbol(id), usd(cena), monety(), stanAlertow(). */
export function strategie({ rynek, notowanie, symbol, usd, monety, stanAlertow, instrukcja }) {
  const stan = s => stanStrategii(s, operacje(), notowanie(s.moneta_id)?.cena == null ? null : notowanie(s.moneta_id).cena * rynek().usdpln);
  /** Od czego liczą się spadki: średnia cena zakupu, a przed pierwszym zakupem cena dzisiejsza. W dolarach, bo tak podaje je giełda. */
  function baza(s, x) {
    if (x.srednia && rynek()) return { cena: x.srednia / 100 / rynek().usdpln, opis: 'ceny zakupu' };
    const cena = notowanie(s.moneta_id)?.cena;
    return cena == null ? null : { cena, opis: 'dzisiejszej ceny' };
  }

  function formularzPlanu() {
    const s = znajdz('STRATEGIE', plan.id);
    return `<form class="karta waska" data-akcja="zapiszStrategie" novalidate autocomplete="off"><h2>${s ? 'Zmień strategię' : 'Nowa strategia'}</h2>
      <label for="st-nazwa">Nazwa</label><input id="st-nazwa" name="st_nazwa" maxlength="60" placeholder="np. BTC na spadkach" value="${esc(s?.nazwa)}">
      ${s ? '' : `<label for="st-moneta">Moneta</label><select id="st-moneta" name="st_moneta">${monety().map(m => `<option value="${esc(m.id)}"${m.id === 'bitcoin' ? ' selected' : ''}>${esc(m.symbol)}, ${esc(m.nazwa)}</option>`).join('')}</select>${monety().length ? '' : '<small>Najpierw dodaj monetę w zakładce Rynek.</small>'}`}
      <label for="st-kwota">Ile przeznaczasz razem, w złotych</label><input id="st-kwota" name="st_kwota" inputmode="decimal" placeholder="0,00" value="${naTekst(s?.kwota)}">
      <small>Wpisz całą kwotę, razem z tym, co już kupiono.</small>
      <label for="st-potrzebne">Kiedy będziesz potrzebować tych pieniędzy, niekonieczne</label><input id="st-potrzebne" name="st_potrzebne" type="date" value="${esc(s?.potrzebne_od)}">
      <div class="obok"><button class="glowny">Zapisz</button>${przycisk('Anuluj', { akcja: 'zamknijStrategie' })}</div></form>`;
  }

  function formularzSygnalu(s, x) {
    const a = znajdz('KRYPTO_ALERTY', sygnal.id), r = sygnal.rodzaj, b = baza(s, x);
    const pole = {
      ponizej: () => `<label for="st-prog">Cena ${esc(symbol(s.moneta_id))} w dolarach</label><input id="st-prog" name="st_prog" inputmode="decimal" value="${a?.prog ? String(a.prog).replace('.', ',') : ''}">
        ${b ? `<small>${[15, 30].map(p => `${p}% poniżej ${b.opis} to ${usd(Math.round(b.cena * (1 - p / 100)))}`).join(', a ')}.</small>` : ''}`,
      trend: () => `<label for="st-tygodnie">Ile tygodni z rzędu</label><input id="st-tygodnie" name="st_tygodnie" inputmode="numeric" value="${a?.tygodnie || 3}">
        <small>Sygnał przyjdzie, gdy bitcoin przez tyle tygodni zamknie każdy dzień powyżej swojej średniej z 200 dni. Mniej tygodni to szybszy sygnał, ale więcej fałszywych.</small>`,
      termin: () => `<label for="st-termin">Do kiedy czekasz</label><input id="st-termin" name="st_termin" type="date" min="${dzien(1)}" value="${esc(a?.termin)}">
        <small>Tego dnia przyjdzie przypomnienie, żeby zdecydować, co z niewydaną resztą.</small>`,
    }[r]();
    return `<form data-akcja="zapiszSygnal" novalidate autocomplete="off">${a ? '' : wybor(RODZAJE, r, { akcja: 'rodzajSygnalu' }, 'Rodzaj sygnału')}${pole}
      ${r === 'termin' ? '' : `<label for="st-ile">Za ile wtedy kupić, w złotych</label><input id="st-ile" name="st_ile" inputmode="decimal" placeholder="puste: cała reszta" value="${naTekst(a?.kwota)}">`}
      <div class="obok"><button class="glowny">Zapisz sygnał</button>${przycisk('Anuluj', { akcja: 'zamknijSygnal' })}</div></form>`;
  }

  function wierszSygnalu(a, s, x) {
    const m = notowanie(s.moneta_id), t = rynek()?.trend, zaIle = a.rodzaj === 'termin' ? '' : a.kwota == null || a.kwota >= x.zostalo ? `kup za resztę: ${kwotaTxt(x.zostalo)}` : `kup za ${kwotaTxt(a.kwota)}`;
    let tytul, gdzie = '', jest = false;
    if (a.rodzaj === 'ponizej') {
      tytul = `${symbol(s.moneta_id)} spadnie do ${usd(a.prog)}`;
      if (m?.cena != null) { jest = m.cena <= a.prog; gdzie = `Teraz ${usd(m.cena)}${jest ? '' : `, brakuje ${Math.round((1 - a.prog / m.cena) * 100)}% spadku`}`; }
    } else if (a.rodzaj === 'trend') {
      tytul = `Bitcoin ${tygodni(a.tygodnie)} powyżej średniej z 200 dni`;
      if (t) { jest = t.nad >= a.tygodnie * 7; gdzie = `Na razie ${t.nad} z ${a.tygodnie * 7} dni. Zamknięcie dnia ${usd(t.cena)}, średnia ${usd(t.srednia)}`; }
    } else {
      tytul = `Termin: ${nazwaDnia(a.termin).toLowerCase()}`;
      jest = a.termin <= dzien();
      gdzie = 'Potem zdecyduj, co z resztą';
    }
    const wyslany = a.status === 'wyslany', spelniony = wyslany ? `Sygnał był: ${nazwaDnia(String(a.wyslano).slice(0, 10)).toLowerCase()}` : jest ? 'Warunek jest spełniony' : '';
    return `<div class="rzad"><span class="opis"><b>${esc(tytul)}</b>${zaIle && x.zostalo ? `<small>${esc(zaIle)}</small>` : ''}${spelniony ? `<small class="k-majatek">${esc(spelniony)}</small>` : ''}${gdzie ? `<small>${esc(gdzie)}</small>` : ''}</span>
      ${wyslany ? przycisk('Włącz ponownie', { akcja: 'wznow', id: a.id }) : przycisk('Zmień', { akcja: 'zmienSygnal', id: a.id })}<button type="button" class="kwadrat" data-akcja="usunAlert" data-id="${esc(a.id)}" aria-label="Usuń sygnał: ${esc(tytul)}">${ikona('krzyzyk', 20)}</button></div>`;
  }

  function wierszZakupu(o, zaliczony, s) {
    const opis = `${new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 8 }).format(o.ilosc)} ${symbol(o.moneta_id)}`;
    return `<div class="rzad"><span class="opis"><b>${esc(opis)}</b><small>${esc(nazwaDnia(o.data))}</small></span><strong>${kwotaTxt(o.kwota + (o.kwota_prowizji || 0))}</strong>
      ${zaliczony ? `<button type="button" class="kwadrat" data-akcja="odepnij" data-id="${esc(o.id)}" aria-label="Usuń ze strategii zakup ${esc(opis)}">${ikona('krzyzyk', 20)}</button>` : przycisk('Zalicz', { akcja: 'zalicz', id: o.id, strategia: s.id })}</div>`;
  }

  function karta(s) {
    const x = stan(s), lista = sygnaly(s.id), wolne = wolneZakupy(s, operacje()).slice(0, 3), b = baza(s, x), krotko = s.potrzebne_od && podpowiedz(s.potrzebne_od, dzien()) === 'krotko', przyklad = !lista.length && x.zostalo && b && !krotko;
    const zysk = x.wartosc === null ? null : x.wartosc - x.wydane;
    return `<section class="karta"><div class="naglowek"><h2>${esc(s.nazwa)}</h2><small>${esc(symbol(s.moneta_id))}</small></div>
      <div class="naglowek"><span><strong>${kwotaTxt(x.zostalo)}</strong> <small>czeka</small></span><small>kupiono za ${kwotaTxt(x.wydane)} z ${kwotaTxt(s.kwota)}</small></div>
      <progress class="k-majatek" max="${s.kwota}" value="${Math.min(x.wydane, s.kwota)}" aria-label="${esc(s.nazwa)}: wydana część planu"></progress>
      ${x.ponad ? `<small class="uwaga">Kupiono o ${kwotaTxt(x.ponad)} więcej, niż jest w planie.</small>` : ''}
      ${x.srednia ? `<small>Średnia cena zakupu ${b?.opis === 'ceny zakupu' ? usd(Math.round(b.cena)) + ' po dzisiejszym kursie, ' : ''}${kwotaTxt(Math.round(x.srednia))} za monetę.${zysk === null ? '' : ` Dziś warte ${kwotaTxt(x.wartosc)}, wynik ${zysk > 0 ? '+' : ''}${kwotaTxt(zysk)}.`}</small>` : ''}
      ${krotko ? `<p class="uwaga">Te pieniądze będą potrzebne: ${esc(nazwaDnia(s.potrzebne_od).toLowerCase())}. W ciągu roku bitcoin potrafił stracić ponad 70%, a mniejsze monety jeszcze więcej, i może nie zdążyć odrobić. Przeznacz tu tylko kwotę, bez której się obejdziesz.</p>` : ''}
      <h3>Sygnały</h3>${lista.map(a => wierszSygnalu(a, s, x)).join('') || '<p class="pusto">Ustal, kiedy wydać resztę.</p>'}
      ${sygnal?.strategia_id === s.id ? formularzSygnalu(s, x) : `<div class="obok">${przycisk('Dodaj sygnał', { akcja: 'nowySygnal', id: s.id })}${przyklad ? przycisk('Wstaw przykładowe', { akcja: 'przyklad', id: s.id }) : ''}</div>
        ${przyklad ? `<small>Przykład: po jednej trzeciej reszty przy cenie 15% i 30% poniżej ${b.opis} oraz po zmianie trendu, a po 6 miesiącach przypomnienie. Wszystko możesz zmienić.</small>` : ''}`}
      <h3>Zakupy w tej strategii</h3>${x.zakupy.map(o => wierszZakupu(o, true, s)).join('') || '<p class="pusto">Zalicz zakup z listy albo dodaj go w Portfelu.</p>'}
      ${wolne.length ? `<span class="etykieta">Ostatnie zakupy poza strategiami</span>${wolne.map(o => wierszZakupu(o, false, s)).join('')}` : ''}
      <div class="obok">${przycisk('Zmień plan', { akcja: 'zmienStrategie', id: s.id })}${przycisk('Zakończ', { akcja: 'zakoncz', id: s.id })}</div></section>`;
  }

  function html() {
    const lista = wiersze('STRATEGIE').filter(s => s.status === 'aktywna'), dawne = wiersze('STRATEGIE').filter(s => s.status === 'zakonczona');
    return `${plan ? formularzPlanu() : `<div class="obok">${przycisk('Nowa strategia', { akcja: 'nowaStrategia' }, 'glowny')}</div>`}
      ${lista.length ? `${rynek() && rynek().trend === undefined ? `<p class="uwaga">Sygnały zmiany trendu i terminu zaczną działać, gdy podmienisz plik Krypto w skrypcie i wdrożysz nową wersję. <a href="${instrukcja}" target="_blank" rel="noopener">Instrukcja</a></p>` : rynek()?.trend === null ? '<p class="uwaga">Nie udało się teraz sprawdzić trendu. Serwer spróbuje ponownie.</p>' : ''}${stanAlertow()}` : ''}
      <div class="siatka">${lista.map(karta).join('')}</div>
      ${lista.length || plan ? '' : '<section class="karta"><h2>Własne strategie</h2><p class="cichy">Zapisz, ile przeznaczasz na monetę, co już kupiono i na co czeka reszta: spadek ceny, zmianę trendu albo termin. Gdy warunek się spełni, dostaniesz wiadomość na Telegramie.</p></section>'}
      ${dawne.length ? `<section class="karta lista"><h2>Zakończone</h2>${dawne.map(s => { const x = stan(s); return `<div class="rzad"><span class="opis"><b>${esc(s.nazwa)}</b><small>Plan ${kwotaTxt(s.kwota)}</small></span><strong>${kwotaTxt(x.wydane)}</strong></div>`; }).join('')}</section>` : ''}
      <p class="cichy">Aplikacja pilnuje Twoich zasad, ale niczego nie kupuje i nie doradza. Cena może dalej spadać po każdym zakupie.</p>`;
  }

  const akcje = {
    nowaStrategia() { plan = {}; sygnal = null; },
    zmienStrategie(el) { plan = { id: el.dataset.id }; scrollTo(0, 0); },
    zamknijStrategie() { plan = null; },
    async zapiszStrategie(form) {
      const nazwa = form.st_nazwa.value.trim(), kwota = grosze(form.st_kwota.value), { id } = plan, moneta_id = form.st_moneta?.value, potrzebne_od = form.st_potrzebne.value || null;
      if (!nazwa) throw new Error('Nazwij strategię.');
      if (!id && !moneta_id) throw new Error('Wybierz monetę.');
      if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
      const konto_id = kontoOkx() || kontaGield()[0]?.id; // po koncie serwer poznaje, kto może to widzieć
      if (!id && !konto_id) throw new Error('Najpierw dodaj konto giełdy na ekranie Konta.');
      const { cofnij } = await zapisz([{ tabela: 'STRATEGIE', id, pola: id ? { nazwa, kwota, potrzebne_od } : { nazwa, kwota, potrzebne_od, moneta_id, konto_id, status: 'aktywna', osoba_id: kto.osoba_id, dodano: new Date().toISOString() }, gdyCofniete: { status: 'anulowana' } }]);
      form.reset();
      plan = null;
      komunikat('Zapisano strategię: ' + nazwa, cofnij);
    },
    async zakoncz(el) {
      const { cofnij } = await zapisz([{ tabela: 'STRATEGIE', id: el.dataset.id, pola: { status: 'zakonczona' } }, ...wylacz(sygnaly(el.dataset.id))]);
      sygnal = null;
      komunikat('Zakończono strategię i wyłączono jej sygnały', cofnij);
    },
    async zalicz(el) {
      const s = znajdz('STRATEGIE', el.dataset.strategia), o = znajdz('KRYPTO_OPERACJE', el.dataset.id), koniec = o.kwota + (o.kwota_prowizji || 0) >= stan(s).zostalo, wylaczane = koniec ? wylacz(sygnaly(s.id)) : [];
      const { cofnij } = await zapisz([{ tabela: 'KRYPTO_OPERACJE', id: o.id, pola: { strategia_id: s.id } }, ...wylaczane]);
      komunikat(wylaczane.length ? 'Cały plan wydany, więc wyłączono sygnały' : 'Zaliczono zakup do strategii', cofnij);
    },
    async odepnij(el) { komunikat('Usunięto zakup ze strategii', (await zapisz([{ tabela: 'KRYPTO_OPERACJE', id: el.dataset.id, pola: { strategia_id: null } }])).cofnij); },

    nowySygnal(el) { sygnal = { strategia_id: el.dataset.id, rodzaj: 'ponizej' }; },
    zmienSygnal(el) { const a = znajdz('KRYPTO_ALERTY', el.dataset.id); sygnal = { strategia_id: a.strategia_id, id: a.id, rodzaj: a.rodzaj }; },
    rodzajSygnalu(el) { sygnal.rodzaj = el.dataset.wartosc; },
    zamknijSygnal() { sygnal = null; },
    async zapiszSygnal(form) {
      const { strategia_id, id, rodzaj } = sygnal, s = znajdz('STRATEGIE', strategia_id), pola = {};
      if (rodzaj === 'ponizej') {
        const cena = notowanie(s.moneta_id)?.cena;
        pola.prog = liczba(form.st_prog.value);
        if (!pola.prog) throw new Error('Wpisz cenę większą od zera.');
        if (cena != null && cena <= pola.prog) throw new Error(`Cena już jest poniżej tego progu: ${usd(cena)}.`);
      } else if (rodzaj === 'trend') {
        pola.tygodnie = Number(form.st_tygodnie.value);
        if (!Number.isInteger(pola.tygodnie) || pola.tygodnie < 1 || pola.tygodnie > 26) throw new Error('Wpisz liczbę tygodni od 1 do 26.');
        if (rynek()?.trend?.nad >= pola.tygodnie * 7) throw new Error(`Ten warunek jest już spełniony: bitcoin jest powyżej średniej od ${rynek().trend.nad} dni.`);
      } else {
        pola.termin = form.st_termin.value;
        if (!(pola.termin > dzien())) throw new Error('Wybierz późniejszy dzień.');
      }
      pola.kwota = form.st_ile?.value.trim() ? grosze(form.st_ile.value) : null;
      if (pola.kwota !== null && !(pola.kwota > 0)) throw new Error('Wpisz kwotę większą od zera albo zostaw puste pole.');
      const { cofnij } = await zapisz([{ tabela: 'KRYPTO_ALERTY', id, pola: id ? pola : { ...pola, rodzaj, strategia_id, moneta_id: s.moneta_id, konto_id: s.konto_id, status: 'aktywny' }, gdyCofniete: { status: 'anulowana' } }]);
      form.reset();
      sygnal = null;
      komunikat('Zapisano sygnał', cofnij);
    },
    async przyklad(el) {
      const s = znajdz('STRATEGIE', el.dataset.id), x = stan(s);
      const { cofnij } = await zapisz(propozycja(x.zostalo, baza(s, x).cena, dzien()).map(p => ({ tabela: 'KRYPTO_ALERTY', pola: { ...p, strategia_id: s.id, moneta_id: s.moneta_id, konto_id: s.konto_id, status: 'aktywny' }, gdyCofniete: { status: 'anulowana' } })));
      komunikat('Wstawiono przykładowe sygnały', cofnij);
    },
  };
  return { html, akcje };
}
