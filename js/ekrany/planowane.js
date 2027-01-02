// Zaległe i nadchodzące płatności. Wiersz płatności z akcjami pokazuje też Start.
import { wiersze, znajdz, zapisz, zapiszUstawienie, ustawienie, mapa, kontaAktywne, saldoKonta, doWydania, kursy, kto } from '../dane.js';
import { grosze, kwotaTxt, kieszonkowe, przelew, wZlotych } from '../pieniadze.js';
import { wystapienia, doWyplaty, bezpiecznie, czyWplyw, dodajDni, ileDni } from '../planowane.js';
import { DALEKO, odstepTxt, podzialNaKonta, skonczona, stanSerii, zakresPlanu, zmianySerii } from '../serie.js';
import { fundusz, odlozoneW, czySubskrypcja, rocznie } from '../odkladanie.js';
import { podReka } from '../majatek.js';
import { planKont, bilansPlanu, potrzebyKont, skadPrzelac, kartkaMiesiaca } from '../analiza.js';
import { sasiedni } from '../budzet.js';
import { terminyLimitow } from '../limity.js';
import { esc, dzien, komunikat, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { kontoDomyslne, dodajWpisy, kropka, nazwaMiesiaca, zakresTxt } from './wpisy.js';

const WIDAC_DNI = 62;
const wszystkie = (doDnia, lista = wiersze('PLANOWANE')) => wystapienia(lista, wiersze('PLANOWANE_WYJATKI'), wiersze('TRANSAKCJE'), doDnia);
/** Niezapłacone terminy do dnia `doDnia`, także zaległe. */
export const otwarte = (doDnia = dzien(WIDAC_DNI), lista) => wszystkie(doDnia, lista).filter(w => w.otwarte);
/** Dla paragonów. Kieszonkowe odpada: tygodniowa kwota myliłaby się z zakupami, a wypłata musi zasilić też konto dziecka. Spłata Allegro Pay nie ma paragonu. */
export const otwarteDlaParagonow = () => otwarte().filter(w => !w.p.konto_dziecka_id && !w.p.konto_do_id);
/** Dla importu także spłaty zakupów odroczonych, i to wszystkie, bo raty można spłacić przed czasem. */
export const otwarteDlaImportu = () => [...otwarteDlaParagonow(), ...splatyOdroczone()];
/** Wszystkie terminy podanych serii, także zapłacone. */
export const wszystkieTerminy = (lista, doDnia = '9999-12-31') => wszystkie(doDnia, lista);
export const splatyOdroczone = konto_id => otwarte('9999-12-31', wiersze('PLANOWANE').filter(p => konto_id ? p.konto_do_id === konto_id : p.konto_do_id));
/** Pierwszy termin razem z drugą częścią, gdy rata idzie z dwóch kont. */
export const naRaz = lista => lista.filter(w => w.kiedy === lista[0].kiedy);
/** Dane dla limity.js z terminami do dnia `doDnia`, także zapłaconymi. */
export const daneLimitow = doDnia => ({ transakcje: wiersze('TRANSAKCJE'), limity: wiersze('LIMITY'), planowane: wiersze('PLANOWANE'), terminy: wszystkie(doDnia), kategorie: mapa('KATEGORIE'), konta: mapa('KONTA'), osoby: mapa('OSOBY'), kursy: kursy(), dzis: dzien() });
/** Niewykorzystane limity z Budżetu do dnia `doDnia`. To tylko widok: w PLANOWANE nie ma dla nich wierszy. */
const zLimitow = doDnia => terminyLimitow(doDnia, daneLimitow(koniecMiesiaca(doDnia)));
const koniecMiesiaca = d => dodajDni(sasiedni(d.slice(0, 7), 1) + '-01', -1);
const danePlanu = () => ({ wyjatki: wiersze('PLANOWANE_WYJATKI'), transakcje: wiersze('TRANSAKCJE'), dzis: dzien() });
const spozniony = w => w.kiedy < dzien() && czyWplyw(w.p.typ);
const zalega = w => w.kiedy < dzien() && !czyWplyw(w.p.typ);
const waluta = p => znajdz('KONTA', p.konto_id)?.waluta || 'PLN';

export const ileZaleglych = () => otwarte().filter(zalega).length;
/** Ostatni dzień przed wypłatą. Płatności do tego dnia odejmuje już kwota do wydania. */
export const doKonca = () => doWyplaty(otwarte(), dzien()).koniec;
const policzFundusz = od => fundusz(otwarte(dzien(750)), { od, koniec: doKonca(), dzis: dzien(), konta: mapa('KONTA') });
/** Terminy, na które zbiera włączony fundusz: Map(klucz → { odlozone, miesiecznie }). */
export const terminyFunduszu = () => { const od = ustawienie('fundusz_od', null); return new Map(od ? policzFundusz(od).lista.map(x => [x.w.klucz, x]) : []); };
/** „Najpierw odłóż”: { cel, odlozone, zostalo } w tym miesiącu. */
// shortcut: liczy się miesiąc kalendarzowy; okres od wypłaty do wypłaty, gdy przed wypłatą zacznie to przeszkadzać.
export function doOdlozenia() {
  const cel = ustawienie('odkladanie', 0) || 0, odlozone = odlozoneW(dzien().slice(0, 7), wiersze('TRANSAKCJE'), { kategorie: mapa('KATEGORIE'), konta: mapa('KONTA'), osoby: mapa('OSOBY'), kursy: kursy() });
  return { cel, odlozone, zostalo: Math.max(0, cel - odlozone) };
}
/** Liczby na Start: { kwota, dziennie, odjete, wyplata, koniec, naRzadkie, naOdlozenie }. Dwie ostatnie są już odjęte od kwoty. */
export function stanWydatkow() {
  const od = ustawienie('fundusz_od', null), naRzadkie = od ? policzFundusz(od).odlozone : 0, naOdlozenie = doOdlozenia().zostalo;
  return { ...bezpiecznie(doWydania() - naRzadkie - naOdlozenie, otwarte(), mapa('KONTA'), dzien()), naRzadkie, naOdlozenie };
}

/** Suma i salda bez kieszonkowych i oszczędności: góra Planowanych i napis „Finanse” w menu. */
export const pieniadzePodReka = () => podReka({ konta: kontaAktywne().map(k => ({ ...k, saldo: saldoKonta(k) })), transakcje: wiersze('TRANSAKCJE'), cele: wiersze('CELE'), dane: { kategorie: mapa('KATEGORIE'), konta: mapa('KONTA'), osoby: mapa('OSOBY'), kursy: kursy() } });
let naKarcie = '', kontoPlanu = null, miesiac = null, dzienPlanu = null; // naKarcie: '' (konta) | 'kalendarz'; kontoPlanu: id
function kartaPieniedzy(jestPlan = true) {
  const { konta, razem, naCele, bezKursu } = pieniadzePodReka();
  if (!konta.length) return '';
  return `<section class="karta"><div class="duza"><span class="etykieta">Masz teraz</span><strong>${kwotaTxt(razem)}</strong><small>Bez kieszonkowych i oszczędności${naCele ? `, w tym ${kwotaTxt(naCele)} odłożonych na cele` : ''}.${bezKursu.length ? ' Bez kursu, poza sumą: ' + esc(bezKursu.map(id => znajdz('KONTA', id).nazwa).join(', ')) + '.' : ''}</small></div>
    ${jestPlan ? wybor([['', 'Konta'], ['kalendarz', 'Kalendarz']], naKarcie, { akcja: 'naKarcie' }, 'Widok') : ''}
    ${jestPlan && naKarcie ? kalendarz() : saldaKont(konta, jestPlan)}</section>`;
}
const wplywa = w => czyWplyw(w.p.typ), zl = w => wZlotych(w.zostalo, waluta(w.p), kursy());
/** Do zapłaty, wpływy i bilans planu. Na koncie w jego walucie, a bez konto_id razem w złotówkach. zostanie: saldo po planie, gdy można je policzyć. */
function sumyPlanu(lista, konto_id, zostanie = null) {
  const s = bilansPlanu(lista, dzien(), konto_id ? w => w.zostalo : zl);
  const linia = (napis, kwota, klasa) => `<span class="linia ${klasa}"><span>${napis}</span><span>${kwota > 0 ? '+' : ''}${kwotaTxt(kwota, waluta({ konto_id }))}</span></span>`;
  const zal = (kwota, klasa) => kwota ? linia('w tym zaległe', kwota, klasa + ' zal') : '';
  return `<span class="sumy">${linia('Do zapłaty', 0 - s.zaplata, 'wyplyw')}${zal(-s.zaplataPo, 'wyplyw')}${s.zLimitow ? linia('w tym limity', -s.zLimitow, 'wyplyw zal') : ''}${linia('Wpłynie', s.wplywy, 'wplyw')}${zal(s.wplywyPo, 'wplyw')}${linia('Bilans planu', s.bilans, 'bilans' + (s.bilans < 0 ? ' wyplyw' : s.bilans ? ' wplyw' : ''))}${zostanie === null ? '' : `<span class="linia zostanie${zostanie < 0 ? ' wyplyw' : ''}"><span>Zostanie po planie</span><span>${kwotaTxt(zostanie, waluta({ konto_id }))}</span></span>`}</span>${s.bezKursu ? `<small>Bez kursu, poza bilansem: ${s.bezKursu}.</small>` : ''}`;
}
/** Co zostanie na kontach po wszystkich terminach do podanego dnia: id → { zostanie, uwaga }. uwaga: gdzie, kiedy i ile zabraknie. */
function poPlanie(konta, terminy, doDnia) {
  const plan = planKont(terminy, { doDnia }, dzien(), konta.map(({ k }) => k.id)), kwoty = new Map(konta.map(({ k, kwota }) => [k.id, kwota]));
  const potrzeby = new Map(potrzebyKont(terminy, { dzis: dzien(), doDnia, saldo: id => kwoty.get(id) ?? null, konta: mapa('KONTA'), osoby: mapa('OSOBY') }).map(p => [p.id, p]));
  const skad = skadPrzelac(konta.map(({ k, kwota }) => ({ id: k.id, waluta: k.waluta || 'PLN', wolne: potrzeby.get(k.id)?.wolne ?? Math.max(0, kwota), brakuje: potrzeby.get(k.id)?.brakuje || 0 })));
  return new Map(konta.map(({ k, kwota }) => {
    const { zaplata, wplywy } = plan.get(k.id), p = potrzeby.get(k.id), s = skad.get(k.id), txt = ile => kwotaTxt(ile, k.waluta);
    const skadTxt = s?.z.map(x => `${esc(znajdz('KONTA', x.id).nazwa)} ${txt(x.kwota)}`).join(', ');
    const uwaga = !s ? '' : `<small class="brak">Zabraknie ${txt(p.brakuje)}, pierwszy raz ${p.kiedyBrak === dzien() ? 'już dziś' : esc(dataTxt(p.kiedyBrak))}. ${skadTxt ? `Możesz teraz przelać: ${skadTxt}.` : ''}${s.brakuje ? ` Na ${skadTxt ? `resztę, ${txt(s.brakuje)},` : 'to'} nie ma teraz wolnych pieniędzy na innych kontach.` : ''}</small>`;
    return [k.id, { zostanie: kwota + bilansPlanu([...zaplata, ...wplywy], dzien(), w => w.zostalo).bilans, uwaga }];
  }));
}
function saldaKont(konta, jestPlan) {
  const o = okres ? zakres() : { doDnia: doKonca() }, terminy = [...otwarte(o.doDnia), ...zwrotyVat(), ...zLimitow(o.doDnia)], plan = planKont(terminy, o, dzien(), konta.map(({ k }) => k.id)), po = poPlanie(konta, terminy, o.doDnia), inne = plan.get('')?.zaplata || [];
  const naKoncie = id => [...plan.get(id).zaplata, ...plan.get(id).wplywy].sort(poTerminie);
  const konto = ({ k, naCele, kwota }) => {
    const lista = naKoncie(k.id), on = jestPlan && kontoPlanu === k.id, tresc = `<span class="linia"><span>${kropka(k)}${esc(k.nazwa)}</span><strong>${kwotaTxt(kwota, k.waluta)}</strong></span>${naCele ? `<small>i ${kwotaTxt(naCele)} na cele</small>` : ''}`, { zostanie, uwaga } = po.get(k.id);
    if (!jestPlan || !lista.length) return `<div class="konto">${tresc}${jestPlan ? uwaga : ''}</div>`;
    return `<button type="button" class="konto" aria-expanded="${on}" data-akcja="kontoPlanu" data-id="${esc(k.id)}">${tresc}${sumyPlanu(lista, k.id, zostanie)}${uwaga}</button>${on ? `<div class="konto-lista">${lista.map(w => wiersz(w, 'konto ')).join('')}</div>` : ''}`;
  };
  const wszystko = konta.flatMap(({ k }) => naKoncie(k.id));
  return `${jestPlan ? `${wyborOkresu()}<small>Plan ${okres ? `z okresu ${esc(zakresTxt(o))}` : `do ${esc(dataTxt(o.doDnia))}`}, razem z zaległymi i resztą limitów z Budżetu. Dotknij konta, żeby zobaczyć płatności.</small>` : ''}
    <div class="konta-planu">${konta.map(konto).join('')}</div>
    ${jestPlan ? `<div class="razem"><h2>Wszystkie konta</h2>${sumyPlanu(wszystko, undefined, konta.reduce((s, { k }) => s + (wZlotych(po.get(k.id).zostanie, k.waluta, kursy()) ?? 0), 0))}</div>` : ''}
    ${inne.length ? `<small>Na innych kontach czeka jeszcze ${sumaTxt(inne)}: ${esc([...new Set(inne.map(w => znajdz('KONTA', w.p.konto_id)?.nazwa || 'bez konta'))].join(', '))}.</small>` : ''}`;
}
/** Zakres dat zmienia kwoty przy kontach i listy pod spodem. */
const wyborOkresu = () => `<div class="pasek" id="p-okresy">${wybor(OKRESY, okres, { akcja: 'okres' }, 'Zakres dat')}</div>
    ${okres === 'wlasny' ? `<form class="waska" data-akcja="wlasny" novalidate><div class="dwa"><div><label for="p-od">Od</label><input id="p-od" name="p_od" type="date" value="${wlasny.od}"></div><div><label for="p-do">Do</label><input id="p-do" name="p_do" type="date" value="${wlasny.doDnia}"></div></div><div class="obok"><button class="glowny">Pokaż</button></div></form>` : ''}`;
/** Niezapłacone terminy na kartce miesiąca. Kwoty w polach są w pełnych złotych, dokładne widać po dotknięciu dnia. */
function kalendarz() {
  const m = miesiac || dzien().slice(0, 7), { puste, dni: dniMiesiaca } = kartkaMiesiaca(m), lista = [...otwarte(dniMiesiaca.at(-1)), ...zwrotyVat()].filter(w => w.kiedy.startsWith(m)).sort(poTerminie);
  const limity = zLimitow(dniMiesiaca.at(-1)).filter(w => w.miesiacLimitu === m);
  const wplywy = lista.filter(wplywa), wydatki = lista.filter(w => !wplywa(w)), dnia = lista.filter(w => w.kiedy === dzienPlanu);
  const pole = d => {
    const teraz = d === dzien() ? ' aria-current="date"' : '', nr = Number(d.slice(8)), z = wydatki.filter(w => w.kiedy === d), do_ = wplywy.filter(w => w.kiedy === d);
    if (!z.length && !do_.length) return `<span${teraz}>${nr}</span>`;
    const krotko = l => { const kwoty = l.map(zl); return kwoty.includes(null) ? waluta(l[kwoty.indexOf(null)].p) : Math.round(kwoty.reduce((a, b) => a + b, 0) / 100).toLocaleString('pl-PL'); };
    const zal = d < dzien() ? ' zal' : '', opis = [dataTxt(d), z.length && 'do zapłaty ' + sumaTxt(z), do_.length && 'wpłynie ' + sumaTxt(do_)].filter(Boolean).join(', ');
    return `<button type="button"${teraz} aria-pressed="${d === dzienPlanu}" aria-label="${esc(opis)}" data-akcja="dzienPlanu" data-id="${d}">${nr}${z.length ? `<small class="wyplyw${zal}">${krotko(z)}</small>` : ''}${do_.length ? `<small class="wplyw${zal}">+${krotko(do_)}</small>` : ''}</button>`;
  };
  const strzalka = (o, napis, znak) => `<button type="button" class="kwadrat ciemny" aria-label="${napis}" data-akcja="miesiac" data-o="${o}">${ikona(znak)}</button>`;
  return `<div class="miesiac">${strzalka(-1, 'Poprzedni miesiąc', 'wstecz')}<h2 role="status">${esc(nazwaMiesiaca(m))}</h2>${strzalka(1, 'Następny miesiąc', 'prawo')}</div>
    <div class="kalendarz">${['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'].map(d => `<b>${d}</b>`).join('')}${'<i></i>'.repeat(puste)}${dniMiesiaca.map(pole).join('')}</div>
    <small>${lista.length ? 'Dotknij dnia z kwotą, żeby zobaczyć płatności. Zaległe są bledsze.' : 'W tym miesiącu nic nie czeka.'}</small>
    ${dzienPlanu ? `<div><div class="naglowek"><h2>${esc(dataTxt(dzienPlanu))}</h2></div>${dnia.map(w => wiersz(w, 'dzien ')).join('') || '<p class="pusto">Tego dnia nic już nie czeka.</p>'}</div>` : ''}
    ${lista.length || limity.length ? `<div class="razem"><h2>Cały miesiąc</h2>${sumyPlanu([...lista, ...limity])}</div>` : ''}`;
}

export const dataTxt = d => new Date(d + 'T12:00').toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', ...(Math.abs(ileDni(dzien(), d)) < 180 ? {} : { year: 'numeric' }) });
const dni = n => n === 1 ? '1 dzień' : n + ' dni';
function kiedyTxt(d) {
  const n = ileDni(dzien(), d);
  return n === 0 ? 'Dziś' : n === 1 ? 'Jutro' : `${dataTxt(d)}, ${n < 0 ? dni(-n) + ' po terminie' : 'za ' + dni(n)}`;
}
/** Suma po walutach, bo każdą płaci się osobno: „120,00 zł + 10,00 €”. */
function sumaTxt(lista, konto_id) {
  const s = new Map([[waluta({ konto_id }), 0]]);
  for (const w of lista) s.set(waluta(w.p), (s.get(waluta(w.p)) || 0) + w.zostalo);
  return [...s].filter(([k, v]) => v || s.size === 1).map(([k, v]) => kwotaTxt(v, k)).join(' + ');
}

// ---------- jedna płatność ----------

addEventListener('hashchange', () => { otwarta = tryb = null; });
let otwarta = null, tryb = null; // miejsce i klucz rozwiniętej płatności; tryb: null | 'czesc' | 'przeloz' | 'podziel'

/** gdzie: odróżnia tę samą płatność pokazaną drugi raz na ekranie, żeby rozwinęła się tylko dotknięta. */
export function platnosc(w, gdzie = '') {
  const { p } = w, on = otwarta === gdzie + w.klucz, wplyw = czyWplyw(p.typ), k = znajdz('KATEGORIE', p.kategoria_id), glowna = k?.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k;
  const uwagi = [w.zaplacono && `zostało z ${kwotaTxt(w.kwota, waluta(p))}`, p.liczba_rat && `rata ${w.numer} z ${p.liczba_rat}`].filter(Boolean).join(', ');
  const szczegoly = [w.kiedy !== w.termin && 'Pierwotny termin: ' + dataTxt(w.termin), znajdz('KONTA', p.konto_id)?.nazwa, p.osoba_id ? (wplyw ? 'Oddaje: ' : 'Oddajesz: ') + (znajdz('OSOBY', p.osoba_id)?.nazwa || '') : p.konto_do_id ? 'Spłata: ' + (znajdz('KONTA', p.konto_do_id)?.nazwa || '') + ', nie liczy się drugi raz jako wydatek' : k?.nazwa].filter(Boolean).join(', ');
  const dane = { id: w.klucz };
  return `<div class="pozycja platnosc${w.kiedy < dzien() ? wplyw ? ' zalegle wplywa' : ' zalegle' : ''}"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(gdzie + w.klucz)}">
    <span class="znak ${p.osoba_id ? 'uwaga' : p.konto_do_id ? 'cichy' : 'k-' + esc(glowna?.grupa)}">${ikona(p.osoba_id ? 'dlon' : p.konto_do_id ? 'przelew' : glowna?.ikona || 'kalendarz')}</span>
    <span class="opis"><b>${esc(p.nazwa)}</b><small>${esc(kiedyTxt(w.kiedy))}${zalega(w) || p.seria_id ? '<br>' + esc(znajdz('KONTA', p.konto_id)?.nazwa || 'Bez konta') : ''}${uwagi ? '<br>' + esc(uwagi) : ''}</small></span>
    <strong class="${wplyw ? 'wplyw' : 'wyplyw'}">${wplyw ? '+' : ''}${kwotaTxt(w.zostalo, waluta(p))}</strong></button>
  ${on ? `<div class="szczegoly"><small>${esc(szczegoly)}</small>
    <label for="p-seria">${p.powtarzanie ? 'Konto wszystkich terminów tej płatności' : 'Konto'}</label><select id="p-seria" data-zmiana="kontoSerii" data-id="${esc(p.id)}">${kontaAktywne().some(k => k.id === p.konto_id) ? '' : '<option value="" selected>Wybierz konto</option>'}${opcjeKont(p.konto_id, kontaAktywne().filter(k => pasujeKonto(k, p)))}</select>
    <div class="obok">${przycisk(wplyw ? 'Wpłynęło' : 'Zapłacone', { akcja: 'zaplacone', ...dane }, 'glowny')}${przycisk('Część lub inna kwota', { akcja: 'tryb', wartosc: 'czesc', ...dane })}${przycisk('Przełóż', { akcja: 'tryb', wartosc: 'przeloz', ...dane })}${mozePodzielic(p) ? przycisk('Podziel na dwa konta', { akcja: 'tryb', wartosc: 'podziel', ...dane }) : ''}${przycisk('Pomiń', { akcja: 'pomin', ...dane })}${przycisk('Edytuj albo usuń', { akcja: 'zmien', id: p.id })}</div>
    ${tryb === 'czesc' ? `<form data-akcja="czesc" data-id="${esc(w.klucz)}" novalidate autocomplete="off"><div class="dwa">
      <div><label for="p-ile">Kwota</label><input id="p-ile" name="p_ile" inputmode="decimal" placeholder="np. ${(w.zostalo / 100).toFixed(2).replace('.', ',')}"></div>
      <div><label for="p-dnia">Kiedy</label><input id="p-dnia" name="p_dnia" type="date" max="${dzien()}" value="${dzien()}"></div></div>
      <label for="p-konto">Konto</label><select id="p-konto" name="p_konto">${opcjeKont(kontoPlatnosci(p))}</select>
      <div class="obok"><button class="glowny">To część, reszta zostaje</button>${przycisk('To całość', { akcja: 'calosc', ...dane })}</div></form>` : ''}
    ${tryb === 'podziel' ? formularzPodzialu(w) : ''}
    ${tryb === 'przeloz' ? `<form data-akcja="przeloz" data-id="${esc(w.klucz)}" novalidate><label for="p-na">Nowy termin</label><div class="obok"><input id="p-na" name="p_na" type="date" min="${dzien()}" value="${dodajDni(w.kiedy > dzien() ? w.kiedy : dzien(), 7)}"><button class="glowny">Przełóż</button></div><small>Pierwotny termin zostanie zapisany.</small></form>` : ''}
  </div>` : ''}</div>`;
}

/** Kieszonkowe i Allegro Pay mają stałe powiązania, a kwotę kosztu auta uzgadnia Garaż. */
const mozePodzielic = p => !p.konto_dziecka_id && !p.konto_do_id && !p.garaz_id && innaKonta(p).length > 0;
const innaKonta = p => kontaAktywne().filter(k => k.id !== p.konto_id && pasujeKonto(k, p));
function formularzPodzialu(w) {
  const { p } = w, { jak, w: od } = stanSerii(p, danePlanu()), caly = p.powtarzanie && (jak === 'cala' ? 'Wszystkie terminy' : jak === 'dalej' ? 'Wszystkie od ' + dataTxt(od.termin) : '');
  return `<form data-akcja="podzielNaKonta" data-id="${esc(w.klucz)}" novalidate autocomplete="off"><div class="dwa">
      <div><label for="p-drugie">Drugie konto</label><select id="p-drugie" name="p_drugie">${opcjeKont(null, innaKonta(p))}</select></div>
      <div><label for="p-z-drugiego">${czyWplyw(p.typ) ? 'Ile na nie wpłynie' : 'Ile z niego pójdzie'}</label><input id="p-z-drugiego" name="p_z_drugiego" inputmode="decimal" placeholder="mniej niż ${(w.zostalo / 100).toFixed(2).replace('.', ',')}"></div></div>
      ${caly ? `<label for="p-zakres">Co podzielić</label><select id="p-zakres" name="p_zakres"><option value="">Tylko ${esc(dataTxt(w.kiedy))}</option><option value="caly">${esc(caly)}</option></select>` : ''}
      <small>Reszta zostaje na koncie ${esc(znajdz('KONTA', p.konto_id)?.nazwa || 'z planu')}. Każdą część oznaczysz jako zapłaconą osobno.</small>
      <div class="obok"><button class="glowny">Podziel</button></div></form>`;
}
const kontoPlatnosci = p => kontaAktywne().some(k => k.id === p.konto_id) ? p.konto_id : kontoDomyslne();
/** Ta sama waluta, a płatność nie może iść z konta, które sama zasila albo spłaca. */
const pasujeKonto = (k, p) => (k.waluta || 'PLN') === waluta(p) && k.id !== p.konto_dziecka_id && !(p.konto_do_id && k.splata_z);
const opcjeKont = (wybrane, lista = kontaAktywne()) => lista.map(k => `<option value="${esc(k.id)}"${k.id === wybrane ? ' selected' : ''}>${esc(k.nazwa)}</option>`).join('');

function znajdzOtwarta(el) {
  // Zakres dat pokazuje też odległe terminy, więc szukamy w całej serii.
  const w = otwarte('9999-12-31', wiersze('PLANOWANE').filter(p => el.dataset.id.startsWith(p.id + ':'))).find(x => x.klucz === el.dataset.id);
  if (!w) throw new Error('Ta płatność jest już załatwiona.');
  return w;
}
/** Zmiana jednego terminu. Stałe id: ten sam termin z dwóch telefonów to jeden wiersz. konto_id decyduje, kto go widzi. */
const wyjatek = (w, pola) => ({ tabela: 'PLANOWANE_WYJATKI', id: w.klucz, pola: { planowana_id: w.p.id, termin: w.termin, konto_id: w.p.konto_id, ...pola }, gdyCofniete: Object.fromEntries(Object.keys(pola).map(k => [k, null])) });

// shortcut: druga osoba nie widzi wpłaty z konta, którego nie widzi, więc wspólna płatność zostaje u niej zaległa; rozwiązać, gdy zacznie to przeszkadzać.
async function wplac(w, dane, calosc) {
  const { wpisy, wyjatki } = wplata(w, dane, calosc);
  await dodajWpisy(wpisy, wyjatki);
  otwarta = tryb = null;
}
/** Wpisy i zapamiętana kwota terminu, gotowe dla dodajWpisy(). Kieszonkowe zasila też konto dziecka. */
export function wplata(w, { kwota = w.zostalo, data = dzien(), konto_id = kontoPlatnosci(w.p) } = {}, calosc = false) {
  const { p } = w;
  if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
  if (!data || data > dzien()) throw new Error('Wybierz dzisiejszą albo wcześniejszą datę.');
  if (!konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
  if ((znajdz('KONTA', konto_id).waluta || 'PLN') !== waluta(p)) throw new Error('To konto ma inną walutę niż płatność.');
  // Zapamiętana kwota terminu: późniejsza zmiana ceny nie zrobi zaległości z tego, co już zapłacone.
  const wpis = { typ: p.typ, kwota, data, konto_id, kategoria_id: p.kategoria_id ?? null, osoba_id: p.osoba_id ?? null, nazwa: p.nazwa, planowana_id: p.id, planowany_termin: w.termin };
  // Cel i wyjątek w budżecie ma tylko wydatek.
  for (const k of p.typ === 'wydatek' ? ['filar', 'cel_id', 'tagi', 'opis'] : ['tagi', 'opis']) if (p[k]) wpis[k] = p[k];
  if (p.konto_do_id) {
    const [z, na] = przelew({ z: konto_id, na: p.konto_do_id, kwota, data, nazwa: p.nazwa });
    return { wpisy: [{ ...z, planowana_id: p.id, planowany_termin: w.termin }, na], wyjatki: [wyjatek(w, { kwota: calosc ? w.zaplacono + kwota : w.kwota })] };
  }
  return { wpisy: p.konto_dziecka_id ? kieszonkowe(wpis, p.konto_dziecka_id) : [wpis], wyjatki: [wyjatek(w, { kwota: calosc ? w.zaplacono + kwota : w.kwota })] };
}
const zFormularza = f => ({ kwota: grosze(f.p_ile.value), data: f.p_dnia.value, konto_id: f.p_konto.value });

// Dopiero przy użyciu: dodaj.js sam korzysta z tego pliku.
const formularz = () => import('./dodaj.js');
export const akcjePlatnosci = {
  async zmien(el) { (await formularz()).edytujSerie(el.dataset.id); },
  async kontoSerii(el) {
    const p = znajdz('PLANOWANE', el.dataset.id), konto = znajdz('KONTA', el.value);
    if (!konto) return;
    const { cofnij } = await zapisz(zmianySerii(p, { konto_id: konto.id }, null, danePlanu()));
    komunikat(`${p.nazwa}: konto ${konto.nazwa}`, cofnij);
  },
  otworz(el) { otwarta = otwarta === el.dataset.id ? null : el.dataset.id; tryb = null; },
  tryb(el) { tryb = tryb === el.dataset.wartosc ? null : el.dataset.wartosc; },
  async zaplacone(el) { const w = znajdzOtwarta(el); await wplac(w); },
  async czesc(f) { await wplac(znajdzOtwarta(f), zFormularza(f), false); },
  async calosc(el) { await wplac(znajdzOtwarta(el), zFormularza(el.form), true); },
  async podzielNaKonta(f) {
    const w = znajdzOtwarta(f), kwota = grosze(f.p_z_drugiego.value), konto_id = f.p_drugie.value, caly = f.p_zakres?.value === 'caly';
    const { cofnij } = await zapisz(podzialNaKonta(w, { kwota, konto_id, caly }, danePlanu()));
    otwarta = tryb = null;
    komunikat(`${w.p.nazwa}: ${kwotaTxt(kwota, waluta(w.p))} z konta ${znajdz('KONTA', konto_id).nazwa}`, cofnij);
  },
  async przeloz(f) {
    const w = znajdzOtwarta(f), na = f.p_na.value;
    if (!na || na < dzien()) throw new Error('Wybierz dzisiejszą albo późniejszą datę.');
    const { cofnij } = await zapisz([wyjatek(w, { przelozono_na: na })]);
    otwarta = tryb = null;
    komunikat(`${w.p.nazwa}: przełożone na ${dataTxt(na)}`, cofnij);
  },
  async pomin(el) {
    const w = znajdzOtwarta(el), { cofnij } = await zapisz([wyjatek(w, { status: 'pominieta' })]);
    otwarta = tryb = null;
    komunikat(`${w.p.nazwa}: pominięto termin ${dataTxt(w.termin)}`, cofnij);
  },
};

/** Zaległe na Start. */
export function kartaZaleglych(ile = Infinity) {
  const lista = otwarte().filter(zalega), vat = zwrotyVat().filter(spozniony);
  return `<section class="karta lista"><div class="naglowek"><h2>Zaległe</h2>${lista.length ? `<strong class="uwaga">${sumaTxt(lista)}</strong>` : ''}</div>
    ${lista.slice(0, ile).map(w => platnosc(w)).join('') + vat.map(wierszVat).join('') || '<p class="pusto">Nic nie zalega.</p>'}
    ${ile < Infinity ? `<a class="link" href="#planowane">${lista.length > ile ? `Wszystkie zaległe (${lista.length}) i planowane` : 'Planowane płatności'}</a>` : ''}</section>`;
}

function kartaFunduszu() {
  const od = ustawienie('fundusz_od', null), f = policzFundusz(od || dzien()), ILE = 6;
  if (!od && !f.lista.length) return '';
  return `<section class="karta lista"><div class="naglowek"><h2>Fundusz na rzadkie wydatki</h2>${od ? `<strong>${kwotaTxt(f.odlozone)}</strong>` : ''}</div>
    <p class="cichy">${od ? `Tyle powinno już czekać na koncie, więc Start nie pokazuje tego jako wolnych pieniędzy. Co miesiąc dochodzi ${kwotaTxt(f.miesiecznie)}.` : `Odkładaj ${kwotaTxt(f.miesiecznie)} miesięcznie, a roczne i jednorazowe płatności Cię nie zaskoczą. Aplikacja odejmie to od kwoty do wydania, bez przelewów.`}</p>
    ${f.lista.slice(0, ILE).map(({ w, miesiecznie, odlozone }) => `<div class="rzad"><span class="opis"><b>${esc(w.p.nazwa)}</b><small>${esc(dataTxt(w.kiedy))}, ${kwotaTxt(miesiecznie)} miesięcznie</small></span><strong>${od ? `${kwotaTxt(odlozone)} <small>z ${kwotaTxt(w.zostalo)}</small>` : kwotaTxt(w.zostalo)}</strong></div>`).join('') || '<p class="pusto">W planie nie ma teraz rzadkich wydatków.</p>'}
    ${f.lista.length > ILE ? `<small>I jeszcze ${f.lista.length - ILE}.</small>` : ''}
    ${kto.admin ? `<div class="obok">${przycisk(od ? 'Wyłącz fundusz' : 'Włącz fundusz', { akcja: 'fundusz' }, od ? 'ciemny' : 'glowny')}</div>` : ''}</section>`;
}

/** serie: wiersze PLANOWANE, w których jest jeszcze coś do zapłaty. */
function kartaSubskrypcji(serie) {
  const lista = serie.filter(p => czySubskrypcja(p) && !skonczona(p, dzien())).map(p => [p, rocznie(p)]), zl = ([p, r]) => wZlotych(r, waluta(p), kursy());
  if (!lista.length) return '';
  const rok = lista.reduce((s, x) => s + (zl(x) ?? 0), 0), bez = lista.filter(x => zl(x) === null).length;
  return `<section class="karta lista"><div class="naglowek"><h2>Subskrypcje</h2><strong>${kwotaTxt(Math.round(rok / 12))} <small>miesięcznie</small></strong></div><p class="cichy">Rocznie ${kwotaTxt(rok)}.${bez ? ` Bez kursu, poza sumą: ${bez}.` : ''}</p>
    ${lista.sort((a, b) => (zl(b) ?? 0) - (zl(a) ?? 0)).map(([p, r]) => `<button type="button" class="rzad" data-akcja="zmien" data-id="${esc(p.id)}"><span class="opis"><b>${esc(p.nazwa)}</b><small>${esc(odstepTxt(p))} ${kwotaTxt(p.kwota, waluta(p))}</small></span><strong>${kwotaTxt(r, waluta(p))} <small>rocznie</small></strong>${ikona('prawo', 20)}</button>`).join('')}</section>`;
}

// ---------- serie ----------

/** Seria do zmiany albo usunięcia. Ekran musi mieć akcje z `akcjePlatnosci`. */
export const wierszSerii = p => `<button type="button" class="rzad" data-akcja="zmien" data-id="${esc(p.id)}"><span class="opis"><b>${esc(p.nazwa)}</b><small>${esc(odstepTxt(p) + (p.powtarzanie ? '' : ', ' + dataTxt(p.termin)) + (p.liczba_rat ? ', razy: ' + p.liczba_rat : '') + (czySubskrypcja(p) ? ', subskrypcja' : '') + (skonczona(p, dzien()) ? ', zakończone' : p.koniec ? ', do ' + dataTxt(p.koniec) : ''))}</small></span><strong>${czyWplyw(p.typ) ? '+' : ''}${kwotaTxt(p.kwota, waluta(p))}</strong>${ikona('prawo', 20)}</button>`;

// ---------- zakres dat ----------

const OKRESY = [['', 'Najbliższe'], ['miesiac', 'Ten miesiąc'], ['dwa', 'Ten i następny'], ['kwartal', 'Następny kwartał'], ['wlasny', 'Od–do']];
let okres = '', wlasny = null; // wlasny: { od, doDnia }
const zakres = () => okres === 'wlasny' ? wlasny : zakresPlanu(okres, dzien());
const sekcja = (tytul, w) => w.length ? `<section class="karta lista"><div class="naglowek"><h2>${esc(tytul)}</h2><strong>${sumaTxt(w)}</strong></div>${w.map(x => wiersz(x)).join('')}</section>` : '';
// Podaje je skrzynka.js. Import w tę stronę zrobiłby pętlę między ekranami.
export let zwrotyVat = () => [];
export const ustawZwrotyVat = f => { zwrotyVat = f; };
/** Zwrot VAT zapisuje się razem z ratami, przy zatwierdzeniu rozliczenia z mamą. */
const wierszVat = w => `<div class="platnosc${w.kiedy < dzien() ? ' zalegle wplywa' : ''}"><a class="rzad" href="#skrzynka"><span class="znak uwaga">${ikona('dlon')}</span><span class="opis"><b>Zwrot VAT od mamy</b><small>${esc(kiedyTxt(w.kiedy))}<br>${esc(`Obniży przelew za ${nazwaMiesiaca(w.miesiac)}${w.wToku ? ', jeszcze w toku' : ''}. Dotknij, żeby rozliczyć.`)}</small></span><strong class="wplyw">+${kwotaTxt(w.zostalo)}</strong></a></div>`;
/** Reszta limitu: płaci się ją zwykłymi zakupami, więc nie ma przycisków. */
function wierszLimitu(w) {
  const { k, kwota } = w.limit, glowna = k.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k;
  return `<div class="platnosc"><a class="rzad" href="#budzet"><span class="znak k-${esc(glowna.grupa)}">${ikona(glowna.ikona)}</span><span class="opis"><b>${esc(k.nazwa)}</b><small>${w.czesc ? 'Część limitu' : 'Zostało z limitu'} ${kwotaTxt(kwota)}<br>${esc(w.czesc ? 'na dni do ' + dataTxt(w.kiedy) : nazwaMiesiaca(w.miesiacLimitu))}</small></span><strong class="wyplyw">${kwotaTxt(w.zostalo, waluta(w.p))}</strong></a></div>`;
}
const wiersz = (w, gdzie) => w.limit ? wierszLimitu(w) : w.miesiac ? wierszVat(w) : platnosc(w, gdzie);
const poTerminie = (a, b) => a.kiedy.localeCompare(b.kiedy);
const zalegleWplywy = () => sekcja('Zaległe wpływy', otwarte().filter(spozniony).sort(poTerminie));
function najblizsze() {
  const lista = otwarte(), { wyplata, koniec } = doWyplaty(lista, dzien()), wydatki = lista.filter(w => !czyWplyw(w.p.typ) && !zalega(w));
  return `${sekcja(wyplata ? 'Do wypłaty ' + dataTxt(wyplata) : 'Najbliższe 30 dni', wydatki.filter(w => w.kiedy <= koniec))}${sekcja('Później', wydatki.filter(w => w.kiedy > koniec))}${sekcja('Zakupy z limitów do ' + dataTxt(koniec), zLimitow(koniec))}${sekcja('Wpływy', [...lista.filter(w => czyWplyw(w.p.typ)), ...zwrotyVat()].filter(w => !spozniony(w)).sort(poTerminie))}`;
}
/** Płatności z wybranego zakresu, osobno na każdy miesiąc. Zaległe mają swoją kartę. */
function zZakresu() {
  const o = zakres(), lista = otwarte(o.doDnia).filter(w => w.kiedy >= o.od && w.kiedy >= dzien()), wydatki = lista.filter(w => !czyWplyw(w.p.typ)), wplywy = [...lista.filter(w => czyWplyw(w.p.typ)), ...zwrotyVat().filter(w => w.kiedy >= o.od && w.kiedy >= dzien() && w.kiedy <= o.doDnia)].sort(poTerminie), limity = zLimitow(o.doDnia).filter(w => w.kiedy >= o.od);
  return `${wydatki.length || wplywy.length || limity.length ? '' : `<section class="karta"><h2>${esc(zakresTxt(o))}</h2><p class="pusto">W tym okresie nic nie czeka.</p></section>`}${kartaZaleglych()}${zalegleWplywy()}
    ${[...new Set(wydatki.map(w => w.kiedy.slice(0, 7)))].map(m => sekcja('Do zapłaty: ' + nazwaMiesiaca(m), wydatki.filter(w => w.kiedy.startsWith(m)))).join('')}${sekcja('Zakupy z limitów', limity)}${sekcja('Wpływy', wplywy)}`;
}

export const ekran = {
  tytul: 'Planowane',
  render() {
    // Serie, w których jest jeszcze coś otwartego.
    const serie = [...new Set(wszystkie(dzien(DALEKO)).filter(w => w.otwarte).map(w => w.p))].sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
    if (!serie.length) return `${kartaPieniedzy(false)}<section class="karta"><p class="pusto">Dodaj rachunki, raty i wypłatę. Aplikacja przypilnuje terminów i odejmie je od kwoty do wydania.</p></section>${przycisk('Dodaj planowaną', { akcja: 'nowa' }, 'glowny')}`;
    return `${kartaPieniedzy()}${przycisk('Dodaj planowaną', { akcja: 'nowa' }, 'glowny')}
    ${naKarcie || !pieniadzePodReka().konta.length ? wyborOkresu() : ''}
    <div class="siatka">${okres ? zZakresu() : kartaZaleglych() + zalegleWplywy() + najblizsze()}${kartaFunduszu()}${kartaSubskrypcji(serie)}
    <section class="karta lista"><div class="naglowek"><h2>Cały plan</h2></div>${serie.map(wierszSerii).join('')}</section></div>`;
  },
  akcje: {
    ...akcjePlatnosci,
    async fundusz() {
      const od = ustawienie('fundusz_od', null), { cofnij } = await zapiszUstawienie('fundusz_od', od ? null : dzien());
      komunikat(od ? 'Fundusz wyłączony' : 'Fundusz włączony, kwota na Starcie jest teraz mniejsza', cofnij);
    },
    naKarcie(el) { naKarcie = el.dataset.wartosc; },
    kontoPlanu(el) { kontoPlanu = kontoPlanu === el.dataset.id ? null : el.dataset.id; otwarta = tryb = null; },
    dzienPlanu(el) { dzienPlanu = dzienPlanu === el.dataset.id ? null : el.dataset.id; otwarta = tryb = null; },
    miesiac(el) { miesiac = sasiedni(miesiac || dzien().slice(0, 7), Number(el.dataset.o)); dzienPlanu = null; },
    async nowa() { (await formularz()).nowaWPlanie(); },
    okres(el) {
      if (el.dataset.wartosc === 'wlasny') wlasny ||= zakresPlanu(okres && okres !== 'wlasny' ? okres : 'miesiac', dzien());
      okres = el.dataset.wartosc;
    },
    wlasny(f) {
      const od = f.p_od.value, doDnia = f.p_do.value;
      if (!od || !doDnia || od > doDnia) throw new Error('Wybierz dwa dni, od wcześniejszego do późniejszego.');
      if (doDnia > dzien(DALEKO)) throw new Error('Wybierz zakres w ciągu najbliższych 10 lat.');
      wlasny = { od, doDnia };
      f.reset();
    },
  },
};
