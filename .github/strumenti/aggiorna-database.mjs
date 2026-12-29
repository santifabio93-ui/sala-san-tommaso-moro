// Aggiorna il database di Supabase con gli script SQL della cartella supabase/ (001_…, 002_…, … 048_…).
// Lo usa il workflow «Aggiorna il database» a ogni modifica che entra in main: niente più copia e incolla nel SQL Editor.
//
// - Esegue, in ordine di numero, i file nuovi e quelli cambiati (gli script sono fatti per essere rieseguiti).
// - Ricorda cosa ha eseguito in manutenzione.migrazioni (nome del file e impronta SHA-256 del contenuto).
// - La prima volta che trova il registro vuoto segna i file fino al 047 come «già applicati», SENZA eseguirli:
//   erano stati eseguiti a mano prima di questo sistema.
// - Non esegue mai da solo i file con la riga «-- applicazione: manuale» (aggiornamenti facoltativi).
// - Ogni file va in una sola richiesta insieme alla sua riga nel registro: se dà errore non viene segnato come
//   applicato e il workflow si ferma lì (i file dopo aspettano che venga corretto).
//
// Serve il segreto SUPABASE_ACCESS_TOKEN (Supabase → Account → Access Tokens, con il permesso «Database: write»).
// Variabili facoltative: PROVA=true (mostra cosa farebbe e basta), RIESEGUI=0xx_nome.sql (lo riesegue comunque),
// SUPABASE_PROJECT_REF (altrimenti si legge da config.js), SUPABASE_API e SQL_DIR (per i test).
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const RADICE = new URL('../../', import.meta.url).pathname;
const SQL_DIR = process.env.SQL_DIR || join(RADICE, 'supabase');
const API = (process.env.SUPABASE_API || 'https://api.supabase.com').replace(/\/$/, '');
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN || '';
const PROVA = /^(true|1|si|sì)$/i.test(process.env.PROVA || '');
const RIESEGUI = (process.env.RIESEGUI || '').trim();
export const ULTIMO_APPLICATO_A_MANO = 47;
const NOME_VALIDO = /^(\d{3})_[a-z0-9_]+\.sql$/;

const ref = process.env.SUPABASE_PROJECT_REF ||
  (readFileSync(join(RADICE, 'config.js'), 'utf8').match(/https:\/\/([a-z0-9]+)\.supabase\.co/) || [])[1];

const avviso = (m) => console.log(process.env.GITHUB_ACTIONS ? `::warning::${m}` : `ATTENZIONE: ${m}`);
const errore = (m) => console.log(process.env.GITHUB_ACTIONS ? `::error::${m}` : `ERRORE: ${m}`);
const letterale = (s) => `'${String(s).replace(/'/g, "''")}'`;

async function query(sql) {
  const r = await fetch(`${API}/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const testo = await r.text();
  if (!r.ok) {
    const spiegazione = r.status === 401 ? ' (il token non è valido o è scaduto)' : r.status === 403 ? ' (al token manca il permesso «Database: write» su questo progetto)' : '';
    throw new Error(`Supabase → HTTP ${r.status}${spiegazione}: ${testo.slice(0, 800)}`);
  }
  return testo ? JSON.parse(testo) : [];
}

function fileSql() {
  return readdirSync(SQL_DIR).filter((n) => NOME_VALIDO.test(n)).sort().map((nome) => {
    const testo = readFileSync(join(SQL_DIR, nome), 'utf8');
    return {
      nome,
      numero: Number(nome.slice(0, 3)),
      testo,
      impronta: createHash('sha256').update(testo).digest('hex'),
      manuale: /^--\s*applicazione:\s*manuale\b/im.test(testo),
    };
  });
}

const REGISTRO = `
create schema if not exists manutenzione;
revoke all on schema manutenzione from public;
create table if not exists manutenzione.migrazioni (
  nome text primary key,
  impronta text,
  come text not null default 'automatico',
  applicata timestamptz not null default now()
);
revoke all on manutenzione.migrazioni from public;
alter table manutenzione.migrazioni enable row level security;`;

const riga = (f, come) => `insert into manutenzione.migrazioni (nome, impronta, come) values (${letterale(f.nome)}, ${letterale(f.impronta)}, ${letterale(come)})
  on conflict (nome) do update set impronta = excluded.impronta, come = excluded.come, applicata = now();`;

async function main() {
  if (!TOKEN) {
    avviso('Manca il segreto SUPABASE_ACCESS_TOKEN: il database non si aggiorna da solo. Istruzioni nel README, sezione «Aggiornamenti automatici».');
    return;
  }
  if (!ref) throw new Error('non trovo il progetto Supabase in config.js (e manca SUPABASE_PROJECT_REF)');
  const files = fileSql();
  if (RIESEGUI && !files.some((f) => f.nome === RIESEGUI)) throw new Error(`il file ${RIESEGUI} non esiste in supabase/`);

  if (!PROVA) await query(REGISTRO);
  let registro;
  try {
    registro = new Map((await query('select nome, impronta from manutenzione.migrazioni')).map((r) => [r.nome, r.impronta]));
  } catch (e) {
    if (!PROVA) throw e;
    registro = new Map(); // in prova il registro può non esserci ancora
  }

  if (!registro.size) {
    const base = files.filter((f) => f.numero <= ULTIMO_APPLICATO_A_MANO && !f.manuale);
    console.log(`Registro vuoto: segno ${base.length} file (fino al ${String(ULTIMO_APPLICATO_A_MANO).padStart(3, '0')}) come già applicati a mano, senza eseguirli.`);
    if (!PROVA) await query(base.map((f) => riga(f, 'gia_applicato')).join('\n'));
    base.forEach((f) => registro.set(f.nome, f.impronta));
  }

  const daFare = files.filter((f) => f.nome === RIESEGUI || (!f.manuale && registro.get(f.nome) !== f.impronta));
  const saltati = files.filter((f) => f.manuale && f.nome !== RIESEGUI && !registro.has(f.nome)).map((f) => f.nome);
  if (saltati.length) console.log(`Facoltativi, da eseguire a mano solo se servono: ${saltati.join(', ')}`);
  if (!daFare.length) { console.log('Il database è aggiornato: nessuno script nuovo o cambiato.'); return; }

  for (const f of daFare) {
    const perche = f.nome === RIESEGUI ? 'rieseguito su richiesta' : registro.has(f.nome) ? 'cambiato dall\'ultima volta' : 'nuovo';
    if (PROVA) { console.log(`[prova] eseguirei ${f.nome} (${perche})`); continue; }
    try {
      await query(`${f.testo}\n;\n${riga(f, 'automatico')}`);
    } catch (e) {
      errore(`${f.nome} non è stato applicato: ${e.message}`);
      throw new Error(`mi fermo a ${f.nome}: i file dopo aspettano che questo sia corretto`);
    }
    console.log(`✓ ${f.nome} (${perche})`);
  }
}

main().catch((e) => { errore(e.message); process.exitCode = 1; });
