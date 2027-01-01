// Subkonto: zwykłe konto z polem `nadrzedne_id`, np. „OKX Pay” w koncie OKX. Bez DOM i bez bazy.

/** Puste subkonto, np. na krótki termin w banku. Konto główne zachowuje swoje wpisy i saldo. pola: z zmianaRodzaju(). */
export const noweSubkonto = (k, nazwa, { dzis, ile, pola }) => ({ tabela: 'KONTA', pola: { nazwa: `${k.nazwa} ${nazwa}`, nadrzedne_id: k.id, waluta: k.waluta || 'PLN', saldo_startowe: 0, data_salda: dzis, wlasciciel_id: k.wlasciciel_id, ...pola, ukryte: false, kolejnosc: (k.kolejnosc ?? 0) + 0.5 + ile / 100 }, gdyCofniete: { ukryte: true } });

/**
 * Zmiany dla dane.zapisz(): konto k staje się subkontem, a nad nim powstaje nowe konto główne o starej nazwie i saldzie 0.
 * Dzięki temu wpisy, saldo, plan i rozpoznawanie karty zostają przy subkoncie bez przepisywania transakcji. Do głównego przechodzą operacje krypto.
 */
export function wydziel(k, nazwa, { id, dzis, operacje }) {
  const zmiany = [
    { tabela: 'KONTA', id, pola: { nazwa: k.nazwa, waluta: k.waluta || 'PLN', saldo_startowe: 0, data_salda: dzis, wlasciciel_id: k.wlasciciel_id, do_wydania: false, ukryte: false, kolejnosc: k.kolejnosc ?? 0 }, gdyCofniete: { ukryte: true } },
    { tabela: 'KONTA', id: k.id, pola: { nazwa: `${k.nazwa} ${nazwa}`, nadrzedne_id: id, kolejnosc: (k.kolejnosc ?? 0) + 0.5 } },
  ];
  for (const o of operacje) {
    // Ręczna „Płatność kartą” zostaje przy karcie, bo PIT-38 szuka jej pary wśród zakupów z tego samego konta.
    const pola = { ...(o.konto_id === k.id && o.rodzaj !== 'platnosc' ? { konto_id: id } : {}), ...(o.konto_za_id === k.id ? { konto_za_id: id } : {}) };
    if (Object.keys(pola).length) zmiany.push({ tabela: 'KRYPTO_OPERACJE', id: o.id, pola });
  }
  return zmiany;
}
