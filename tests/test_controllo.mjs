// Il controllo automatico orario: trova i problemi giusti e apre, commenta o chiude la segnalazione su GitHub
// senza mandare un'email ogni ora per lo stesso problema. Simula Supabase, il sito e GitHub con un server locale.
// Si esegue con: node tests/test_controllo.mjs
import assert from 'node:assert/strict';
import http from 'node:http';

const ADESSO = '2026-12-15T12:00:00Z';
const oreFa = (h) => new Date(Date.parse(ADESSO) - h * 36e5).toISOString();
const stato = { battito: null, battitoCodice: 200, sitoVersione: '2026-12-15.1', issues: [], commenti: {}, chiamate: [] };
let prossima = 1;

const server = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (c) => (corpo += c));
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    stato.chiamate.push(`${req.method} ${url.pathname}`);
    const json = (codice, dati) => { res.writeHead(codice, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(dati)); };
    if (url.pathname === '/rest/v1/rpc/battito') { assert.equal(req.headers.apikey, 'chiave-pubblica'); return json(stato.battitoCodice, stato.battito); }
    if (url.pathname === '/sito/') { res.end(`<script src="app.js?v=${stato.sitoVersione}"></script>`); return; }
    assert.equal(req.headers.authorization, 'Bearer token-github');
    const base = '/repos/proprietario/sala/issues';
    if (req.method === 'GET' && url.pathname === base) return json(200, stato.issues.filter((i) => i.state === 'open'));
    if (req.method === 'POST' && url.pathname === base) {
      const i = { number: prossima++, state: 'open', ...JSON.parse(corpo) };
      stato.issues.push(i); stato.commenti[i.number] = [];
      return json(201, i);
    }
    const m = url.pathname.match(/^\/repos\/proprietario\/sala\/issues\/(\d+)(\/comments)?$/);
    if (m) {
      const n = Number(m[1]);
      if (m[2] && req.method === 'GET') return json(200, stato.commenti[n]);
      if (m[2] && req.method === 'POST') { stato.commenti[n].push(JSON.parse(corpo)); return json(201, {}); }
      if (req.method === 'PATCH') { Object.assign(stato.issues.find((i) => i.number === n), JSON.parse(corpo)); return json(200, {}); }
    }
    json(404, { message: 'inatteso ' + req.method + ' ' + url.pathname });
  });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
Object.assign(process.env, {
  SUPABASE_URL: base, SUPABASE_KEY: 'chiave-pubblica', SITO: base + '/sito/', GITHUB_API: base, GITHUB_TOKEN: 'token-github',
  GITHUB_REPOSITORY: 'proprietario/sala', ADESSO, VERSIONE_APP: '2026-12-15.1', VERSIONE_SCRIPT: '2026-12-15.2',
  SCRIPT_DA: oreFa(10), APP_DA: oreFa(10),
});
let giro = 0;
async function controllo(extra = {}) {
  Object.assign(process.env, extra);
  const m = await import(`../.github/strumenti/controllo.mjs?giro=${giro++}`); // si rilegge con le variabili nuove
  const esito = await m.controlla();
  return { chiavi: esito.problemi.map((p) => p.chiave).sort(), testi: esito.problemi.map((p) => p.testo), issue: await m.aggiornaIssue(esito) };
}
const battitoRegolare = () => ({
  adesso: ADESSO,
  letture: { calendario: oreFa(0.2), email: oreFa(0.3), rubrica: oreFa(4), c1: oreFa(200) },
  script: [
    { versione: '2026-12-15.2', modalita: 'lettura+email+c1+aggiorna', quando: oreFa(0.2) },
    { versione: '2026-12-01.1', modalita: 'rubrica', quando: oreFa(0.3) }, // senza «+aggiorna»: non si segnala
  ],
  migrazioni: ['048_battito.sql'],
});

try {
  // tutto regolare, nessuna segnalazione aperta: niente da fare
  stato.battito = battitoRegolare();
  let r = await controllo();
  assert.deepEqual(r.chiavi, []);
  assert.equal(r.issue, 'niente');

  // script fermo da 5 ore: si apre la segnalazione, assegnata e con la menzione (così arriva l'email)
  stato.battito.letture.calendario = stato.battito.letture.email = oreFa(5);
  stato.battito.script[0].quando = oreFa(5);
  r = await controllo();
  assert.deepEqual(r.chiavi, ['giro:lettura+email+c1+aggiorna', 'script-fermo']);
  assert.equal(r.issue, 'aperta');
  const issue = stato.issues[0];
  assert.equal(issue.title, 'Controllo automatico: qualcosa non va nella sala');
  assert.deepEqual(issue.assignees, ['proprietario']);
  assert.match(issue.body, /^@proprietario /);
  assert.match(issue.body, /Lo script Google è fermo\*\*: l'ultima lettura di calendario ed email è di 5 ore fa/);
  assert.match(issue.body, /esegui|eseguire \*\*installa\*\*/);

  // un'ora dopo, stesso problema: nessun commento (nessuna email in più)
  r = await controllo();
  assert.equal(r.issue, 'invariata');
  assert.equal(stato.commenti[issue.number].length, 0);

  // si aggiunge un problema diverso (sito non aggiornato): un commento
  stato.sitoVersione = '2026-12-01.9';
  r = await controllo();
  assert.equal(r.issue, 'commentata');
  assert.match(stato.commenti[issue.number][0].body, /Il sito pubblicato è fermo alla versione 2026-12-01\.9, su main c'è la 2026-12-15\.1/);
  r = await controllo();
  assert.equal(r.issue, 'invariata', 'la firma si legge anche dall\'ultimo commento');

  // tutto a posto: commento e chiusura
  stato.battito = battitoRegolare(); stato.sitoVersione = '2026-12-15.1';
  r = await controllo();
  assert.equal(r.issue, 'chiusa');
  assert.equal(issue.state, 'closed');
  assert.match(stato.commenti[issue.number].at(-1).body, /Tutto di nuovo regolare/);

  // sito appena modificato (meno di un'ora): la pubblicazione può essere in corso, non è un problema
  stato.sitoVersione = '2026-12-01.9';
  r = await controllo({ APP_DA: oreFa(0.3) });
  assert.deepEqual(r.chiavi, []);
  stato.sitoVersione = '2026-12-15.1';

  // lo script con «+aggiorna» resta indietro: si segnala solo dopo 3 ore dalla versione nuova su main
  stato.battito.script[0].versione = '2026-12-15.1';
  r = await controllo({ SCRIPT_DA: oreFa(1) });
  assert.deepEqual(r.chiavi, []);
  r = await controllo({ SCRIPT_DA: oreFa(4) });
  assert.deepEqual(r.chiavi, ['aggiorna:lettura+email+c1+aggiorna:2026-12-15.2']);
  assert.match(r.testi[0], /aggiornaOra/);
  assert.equal(r.issue, 'aperta');

  // rubrica ferma da più di 30 ore
  stato.battito = battitoRegolare(); stato.battito.letture.rubrica = oreFa(40);
  r = await controllo();
  assert.deepEqual(r.chiavi, ['rubrica-ferma']);
  assert.equal(r.issue, 'commentata');

  // manca l'aggiornamento 48 / Supabase giù
  stato.battitoCodice = 404; stato.battito = { code: 'PGRST202' };
  r = await controllo();
  assert.deepEqual(r.chiavi, ['battito-mancante']);
  stato.battitoCodice = 503;
  r = await controllo();
  assert.deepEqual(r.chiavi, ['supabase']);

  // si chiude anche questa quando torna tutto a posto; mai segnalazioni doppie
  stato.battitoCodice = 200; stato.battito = battitoRegolare();
  r = await controllo();
  assert.equal(r.issue, 'chiusa');
  assert.equal(stato.issues.filter((i) => i.state === 'open').length, 0);
  assert.equal(stato.issues.length, 2);
} finally {
  server.close();
}
console.log('Controllo automatico: problemi, segnalazioni senza doppioni e chiusura verificati.');
