import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inLettere, ibanValido, tariffarioHTML, confermaHTML, ricevutaHTML } from '../documenti.js';
for (const [n, t] of [[0, 'zero/00'], [1, 'uno/00'], [21, 'ventuno/00'], [23, 'ventitré/00'], [28, 'ventotto/00'], [100, 'cento/00'], [180, 'centoottanta/00'], [1000, 'mille/00'], [1250.5, 'milleduecentocinquanta/50'], [21000, 'ventunomila/00'], [0.29, 'zero/29'], [1.15, 'uno/15']]) assert.equal(inLettere(n), t);
// IBAN di esempio della documentazione pubblica, non quello della sala
assert.ok(ibanValido('IT60 X054 2811 1010 0000 0123 456')); assert.ok(!ibanValido('IT60X0542811101000000123457')); assert.ok(!ibanValido(''));
const T = { galleria: 400, platea: 500, tutta: 800, iva: 22, iva_supplementi: false, biglietteria: 100, tappeto: 200, commerciale: 100 };
const t = tariffarioHTML(T, {}, '2027-01-01');
assert.match(t, /800,00/); assert.match(t, /IVA 22%/); assert.doesNotMatch(t, /l’ora/); assert.match(tariffarioHTML(T, { oraria: 70 }, '2027-01-01'), /70,00[^<]*l’ora/);
const x = { emesso: '2027-01-02', destinatario: '<b>Coro</b>', titolo: 'Concerto', data: '2027-03-01', inizio: '20:00', fine: '23:00', righe: [['Platea', 500], ['IVA 22%', 110]], totale: 610, ivaScorporata: true, versato: 0, acconto: '', entro: '', giorni_saldo: '', giorni_disdetta: '', trattenuto: true, note: '' };
let c = confermaHTML(x, {});
assert.match(c, /&lt;b&gt;Coro/); assert.doesNotMatch(c, /Disdetta|un acconto|IBAN|undefined|NaN/);
c = confermaHTML({ ...x, versato: 100, acconto: 200, entro: '2027-01-10', giorni_saldo: '1', giorni_disdetta: '30' }, { iban: 'IT60X0542811101000000123456' });
assert.match(c, /510,00/); assert.match(c, /entro 1 giorno dalla/); assert.match(c, /almeno 30 giorni prima[^<]*non viene restituito/); assert.match(c, /IT60 X054/);
const r = ricevutaHTML({ numero: '1/2027', emesso: '2027-01-02', nome: 'Rossi', cf: '', indirizzo: '', data: '2026-12-01', importo: 250, modo: 'bonifico' }, {});
assert.match(r, /duecentocinquanta\/00/); assert.match(r, /erogazione liberale/);
// il codice è pubblico: nessun IBAN reale nei file del sito
for (const f of ['documenti.js', 'app.js', 'index.html']) assert.doesNotMatch(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), /IT\s?\d{2}\s?[A-Z]\s?\d{5}/);
// salvare le tariffe non cancella le regole dei turni né i dati dei documenti
assert.match(readFileSync(new URL('../app.js', import.meta.url), 'utf8'), /r\.tariffe = \{ \.\.\.S\.tariffe,/);
console.log('documenti ok');
