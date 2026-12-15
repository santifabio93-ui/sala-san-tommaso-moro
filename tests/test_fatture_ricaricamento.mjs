// Le fatture già in prima nota devono restare abbinate anche dopo il ricaricamento automatico dei dati
// (ogni minuto l'app ricrea gli oggetti di fatture e prima nota). Si esegue con: node tests/test_fatture_ricaricamento.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const file = process.argv[2] ? new URL(process.argv[2], `file://${process.cwd()}/`) : new URL('../app.js', import.meta.url);
const app = readFileSync(file, 'utf8');
const inizio = app.indexOf('const normF ='), fine = app.indexOf('const fattureDaRegistrare');
assert.ok(inizio > 0 && fine > inizio, 'funzioni delle fatture non trovate in app.js');
const S = {};
const {statoFatture} = new Function('S', app.slice(inizio, fine) + '\nreturn { statoFatture };')(S);

const fattura = (numero, data, totale, film) => ({file_id: 'pdf-' + numero, fornitore: 'OFFICINE UBU S.R.L.', numero, data, totale, imponibile: +(totale / 1.22).toFixed(2), film});
const riga = (data, uscite, evento) => ({data, anno: 2026, entrate: 0, uscite, descrizione: 'Noleggio film', controparte: 'OFFICINE UBU SRL', note: '', evento, n_documento: ''});
const carica = () => {
  S.fatture = [fattura('342/2026/PD2', '2026-10-20', 122, 'SANTIAGO'), fattura('351/2026/PD2', '2026-10-20', 211.18, 'SANTIAGO'), fattura('181/2026/PD2', '2026-06-17', 183, 'IL SENTIERO AZZURRO')];
  S.primaNota = [riga('2026-10-20', 122, 'Santiago'), riga('2026-10-20', 211.18, 'Santiago'), riga('2026-06-20', 183, 'Il sentiero azzurro')];
};

carica();
const prima = statoFatture();
assert.equal(S.fatture.filter((f) => prima.has(f)).length, 3, 'al primo caricamento le tre fatture sono in prima nota');

carica(); // stesso contenuto, oggetti nuovi: è quello che fa il ricaricamento automatico
const dopo = statoFatture();
assert.equal(S.fatture.filter((f) => dopo.has(f)).length, 3, 'dopo il ricaricamento le fatture restano in prima nota');

assert.equal(statoFatture(), dopo, 'senza ricaricamento il calcolo non si ripete');
console.log('Fatture dei film: abbinamento alla prima nota stabile anche dopo il ricaricamento dei dati.');
