// L'avviso in cima all'app compare quando lo script Google si ferma, e solo a chi amministra.
// Si esegue con: node tests/test_avviso_script.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const inizio = app.indexOf('const ORE_SCRIPT_FERMO'), fine = app.indexOf('function renderAvvisoScript');
const agoInizio = app.indexOf('function ago('), agoFine = app.indexOf('const byWhen');
assert.ok(inizio > 0 && fine > inizio && agoInizio > 0 && agoFine > agoInizio, 'funzioni dell\'avviso non trovate in app.js');
const S = {};
const { avvisiScript } = new Function('S', app.slice(agoInizio, agoFine) + app.slice(inizio, fine) + '\nreturn { avvisiScript };')(S);
const oreFa = (h) => new Date(Date.now() - h * 36e5).toISOString();

S.isAdmin = true;
S.sync = { calendario: oreFa(0.2), email: oreFa(0.25), rubrica: oreFa(5) };
assert.deepEqual(avvisiScript(), [], 'tutto regolare: nessun avviso');

S.sync = { calendario: oreFa(3), email: oreFa(1), rubrica: oreFa(5) };
assert.deepEqual(avvisiScript(), [], 'basta che una delle letture di ogni giro sia recente');

S.sync = { calendario: oreFa(3), email: oreFa(2.5), rubrica: oreFa(5) };
assert.equal(avvisiScript().length, 1);
assert.match(avvisiScript()[0], /Lo script Google è fermo \(ultima lettura 3 ore fa\)/);

S.sync = { calendario: oreFa(24 * 28), email: oreFa(24 * 28), rubrica: oreFa(40) };
const due = avvisiScript();
assert.equal(due.length, 2);
assert.match(due[0], /ultima lettura il \d+ \w+/, 'dopo un giorno si dice la data');
assert.match(due[1], /account della sala/);

S.sync = {};
assert.deepEqual(avvisiScript(), [], 'script mai configurato: nessun avviso');

S.isAdmin = false;
S.sync = { calendario: oreFa(30), email: oreFa(30) };
assert.deepEqual(avvisiScript(), [], 'i volontari non vedono l\'avviso');
console.log('Avviso dello script fermo: soglie, testi e ruoli verificati.');
