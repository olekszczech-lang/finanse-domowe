// Pole u góry na laptopie: "biedronka 84,20" + Enter.
import { wiersze, mapa, znajdz, kontaAktywne } from '../dane.js';
import { grosze, kwotaTxt } from '../pieniadze.js';
import { podpowiedz, rozbierz, tagZNazwy } from '../transakcje.js';
import { esc, dzien, komunikat } from '../util.js';
import { kontoDomyslne, osobyRozliczen, dlaKogo, typWpisu, kategorieDla, opcjeKategorii, dodajWpisy, mimoPowtorki } from './wpisy.js';
import { nazwaZastepcza } from './dodaj.js';

const form = document.getElementById('szybkie'), pole = form.elements.szybki, podglad = document.getElementById('podglad');
let reczne = {}, trwa = false; // wybory z podglądu wygrywają z rozpoznanymi

function wpis() {
  const r = rozbierz(pole.value, kontaAktywne(), wiersze('OSOBY'));
  return { ...r, kwota: grosze(r.kwota), konto_id: r.konto_id || kontoDomyslne(), kategoria_id: podpowiedz(r.nazwa, r.rodzaj, wiersze('TRANSAKCJE'), mapa('KATEGORIE')), ...reczne };
}
function rysuj() {
  podglad.hidden = !pole.value.trim();
  if (podglad.hidden) { reczne = {}; return; }
  const w = wpis(), osoby = osobyRozliczen();
  podglad.innerHTML = `<p><b>${esc(w.nazwa || nazwaZastepcza(w.rodzaj, w.osoba_id, w.kategoria_id))}</b> <strong class="${w.kwota ? '' : 'uwaga'}">${w.kwota ? (w.rodzaj === 'przychod' ? '+' : '') + kwotaTxt(w.kwota, znajdz('KONTA', w.konto_id)?.waluta) : 'dopisz kwotę'}</strong>
    <small>${w.osoba_id ? 'Rozliczenie, poza budżetem 50/30/20.' : w.kategoria_id ? '' : 'Nie znam tej nazwy, wybierz kategorię.'}</small></p>
    <div class="obok"><select name="kategoria_id" aria-label="Kategoria"><option value="">Bez kategorii</option>${opcjeKategorii(kategorieDla(w.rodzaj), w.kategoria_id)}</select>
    <select name="konto_id" aria-label="Konto">${kontaAktywne().map(k => `<option value="${esc(k.id)}"${k.id === w.konto_id ? ' selected' : ''}>${esc(k.nazwa)}</option>`).join('')}</select>
    ${osoby.length ? `<select name="osoba_id" aria-label="Rozliczenie"><option value="">Dla domu</option>${osoby.map(o => `<option value="${esc(o.id)}"${o.id === w.osoba_id ? ' selected' : ''}>${esc(w.rodzaj === 'przychod' ? 'Oddaje: ' + o.nazwa : dlaKogo(o))}</option>`).join('')}</select>` : ''}</div>`;
}

export function uruchom() {
  form.addEventListener('input', z => { if (z.target !== pole) reczne[z.target.name] = z.target.value || null; rysuj(); });
  form.addEventListener('keydown', z => { if (z.key === 'Escape') { pole.value = ''; rysuj(); pole.focus(); } });
  form.addEventListener('submit', async z => {
    z.preventDefault();
    if (trwa) return;
    trwa = true;
    try {
      const { rodzaj, nazwa, ...w } = wpis();
      if (!(w.kwota > 0)) throw new Error('Dopisz kwotę, na przykład: biedronka 84,20.');
      if (!w.konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      const typ = typWpisu(rodzaj, w.osoba_id);
      if (typ === 'pozyczka-udzielona' && !w.kategoria_id) throw new Error('Wybierz kategorię. Pożyczka i tak nie wejdzie do budżetu.');
      if (!mimoPowtorki({ ...w, typ, data: dzien() })) return;
      await dodajWpisy([{ ...w, typ, data: dzien(), nazwa: nazwa || nazwaZastepcza(rodzaj, w.osoba_id, w.kategoria_id), ...(tagZNazwy(nazwa) && { tagi: tagZNazwy(nazwa) }) }]);
      pole.value = '';
      rysuj();
      pole.focus();
    } catch (e) { komunikat(e.message); } finally { trwa = false; }
  });
}
