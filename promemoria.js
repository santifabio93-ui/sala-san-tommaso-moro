// «Da fare» in La Sala oggi: le voci uguali diventano una sola riga e quello che può aspettare va in fondo.
// Funzioni pure, senza dipendenze: si provano con node tests/test_semplificazioni.mjs
const PESO = { ko: 0, warn: 1, info: 2 };

// voci con lo stesso «gruppo.k»: una riga sola con il conto, le singole voci restano dentro «voci»
export function raggruppa(cose) {
  const out = [], visti = new Map();
  for (const c of cose) {
    const k = c.gruppo && c.gruppo.k;
    if (!k) { out.push(c); continue; }
    if (!visti.has(k)) { const g = { ...c, voci: [] }; visti.set(k, g); out.push(g); }
    const g = visti.get(k);
    g.voci.push(c);
    if (PESO[c.liv] < PESO[g.liv]) g.liv = c.liv;
    if (c.entro && (!g.entro || c.entro < g.entro)) { g.entro = c.entro; g.quando = c.quando; }
  }
  return out.map((g) => {
    if (!g.voci) return g;
    if (g.voci.length === 1) return g.voci[0];
    return { k: g.gruppo.k, liv: g.liv, entro: g.entro, quando: g.quando, testo: g.gruppo.testo(g.voci.length), link: g.gruppo.link || g.link, voci: g.voci };
  });
}

// subito: problemi, richieste a cui rispondere («subito») e scadenze entro «limite»; dopo: tutto il resto
export function dividi(cose, limite) {
  const subito = [], dopo = [];
  for (const c of cose) (c.subito || c.liv === "ko" || (c.liv === "warn" && c.entro && c.entro <= limite) ? subito : dopo).push(c);
  return { subito, dopo };
}
