// Senza email inviate la lettura della rubrica va comunque segnata, altrimenti l'app dà un falso allarme.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const gs = readFileSync(new URL('../google-apps-script/Sincronizzazione.gs', import.meta.url), 'utf8');
const chiamate = [], mem = {};
const Gmail = { Users: { Settings: { SendAs: { list: () => ({}) } }, Threads: { list: () => ({}) } } };
const leggi = new Function('Session', 'Gmail', 'Logger', 'chiamate', gs + '\nrpc = (c, n, b) => { chiamate.push([n, b]); }; return leggiRubrica;')(
  { getActiveUser: () => ({ getEmail: () => 'sala@example.test' }) }, Gmail, { log() {} }, chiamate);
leggi({}, { getProperty: () => null, setProperty: (k, v) => { mem[k] = v; }, deleteProperty() {} }, false);
assert.deepEqual(chiamate, [['sync_rubrica_push', { p_items: [] }]]);
assert.ok(mem.RUBRICA_ULTIMA);
console.log('Rubrica senza email nuove: lettura segnata.');
