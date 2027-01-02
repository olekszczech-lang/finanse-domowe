// Okno nagrywania i karta GLOSOWKI. Zdanie rozbiera js/glos.js, a wypełnia nim formularz dodaj.js.
import { wiersze, zapisz, kto } from '../dane.js';
import { esc, przycisk } from '../util.js';
import { ikona } from '../ikony.js';
import { pytajnik } from './instrukcje.js';
import { kontoDomyslne } from './wpisy.js';
import { wersja } from './ustawienia.js';

const okno = document.getElementById('glos'), Mowa = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
const BLEDY = {
  'no-speech': 'Nic nie słychać. Spróbuj jeszcze raz.',
  'not-allowed': 'Przeglądarka nie ma dostępu do mikrofonu. Włącz go w uprawnieniach strony albo wpisz zdanie poniżej.',
  network: 'Rozpoznawanie mowy wymaga internetu. Możesz wpisać zdanie poniżej.',
};
let mowa = null, gotowe = null, poczatek = '';

function stan(napis, slucha = false) {
  okno.querySelector('#gl-stan').textContent = napis;
  const mikrofon = okno.querySelector('[data-mow]');
  mikrofon.classList.toggle('slucha', slucha);
  mikrofon.ariaLabel = slucha ? 'Zakończ mówienie' : 'Mów';
}
const przerwij = () => { const m = mowa; mowa = null; m?.abort(); };
function oddaj() {
  const tekst = okno.querySelector('input').value.trim(), f = gotowe;
  if (!tekst) return stan('Powiedz albo wpisz zdanie.');
  okno.close();
  f([poczatek, tekst].filter(Boolean).join(', '));
}
function nagrywaj() {
  const m = mowa = new Mowa(), pole = okno.querySelector('input');
  let blad = '';
  m.lang = 'pl-PL';
  m.interimResults = true;
  pole.value = '';
  // Zdarzenia przerwanego nagrania nie mogą ruszyć okna otwartego na nowo.
  m.onresult = z => { if (m === mowa) pole.value = [...z.results].map(x => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim(); };
  m.onerror = z => { blad = z.error; };
  m.onend = () => {
    if (m !== mowa) return;
    mowa = null;
    if (pole.value) return oddaj();
    stan(BLEDY[blad] || (blad && blad !== 'aborted' ? 'Nagranie się nie udało. Spróbuj jeszcze raz albo wpisz zdanie.' : 'Dotknij mikrofonu i mów.'));
    if (blad && !['no-speech', 'aborted', 'not-allowed'].includes(blad)) zapiszGlosowke(crypto.randomUUID(), { tekst: '', powod: 'mikrofon', brakuje: blad });
  };
  stan('Słucham…', true);
  try { m.start(); } catch { mowa = null; stan('Dotknij mikrofonu i mów.'); }
}

/** Otwiera okno i od razu słucha. `dotad`: wcześniejsze zdanie, do którego dopowiadasz resztę. */
export function sluchaj(f, dotad = '') {
  gotowe = f;
  poczatek = dotad;
  const czeka = wiersze('GLOSOWKI').filter(g => g.status === 'nowe').length;
  okno.innerHTML = `<div class="naglowek"><h2 id="gl-tytul">${dotad ? 'Dopowiedz resztę' : 'Powiedz transakcję'}</h2>${przycisk('Zamknij', { zamknij: '' })}</div>
    <div class="gl-tresc"><button type="button" class="gl-mikrofon" data-mow autofocus aria-label="Mów"${Mowa ? '' : ' hidden'}>${ikona('mikrofon', 48)}</button>
    <p id="gl-stan" role="status"></p>
    ${dotad ? `<small>Dotąd: „${esc(dotad)}”</small>` : ''}
    <form method="dialog"><input name="gl_tekst" aria-label="Zdanie" autocomplete="off" maxlength="300" placeholder="${dotad ? 'np. kategoria spożywcze' : 'np. wydatek Żabka 13,27 kategoria spożywcze'}"><button class="glowny">Dalej</button></form>
    <div class="gl-pomoc">${pytajnik('glos')}<small>${dotad ? 'Powiedz tylko to, czego brakuje.' : 'Nic nie zapisze się samo. Najpierw zobaczysz wypełniony formularz.'}${czeka ? ` Głosówki czekające na poprawę rozpoznawania: ${czeka}.` : ''}</small></div></div>`;
  okno.showModal();
  if (Mowa) nagrywaj(); else stan('Ta przeglądarka nie rozpoznaje mowy. Wpisz zdanie albo podyktuj je mikrofonem na klawiaturze.');
}
okno.addEventListener('click', z => {
  if (z.target === okno || z.target.closest('[data-zamknij]')) return okno.close();
  if (z.target.closest('[data-instrukcja]')) { przerwij(); stan('Dotknij mikrofonu i mów.'); }
  if (!z.target.closest('[data-mow]')) return;
  if (mowa) mowa.stop(); else nagrywaj();
});
okno.addEventListener('submit', z => { z.preventDefault(); oddaj(); });
okno.addEventListener('input', () => { if (mowa) { przerwij(); stan('Popraw zdanie i dotknij „Dalej”.'); } });
okno.addEventListener('close', przerwij);
addEventListener('hashchange', () => okno.close());

/** Nieudana głosówka. Claude czyta je w Arkuszu i poprawia na ich podstawie js/glos.js. `konto_id` decyduje, czy widzi ją druga osoba. */
export const zapiszGlosowke = (id, pola) => zapisz([{ tabela: 'GLOSOWKI', id, pola: { konto_id: kontoDomyslne() ?? null, ...pola, status: 'nowe', osoba_id: kto.osoba_id, wersja, dodano: new Date().toISOString() } }]);
