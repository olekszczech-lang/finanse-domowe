const ZNAKI = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Każdy tekst wstawiany do HTML przechodzi przez esc(). */
export const esc = t => String(t ?? '').replace(/[&<>"']/g, z => ZNAKI[z]);

/** RRRR-MM-DD w czasie lokalnym (toISOString po północy dałoby wczoraj). */
export function dzien(przesuniecie = 0) {
  const d = new Date();
  d.setDate(d.getDate() + przesuniecie);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

let czas;
/** Dymek na dole. cofnij: funkcja z dane.zapisz(). */
export function komunikat(tekst, cofnij, napis = 'Cofnij') {
  const el = document.getElementById('komunikat');
  clearTimeout(czas);
  const zamknij = () => { el.hidden = true; };
  el.innerHTML = `<span>${esc(tekst)}</span>${cofnij ? `<button type="button" class="cofnij">${esc(napis)}</button>` : ''}<button type="button" class="kwadrat" aria-label="Zamknij komunikat">✕</button>`;
  if (cofnij) el.querySelector('.cofnij').onclick = async () => { zamknij(); try { await cofnij(); } catch (e) { komunikat(e.message); } };
  el.lastElementChild.onclick = zamknij;
  el.hidden = false;
  czas = setTimeout(zamknij, 8000);
}

// Drobne elementy wspólne dla ekranów. `dane` trafia do akcji jako el.dataset.
const atrybuty = dane => Object.entries(dane).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
export const przycisk = (napis, dane, klasa = 'ciemny') => `<button type="button" class="${klasa}"${atrybuty(dane)}>${esc(napis)}</button>`;
/** opcje: [[wartosc, napis, klasa]], klasa niekonieczna */
export const wybor = (opcje, wybrana, dane, opis) => `<div class="wybor" role="group" aria-label="${esc(opis)}">${opcje.map(([w, n, klasa]) =>
  `<button type="button"${klasa ? ` class="${klasa}"` : ''} aria-pressed="${w === wybrana}"${atrybuty({ ...dane, wartosc: w })}>${esc(n)}</button>`).join('')}</div>`;
export const przelacznik = (napis, wlaczony, dane) => `<button type="button" role="switch" class="przelacznik" aria-checked="${!!wlaczony}"${atrybuty(dane)}><span>${esc(napis)}</span><i aria-hidden="true"></i></button>`;
