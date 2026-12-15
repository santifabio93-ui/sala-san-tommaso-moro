// Il workflow «Aggiorna il database» esegue solo gli script SQL nuovi o cambiati, nell'ordine giusto.
// Simula la Management API di Supabase con un piccolo server locale e prova: senza token, primo giro (file vecchi
// segnati come già applicati senza eseguirli), nessuna novità, file cambiato, errore che ferma i successivi,
// file facoltativi, riesecuzione a richiesta, prova senza scrivere. Si esegue con: node tests/test_aggiorna_database.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const strumento = new URL('../.github/strumenti/aggiorna-database.mjs', import.meta.url).pathname;
const cartella = mkdtempSync(join(tmpdir(), 'sql-'));
const scrivi = (nome, corpo) => writeFileSync(join(cartella, nome), `-- file: ${nome}\n${corpo}\n`);
scrivi('001_base.sql', 'create table x();');
scrivi('002_cassa.sql', 'select 2;');
scrivi('018_facoltativo.sql', '-- applicazione: manuale\nselect 18;');
scrivi('047_viste.sql', 'select 47;');
scrivi('048_battito.sql', 'select 48;');
writeFileSync(join(cartella, 'schema.sql'), 'non numerato: non si esegue');
writeFileSync(join(cartella, 'note.txt'), 'non è sql');

// la finta Management API: tiene il registro e annota quali file sono stati eseguiti
const registro = new Map();
let eseguiti = [], richieste = 0;
const server = http.createServer((req, res) => {
  let corpo = '';
  req.on('data', (c) => (corpo += c));
  req.on('end', () => {
    richieste++;
    assert.equal(req.url, '/v1/projects/progetto-prova/database/query');
    assert.equal(req.headers.authorization, 'Bearer token-prova');
    const { query } = JSON.parse(corpo);
    if (/ERRORE_SIMULATO/.test(query)) { res.writeHead(400); res.end('{"message":"syntax error at or near ERRORE_SIMULATO"}'); return; }
    if (/^select nome, impronta from manutenzione\.migrazioni$/.test(query.trim())) {
      res.end(JSON.stringify([...registro].map(([nome, impronta]) => ({ nome, impronta })))); return;
    }
    const file = query.match(/^-- file: (\S+)/);
    if (file) eseguiti.push(file[1]);
    for (const m of query.matchAll(/insert into manutenzione\.migrazioni \(nome, impronta, come\) values \('([^']+)', '([0-9a-f]{64})', '(\w+)'\)/g)) registro.set(m[1], m[2]);
    res.end('[]');
  });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const porta = server.address().port;

function esegui(extra = {}) {
  eseguiti = []; richieste = 0;
  const r = spawnSync(process.execPath, [strumento], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, SQL_DIR: cartella, SUPABASE_API: `http://127.0.0.1:${porta}`, SUPABASE_PROJECT_REF: 'progetto-prova', SUPABASE_ACCESS_TOKEN: 'token-prova', ...extra },
  });
  return { codice: r.status, testo: r.stdout + r.stderr, eseguiti: [...eseguiti] };
}
// spawnSync blocca il ciclo degli eventi: il server deve rispondere da un altro processo, quindi lo lanciamo in modo asincrono
async function lancia(extra) {
  const { spawn } = await import('node:child_process');
  eseguiti = []; richieste = 0;
  return new Promise((ok) => {
    const p = spawn(process.execPath, [strumento], { env: { PATH: process.env.PATH, SQL_DIR: cartella, SUPABASE_API: `http://127.0.0.1:${porta}`, SUPABASE_PROJECT_REF: 'progetto-prova', SUPABASE_ACCESS_TOKEN: 'token-prova', ...extra } });
    let testo = '';
    p.stdout.on('data', (d) => (testo += d)); p.stderr.on('data', (d) => (testo += d));
    p.on('close', (codice) => ok({ codice, testo, eseguiti: [...eseguiti], richieste }));
  });
}

try {
  // senza token: avviso e nessuna richiesta, ma il workflow non fallisce
  let r = esegui({ SUPABASE_ACCESS_TOKEN: '' });
  assert.equal(r.codice, 0);
  assert.match(r.testo, /Manca il segreto SUPABASE_ACCESS_TOKEN/);

  // prova: dice cosa farebbe, non scrive niente
  r = await lancia({ PROVA: 'true' });
  assert.equal(r.codice, 0, r.testo);
  assert.match(r.testo, /\[prova\] eseguirei 048_battito\.sql \(nuovo\)/);
  assert.equal(r.eseguiti.length, 0);
  assert.equal(registro.size, 0, 'in prova il registro resta vuoto');

  // primo giro: i file fino al 047 si segnano senza eseguirli (tranne il facoltativo), il 048 si esegue
  r = await lancia();
  assert.equal(r.codice, 0, r.testo);
  assert.deepEqual(r.eseguiti, ['048_battito.sql']);
  assert.deepEqual([...registro.keys()].sort(), ['001_base.sql', '002_cassa.sql', '047_viste.sql', '048_battito.sql']);
  assert.match(r.testo, /segno 3 file \(fino al 047\) come già applicati/);
  assert.match(r.testo, /Facoltativi.*018_facoltativo\.sql/);

  // secondo giro: niente da fare
  r = await lancia();
  assert.deepEqual(r.eseguiti, []);
  assert.match(r.testo, /Il database è aggiornato/);

  // un file vecchio cambia: si riesegue solo quello
  scrivi('002_cassa.sql', 'select 2; -- corretto');
  r = await lancia();
  assert.deepEqual(r.eseguiti, ['002_cassa.sql']);
  assert.match(r.testo, /002_cassa\.sql \(cambiato/);

  // un file nuovo con un errore ferma il giro: non si segna e quelli dopo aspettano
  scrivi('049_rotto.sql', 'ERRORE_SIMULATO;');
  scrivi('050_dopo.sql', 'select 50;');
  r = await lancia();
  assert.equal(r.codice, 1);
  assert.match(r.testo, /049_rotto\.sql non è stato applicato: Supabase → HTTP 400/);
  assert.ok(!registro.has('049_rotto.sql') && !registro.has('050_dopo.sql'));
  // corretto il file, al giro dopo passano tutti e due, in ordine
  scrivi('049_rotto.sql', 'select 49;');
  r = await lancia();
  assert.equal(r.codice, 0, r.testo);
  assert.deepEqual(r.eseguiti, ['049_rotto.sql', '050_dopo.sql']);

  // il facoltativo si esegue solo se chiesto espressamente
  r = await lancia({ RIESEGUI: '018_facoltativo.sql' });
  assert.deepEqual(r.eseguiti, ['018_facoltativo.sql']);
  r = await lancia({ RIESEGUI: '099_non_esiste.sql' });
  assert.equal(r.codice, 1);
  assert.match(r.testo, /non esiste/);
} finally {
  server.close();
  rmSync(cartella, { recursive: true, force: true });
}
console.log('Aggiornamento del database: registro, ordine, errori e file facoltativi verificati.');
