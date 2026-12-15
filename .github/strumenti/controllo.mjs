// Controllo automatico (ogni ora, dal workflow «Controllo automatico»): lo script Google gira? il sito pubblicato è
// l'ultima versione? Se qualcosa non va apre una issue su GitHub, e GitHub manda l'email al proprietario del repository;
// se cambia il problema aggiunge un commento, quando torna tutto a posto la chiude. Non legge dati della sala:
// solo il «battito» (aggiornamento 48 del database: orari delle letture e versioni degli script) e la pagina del sito.
//
// Variabili: GITHUB_TOKEN e GITHUB_REPOSITORY (le mette GitHub). Per i test: SUPABASE_URL, SUPABASE_KEY, SITO,
// GITHUB_API, ADESSO (ISO), VERSIONE_APP, VERSIONE_SCRIPT, SCRIPT_DA (ISO: da quando quella versione è su main).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const RADICE = new URL('../../', import.meta.url).pathname;
const leggi = (f) => readFileSync(join(RADICE, f), 'utf8');
const config = leggi('config.js');
const SUPABASE_URL = (process.env.SUPABASE_URL || (config.match(/supabaseUrl:\s*"([^"]+)"/) || [])[1] || '').replace(/\/$/, '');
const SUPABASE_KEY = process.env.SUPABASE_KEY || (config.match(/supabaseAnonKey:\s*"([^"]+)"/) || [])[1] || '';
const REPO = process.env.GITHUB_REPOSITORY || 'santifabio93-ui/sala-san-tommaso-moro';
const [PROPRIETARIO, NOME_REPO] = REPO.split('/');
const SITO = process.env.SITO || `https://${PROPRIETARIO}.github.io/${NOME_REPO}/`;
const GITHUB_API = (process.env.GITHUB_API || 'https://api.github.com').replace(/\/$/, '');
const ADESSO = process.env.ADESSO ? new Date(process.env.ADESSO) : new Date();
const TITOLO = 'Controllo automatico: qualcosa non va nella sala';

// stesse soglie dell'avviso nell'app (app.js, avvisiScript)
export const SOGLIE = { principale: 2, giroScript: 3, rubrica: 30, aggiornamentoScript: 3, sito: 1 };

const ore = (t) => (ADESSO - new Date(t)) / 36e5;
const quando = (t) => {
  const h = ore(t);
  return h < 1 ? `${Math.max(1, Math.round(h * 60))} minuti fa` : h < 48 ? `${Math.round(h)} ore fa` : `${Math.round(h / 24)} giorni fa`;
};
function daGit(args, ripiego) {
  try { return execFileSync('git', args, { cwd: RADICE, encoding: 'utf8' }).trim(); } catch { return ripiego; }
}
const versioneApp = process.env.VERSIONE_APP || (leggi('app.js').match(/const VERSIONE = "([^"]+)"/) || [])[1];
const versioneScript = process.env.VERSIONE_SCRIPT || (leggi('google-apps-script/Sincronizzazione.gs').match(/const VERSIONE_SCRIPT = "([^"]+)"/) || [])[1];
const scriptDa = process.env.SCRIPT_DA ? new Date(process.env.SCRIPT_DA) : new Date(Number(daGit(['log', '-1', '--format=%ct', '--', 'google-apps-script/Sincronizzazione.gs'], '0')) * 1000);
const appDa = process.env.APP_DA ? new Date(process.env.APP_DA) : new Date(Number(daGit(['log', '-1', '--format=%ct', '--', 'app.js', 'index.html'], '0')) * 1000);

function confrontaVersioni(a, b) { // come nello script Google
  const pa = /^(\d{4}-\d{2}-\d{2})\.(\d+)$/.exec(a || ''), pb = /^(\d{4}-\d{2}-\d{2})\.(\d+)$/.exec(b || '');
  if (!pa || !pb) return 0;
  if (pa[1] !== pb[1]) return pa[1] < pb[1] ? -1 : 1;
  return Math.sign(Number(pa[2]) - Number(pb[2]));
}

export async function controlla() {
  const problemi = [];
  // 1) il battito dello script Google
  let battito = null;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/battito`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: '{}' });
    const testo = await r.text();
    if (r.status === 404) problemi.push({ chiave: 'battito-mancante', testo: 'Nel database manca la funzione del battito (aggiornamento **048_battito.sql**): il workflow «Aggiorna il database» la installa da solo se c\'è il segreto SUPABASE_ACCESS_TOKEN, altrimenti va eseguita a mano nel SQL Editor.' });
    else if (!r.ok) problemi.push({ chiave: 'supabase', testo: `Supabase non risponde come dovrebbe (HTTP ${r.status}): ${testo.slice(0, 200)}` });
    else battito = JSON.parse(testo);
  } catch (e) {
    problemi.push({ chiave: 'supabase', testo: `Supabase non risponde: ${e.message}. Se il progetto è in pausa si riattiva dalla dashboard di Supabase.` });
  }
  if (battito) {
    const l = battito.letture || {};
    const principale = [l.calendario, l.email].filter(Boolean).sort((a, b) => new Date(a) - new Date(b)).pop();
    if (principale && ore(principale) > SOGLIE.principale)
      problemi.push({ chiave: 'script-fermo', testo: `**Lo script Google è fermo**: l'ultima lettura di calendario ed email è di ${quando(principale)}. Calendario, richieste di sala, C1 e prima nota non si aggiornano. Di solito basta aprire lo script in script.google.com (account che lo fa girare) ed eseguire **installa**: se Google chiede di nuovo i permessi, confermarli.` });
    if (l.rubrica && ore(l.rubrica) > SOGLIE.rubrica)
      problemi.push({ chiave: 'rubrica-ferma', testo: `Lo script Google dell'account della sala (rubrica) è fermo: ultima lettura ${quando(l.rubrica)}.` });
    for (const s of battito.script || []) {
      const chi = `lo script con modalità «${s.modalita}»`;
      if (s.quando && ore(s.quando) > SOGLIE.giroScript)
        problemi.push({ chiave: `giro:${s.modalita}`, testo: `Non gira da ${quando(s.quando)} ${chi} (versione ${s.versione}).` });
      else if (/(^|\+)aggiorna(\+|$)/.test(s.modalita || '') && confrontaVersioni(s.versione, versioneScript) < 0 && ore(scriptDa) > SOGLIE.aggiornamentoScript)
        problemi.push({ chiave: `aggiorna:${s.modalita}:${versioneScript}`, testo: `${chi[0].toUpperCase() + chi.slice(1)} non si è aggiornato da solo: gira la ${s.versione}, su GitHub c'è la ${versioneScript} da ${quando(scriptDa)}. Di solito la versione nuova chiede permessi in più: apri lo script, esegui **aggiornaOra** e poi **installa**. Nel log c'è il motivo.` });
    }
  }
  // 2) il sito pubblicato
  try {
    const r = await fetch(SITO + '?controllo=' + ADESSO.getTime(), { headers: { 'Cache-Control': 'no-cache' } });
    const pubblicata = ((await r.text()).match(/app\.js\?v=([\w.-]+)/) || [])[1];
    if (!r.ok) problemi.push({ chiave: 'sito', testo: `Il sito non si apre (HTTP ${r.status}): ${SITO}` });
    else if (pubblicata !== versioneApp && ore(appDa) > SOGLIE.sito)
      problemi.push({ chiave: `sito-vecchio:${versioneApp}`, testo: `Il sito pubblicato è fermo alla versione ${pubblicata || '?'}, su main c'è la ${versioneApp}: controlla Actions → «Pubblica il sito».` });
  } catch (e) {
    problemi.push({ chiave: 'sito', testo: `Il sito non si apre: ${e.message}` });
  }
  return { problemi, battito };
}

async function github(percorso, opzioni = {}) {
  const r = await fetch(GITHUB_API + percorso, {
    ...opzioni,
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!r.ok) throw new Error(`GitHub ${opzioni.method || 'GET'} ${percorso} → HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.status === 204 ? null : r.json();
}

const firmaDi = (problemi) => problemi.map((p) => p.chiave).sort().join('|');
const elenco = (problemi) => problemi.map((p) => `- ${p.testo}`).join('\n');

export async function aggiornaIssue({ problemi }) {
  const aperte = await github(`/repos/${REPO}/issues?state=open&per_page=100`);
  const issue = aperte.find((i) => i.title === TITOLO && !i.pull_request);
  const firma = firmaDi(problemi);
  const segnoFirma = (f) => `<!-- controllo: ${f} -->`;
  if (!problemi.length) {
    if (issue) {
      await github(`/repos/${REPO}/issues/${issue.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `Tutto di nuovo regolare (controllo del ${ADESSO.toLocaleString('it-IT', { timeZone: 'Europe/Rome' })}). Chiudo la segnalazione.` }) });
      await github(`/repos/${REPO}/issues/${issue.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed', state_reason: 'completed' }) });
      return 'chiusa';
    }
    return 'niente';
  }
  const testo = `@${PROPRIETARIO} il controllo automatico ha trovato qualcosa da sistemare:\n\n${elenco(problemi)}\n\n` +
    `Il controllo gira ogni ora: quando torna tutto a posto questa segnalazione si chiude da sola. Dettagli nella pagina **Stato** dell'app.\n${segnoFirma(firma)}`;
  if (!issue) {
    await github(`/repos/${REPO}/issues`, { method: 'POST', body: JSON.stringify({ title: TITOLO, body: testo, assignees: [PROPRIETARIO] }) });
    return 'aperta';
  }
  // stesso problema dell'ora prima: nessuna email in più. Problema diverso: un commento (e quindi un'email)
  const ultimo = (await github(`/repos/${REPO}/issues/${issue.number}/comments?per_page=100`)).pop();
  const firmaPrima = ((ultimo ? ultimo.body : issue.body).match(/<!-- controllo: (.*?) -->/) || [])[1];
  if (firmaPrima === firma) return 'invariata';
  await github(`/repos/${REPO}/issues/${issue.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `La situazione è cambiata:\n\n${elenco(problemi)}\n${segnoFirma(firma)}` }) });
  return 'commentata';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const esito = await controlla();
  console.log(esito.problemi.length ? `Problemi:\n${elenco(esito.problemi)}` : 'Tutto regolare.');
  if (process.env.GITHUB_TOKEN) console.log('Segnalazione su GitHub:', await aggiornaIssue(esito));
  else console.log('(senza GITHUB_TOKEN non apro né chiudo segnalazioni)');
}
