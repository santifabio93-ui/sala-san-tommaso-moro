// Movimenti inseriti nell'app: lettura dei campi e nomi dei settori.
import assert from "node:assert/strict";
import { leggiImporto, componiMovimento, nomiSettori, SETTORI, CATEGORIE } from "../movimenti.js";
import { readFileSync } from "node:fs";
for (const [t, v] of [["120,50", 120.5], ["1.234,50", 1234.5], ["1234.5", 1234.5], ["1.234", 1234], ["€ 12", 12], ["", null], ["abc", null], ["-5", null], ["1,234", null], ["1e3", null]]) assert.equal(leggiImporto(t), v, t);
const campi = { verso: "uscita", data: "2027-01-10", anno: "2026", importo: "20,00", settore: "4", categoria: "U08", descrizione: " Enel ", controparte: "", documento: "870", evento: "", note: "" };
const { riga } = componiMovimento(campi, SETTORI);
assert.deepEqual([riga.entrate, riga.uscite, riga.anno, riga.cod_settore, riga.settore, riga.descrizione, riga.controparte, riga.conta_comunque], [0, 20, 2026, 4, "Costi struttura sala", "Enel", "Enel", false]);
for (const k of [{ data: "1202-06-17" }, { data: "" }, { importo: "0" }, { settore: "" }, { categoria: "" }, { categoria: "E01" }, { descrizione: " " }, { anno: "26" }]) assert.ok(componiMovimento({ ...campi, ...k }, SETTORI).errore, JSON.stringify(k));
assert.equal(componiMovimento({ ...campi, verso: "entrata", categoria: "E01" }, SETTORI).riga.entrate, 20);
assert.equal(nomiSettori([{ cod_settore: 104, settore: "Musica e cori" }, { cod_settore: 103, settore: "Altro", movimento_app_id: "x" }])[104], "Musica e cori");
assert.equal(nomiSettori([{ cod_settore: 103, settore: "Altro", movimento_app_id: "x" }])[103], "Teatro");
// gli stessi codici e nomi dello script Google: altrimenti nel bilancio i gruppi si sdoppiano
const gs = readFileSync(new URL("../google-apps-script/Sincronizzazione.gs", import.meta.url), "utf8");
const prendi = (n) => new Function("return " + gs.match(new RegExp(`const ${n} = (\\{[\\s\\S]*?\\});`))[1])();
assert.deepEqual(SETTORI, prendi("SETTORI_PN")); assert.deepEqual(CATEGORIE, prendi("CATEGORIE_PN"));
console.log("OK movimenti inseriti nell'app");
