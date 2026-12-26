import { kontaAktywne, znajdz, zapisz, zapiszUstawienie, ustawienie, wczytajPlik, plikKopii, oglos, kto } from '../dane.js';
import { FILARY } from '../pieniadze.js';
import { polaczenie, zapomnij } from '../api.js';
import { stan, polacz, synchronizuj } from '../sync.js';
import * as db from '../db.js';
import { esc, dzien, komunikat, przycisk, wybor, przelacznik } from '../util.js';
import { ikona } from '../ikony.js';

export const PODZIAL = { potrzeby: 50, zachcianki: 30, majatek: 20 };
export const kluczKonta = () => 'konto_domyslne:' + kto.osoba_id;
export let wersja = '';
globalThis.caches?.keys().then(k => { wersja = k.find(n => n.startsWith('finanse-domowe-'))?.slice(15) || ''; }).catch(() => {});

function podzial() {
  const p = ustawienie('podzial', PODZIAL), suma = p.potrzeby + p.zachcianki + p.majatek;
  return `<section class="karta"><h2>Podział budżetu</h2>${Object.entries(FILARY).map(([f, n]) => `<div class="krok"><b class="k-${f}">${n}</b>
    ${kto.admin ? `<button type="button" class="kwadrat ciemny" aria-label="${n} mniej" data-akcja="krok" data-filar="${f}" data-o="-5">${ikona('minus', 20)}</button>` : ''}
    <strong>${p[f]}%</strong>
    ${kto.admin ? `<button type="button" class="kwadrat ciemny" aria-label="${n} więcej" data-akcja="krok" data-filar="${f}" data-o="5">${ikona('plus', 20)}</button>` : ''}</div>`).join('')}
    <p role="status" class="${suma === 100 ? 'cichy' : 'uwaga'}">Razem ${suma}%${suma === 100 ? '' : '. Popraw, żeby wyszło 100%.'}</p></section>`;
}

function osoby() {
  const pole = (id, etykieta, opis) => `<form data-akcja="osoba" data-id="${id}"><label for="${id}">${etykieta}</label><div class="obok"><input id="${id}" name="${id}" maxlength="40" required value="${esc(znajdz('OSOBY', id)?.nazwa)}" placeholder="Imię"${kto.admin ? '' : ' readonly'}>${kto.admin ? '<button class="ciemny">Zapisz</button>' : ''}</div><small>${opis}</small></form>`;
  return `<section class="karta"><h2>Osoby</h2>${pole('osoba-1', 'Właściciel', 'Pełny dostęp')}${pole('osoba-2', 'Druga osoba', 'Dodaje wpisy, widzi konta wspólne, dzieci i swoje')}
    ${kto.admin ? przelacznik('Druga osoba widzi też moje konta', ustawienie('partner_widzi_wszystko', false), { akcja: 'zgoda' }) : ''}</section>`;
}

function arkusz() {
  if (!polaczenie()) return `<section class="karta"><h2>Arkusz Google</h2><p class="cichy">Bez połączenia dane są tylko na tym urządzeniu.</p>
    <form data-akcja="polacz"><label for="url">Adres aplikacji internetowej</label><input id="url" name="url" type="url" required autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec">
    <label for="token">Token</label><input id="token" name="token" type="password" required autocomplete="off"><button class="glowny">Połącz</button></form></section>`;
  const opis = stan.trwa ? 'Synchronizuję…' : stan.blad ? stan.blad : stan.ostatnio ? 'Połączono, ostatnio o ' + stan.ostatnio.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : 'Połączono';
  return `<section class="karta"><h2>Arkusz Google</h2><p role="status" class="${stan.blad ? 'uwaga' : 'cichy'}">${esc(opis)}${stan.czeka ? `. Czeka na wysłanie: ${stan.czeka}` : ''}</p>
    ${stan.odrzucone ? `<p class="uwaga">Arkusz odrzucił zmiany: ${stan.odrzucone}. Możesz spróbować jeszcze raz albo przywrócić wersję z Arkusza.</p><div class="obok">${przycisk('Spróbuj jeszcze raz', { akcja: 'ponow' })}${przycisk('Przywróć z Arkusza', { akcja: 'porzuc' })}</div>` : ''}
    <div class="obok">${przycisk('Synchronizuj teraz', { akcja: 'synchronizuj' })}${przycisk('Odłącz urządzenie', { akcja: 'odlacz' })}</div></section>`;
}

const PRZYPOMNIENIA = { zalegle: 'Codziennie, dopóki coś jest zaległe', przed: '3 dni przed terminem', dzis: 'W dniu płatności', tydzien: 'Podsumowanie w niedzielę', wplywy: 'Codziennie, gdy wypłata albo inny wpływ się spóźnia' };
function przypomnienia() {
  const p = ustawienie('przypomnienia', {});
  return `<section class="karta"><h2>Przypomnienia na Telegramie</h2>${ustawienie('telegram', false) ? '<p class="cichy">Połączono. Wiadomość przychodzi około 8:00.</p>'
    : '<p class="cichy">Przyjdą dopiero po połączeniu bota. <a href="https://github.com/olekszczech-lang/finanse-domowe/blob/main/apps-script/WDROZENIE.md#5-przypomnienia-na-telegramie-niekonieczne-5-minut" target="_blank" rel="noopener">Instrukcja krok po kroku</a></p>'}
    ${Object.entries(PRZYPOMNIENIA).map(([id, n]) => przelacznik(n, p[id] ?? true, { akcja: 'przypomnienie', id })).join('')}</section>`;
}

export const ekran = {
  tytul: 'Ustawienia',
  render() {
    const konta = kontaAktywne().map(k => [k.id, k.nazwa]);
    return `<div class="siatka">${arkusz()}${podzial()}
    <section class="karta"><h2>Dodawanie transakcji</h2><span class="etykieta">Konto wybrane na start</span>${konta.length ? wybor(konta, ustawienie(kluczKonta(), konta[0][0]), { akcja: 'domyslne' }, 'Konto wybrane na start') : '<p class="cichy">Najpierw dodaj konto.</p>'}</section>
    ${osoby()}${kto.admin ? przypomnienia() : ''}
    <section class="karta"><h2>Dane</h2><button type="button" class="link" data-akcja="kopia">Pobierz kopię danych</button>
      <label class="link">Wczytaj plik startowy albo kopię<input type="file" accept=".json,application/json" data-zmiana="plik" class="tylko-czytnik"></label>
      <p class="cichy">Wczytanie dodaje brakujące wpisy i nie zmienia tych, które już są.</p>${wersja ? `<p class="cichy">Wersja aplikacji: ${esc(wersja)}</p>` : ''}</section>
    <section class="karta"><h2>Pozostałe połączenia</h2><p class="cichy">Panel z paragonami łączy się w zakładce <a href="#skrzynka">Paragony</a>. OKX i ceny monet są w zakładce <a href="#krypto">Krypto</a>. One River pojawi się tutaj razem ze swoim modułem.</p></section></div>`;
  },
  akcje: {
    async krok(el) {
      const p = { ...ustawienie('podzial', PODZIAL) }, f = el.dataset.filar;
      p[f] = Math.min(100, Math.max(0, p[f] + Number(el.dataset.o)));
      await zapiszUstawienie('podzial', p);
    },
    async domyslne(el) { await zapiszUstawienie(kluczKonta(), el.dataset.wartosc); },
    async przypomnienie(el) {
      const p = ustawienie('przypomnienia', {}), id = el.dataset.id;
      await zapiszUstawienie('przypomnienia', { ...p, [id]: !(p[id] ?? true) });
    },
    async zgoda() { await zapiszUstawienie('partner_widzi_wszystko', !ustawienie('partner_widzi_wszystko', false)); },
    async osoba(form) {
      const id = form.dataset.id, nazwa = form.elements[id].value.trim();
      if (!kto.admin || !nazwa) return;
      komunikat('Zapisano: ' + nazwa, (await zapisz([{ tabela: 'OSOBY', id, pola: { nazwa, rola: 'domownik' } }])).cofnij);
    },
    async polacz(form) { await polacz(form.url.value, form.token.value); form.reset(); komunikat('Połączono z Arkuszem'); },
    synchronizuj() { synchronizuj(); },
    async ponow() { await db.ponowOdrzucone(); synchronizuj(); },
    async porzuc() { await db.porzucOdrzucone(); await oglos('pobranie'); synchronizuj(); },
    async odlacz() {
      const niewyslane = stan.czeka + stan.odrzucone;
      if (!confirm(niewyslane ? `Niewysłane zmiany: ${niewyslane}. Po odłączeniu przepadną. Odłączyć i usunąć dane z tego urządzenia?` : 'Usunąć dane i token z tego urządzenia? W Arkuszu wszystko zostanie.')) return;
      zapomnij();
      await db.wyczysc();
      location.reload();
    },
    kopia() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([plikKopii()], { type: 'application/json' }));
      a.download = `finanse-domowe-${dzien()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    },
    async plik(el) {
      const tekst = await el.files[0]?.text();
      el.value = '';
      if (tekst === undefined) return;
      const ile = await wczytajPlik(tekst);
      komunikat(ile ? `Dodano wpisy: ${ile}` : 'Wszystko z tego pliku już tu jest.');
    },
  },
};
