// Rubrica, email del SAS e fatture: senza novità la lettura va comunque segnata, altrimenti l'app dà un falso allarme.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const gs = readFileSync(new URL('../google-apps-script/Sincronizzazione.gs', import.meta.url), 'utf8');
const chiamate = [], mem = {};
const props = { getProperty: (k) => mem[k] ?? null, setProperty: (k, v) => { mem[k] = v; }, deleteProperty: (k) => { delete mem[k]; } };
const Gmail = { Users: { Settings: { SendAs: { list: () => ({}) } }, Threads: { list: () => ({}) }, Messages: { list: () => ({}) } } };
const file = { getName: () => 'f.pdf', getMimeType: () => 'application/pdf', getLastUpdated: () => new Date(5), getId: () => 'f1' };
const cartella = { getFiles: () => { let n = 0; return { hasNext: () => n < 1, next: () => (n++, file) }; } };
const f = new Function('Session', 'Gmail', 'Logger', 'PropertiesService', 'chiamate', 'cartella',
  gs + '\nrpc = (c, n, b) => { chiamate.push([n, b]); }; cartelleFatture = () => [cartella]; return { leggiRubrica, leggiSas, leggiFatture };')(
  { getActiveUser: () => ({ getEmail: () => 'sala@example.test' }) }, Gmail, { log() {} },
  { getUserProperties: () => props, getScriptProperties: () => props }, chiamate, cartella);

f.leggiRubrica({}, props, false);
assert.deepEqual(chiamate.splice(0), [['sync_rubrica_push', { p_items: [] }]]);
f.leggiSas({});
assert.deepEqual(chiamate.splice(0), [['sync_sas_push', { p_messaggi: [] }]]);

Object.assign(mem, { FATTURE_VISTE: '{"f1":5}', FATTURE_PRESENTI: 'f1' });
f.leggiFatture({}, false);
assert.deepEqual(chiamate.splice(0), [['sync_fatture_push', { p_fatture: [], p_presenti: ['f1'] }]], 'le fatture presenti restano');
f.leggiFatture({}, false);
assert.equal(chiamate.length, 0, 'poi non si ripete a ogni giro');
mem.FATTURE_SEGNATA = String(Date.now() - 7 * 3600e3);
f.leggiFatture({}, false);
assert.equal(chiamate.length, 1, 'e si segna di nuovo dopo 6 ore');
console.log('Letture senza novità: rubrica, SAS e fatture segnate.');
