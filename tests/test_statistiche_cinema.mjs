// Le statistiche contano solo il cinema: teatro e danza dei C1 restano fuori.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const riga = (i) => { const r = src.split("\n").find((x) => x.startsWith(i)); assert.ok(r, i); return r; };
const periodo = src.match(/function c1Periodo\(\) \{[\s\S]*?\n\}/)[0];
const crea = new Function("S", "TODAY", "addDays", "filmOfC1", "isFilm", `${riga("const c1DiCinema")}\n${periodo}\nreturn { c1DiCinema, c1Periodo };`);
const c = (titolo, tipo_evento, data, spettatori = 10) => ({ titolo, tipo_evento, data, spettatori, lordo: 50 });
const S = { stPeriod: "12m", c1: [
  c("Santiago", "Cinema", "2026-11-15"), c("No Xe Vero", "Teatro Prosa", "2026-11-07"), c("Danza", "Balletto Classico e Moderno", "2026-02-08"),
  c("Senza tipo, film", "", "2026-10-01"), c("Senza tipo, teatro", "", "2026-10-02"), c("Vecchio film", "Cinema", "2025-03-01"), c("Vecchio teatro", "Teatro Prosa", "2025-03-02"), c("Vuoto", "Cinema", "2026-05-01", 0),
] };
S.c1[7].lordo = 0;
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const { c1Periodo } = crea(S, "2026-12-31", addDays, (x) => (x.tipo_evento ? null : { film: x.titolo.endsWith("film") }), (f) => f.film);
const titoli = (a) => a.map((x) => x.titolo);
let r = c1Periodo();
assert.deepEqual(titoli(r.list), ["Santiago", "Senza tipo, film"]);
assert.deepEqual(titoli(r.prev), ["Vecchio film"]);
assert.equal(r.esclusi, 3);
S.stPeriod = "2025"; r = c1Periodo();
assert.deepEqual(titoli(r.list), ["Vecchio film"]); assert.equal(r.esclusi, 1);
S.stPeriod = "tutto"; r = c1Periodo();
assert.equal(r.list.length, 3); assert.equal(r.esclusi, 4);
console.log("OK statistiche solo cinema");
