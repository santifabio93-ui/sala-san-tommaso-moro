// Collega un evento del calendario al film della programmazione: stesso giorno e titolo del film dentro il titolo dell'evento.
// Funzioni pure, senza dipendenze: si provano con node tests/test_film_evento.mjs
const piano = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
export const NOME_CINEMA = /cinema|proiezion|cineforum/i;

// «film» sono solo i film veri: per teatro, danza e concerti la scheda di richiesta serve ancora
export function filmDellEvento(b, proiezioni, film) {
  const titolo = ` ${piano(b.titolo)} `;
  for (const p of proiezioni || []) {
    if (p.data !== b.data) continue;
    const f = (film || []).find((x) => x.id === p.film_id), t = f && piano(f.titolo);
    if (t && t.length >= 4 && titolo.includes(` ${t} `)) return { film: f, proiezione: p };
  }
  return null;
}
