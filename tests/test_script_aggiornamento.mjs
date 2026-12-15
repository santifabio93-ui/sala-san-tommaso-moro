// Lo script Google si aggiorna da solo da GitHub («+aggiorna») e manda la sua versione all'app.
// Simula i servizi di Google (UrlFetchApp, ScriptApp, ...) e verifica che: installi solo versioni più nuove,
// tenga gli altri file e i permessi in più del progetto, non installi da solo versioni con permessi nuovi,
// non installi file che non sono lo script. Si esegue con: node tests/test_script_aggiornamento.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const codiceVero = readFileSync(new URL('../google-apps-script/Sincronizzazione.gs', import.meta.url), 'utf8');
const manifestoVero = JSON.parse(readFileSync(new URL('../google-apps-script/appsscript.json', import.meta.url), 'utf8'));
const versioneVera = codiceVero.match(/const VERSIONE_SCRIPT = "([^"]+)"/)[1];
const conVersione = (v) => codiceVero.replace(`const VERSIONE_SCRIPT = "${versioneVera}"`, `const VERSIONE_SCRIPT = "${v}"`);

function ambiente({ github, githubManifesto = manifestoVero, progetto, api = {}, supabase = () => [204, ''] }) {
  const log = [], scritture = [], chiamate = [], mem = {};
  const risposta = (code, testo) => ({ getResponseCode: () => code, getContentText: () => testo });
  const google = {
    Logger: { log: (m) => log.push(String(m)) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => mem[k] ?? null, setProperty: (k, v) => { mem[k] = v; }, getProperties: () => ({ ...mem }) }) },
    ScriptApp: { getScriptId: () => 'ID-PROGETTO', getOAuthToken: () => 'token-di-prova' },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'sala@example.org' }) },
    UrlFetchApp: {
      fetch(url, opz = {}) {
        chiamate.push(url);
        if (url.startsWith('https://raw.githubusercontent.com/santifabio93-ui/sala-san-tommaso-moro/main/google-apps-script/Sincronizzazione.gs')) return risposta(...(Array.isArray(github) ? github : [200, github]));
        if (url.startsWith('https://raw.githubusercontent.com/santifabio93-ui/sala-san-tommaso-moro/main/google-apps-script/appsscript.json')) return risposta(200, JSON.stringify(githubManifesto));
        if (url === 'https://script.googleapis.com/v1/projects/ID-PROGETTO/content') {
          assert.equal(opz.headers.Authorization, 'Bearer token-di-prova');
          if ((opz.method || 'get') === 'get') return risposta(...(api.leggi || [200, JSON.stringify({ files: progetto })]));
          scritture.push(JSON.parse(opz.payload));
          return risposta(...(api.scrivi || [200, '{}']));
        }
        if (url.startsWith('https://supabase.example/rest/v1/rpc/')) return risposta(...supabase(url, JSON.parse(opz.payload)));
        throw new Error('indirizzo inatteso: ' + url);
      },
    },
  };
  const ctx = vm.createContext({ ...google, console });
  // tutto il file viene compilato ed eseguito: un errore di sintassi nello script fa fallire il test
  vm.runInContext(codiceVero + '\n;globalThis.__f = { aggiornaDaGitHub, aggiornaSeServe, confrontaVersioni, versioneScript, unisciManifesto, mandaVersione };', ctx, { filename: 'Sincronizzazione.gs' });
  return { f: ctx.__f, log, scritture, chiamate, mem };
}
const file = (name, type, source) => ({ name, type, source, createTime: '2026-11-01T00:00:00Z', functionSet: {} });
const progettoNormale = (manifesto = { ...manifestoVero, oauthScopes: [...manifestoVero.oauthScopes, 'https://www.googleapis.com/auth/calendar'] }) => [
  file('appsscript', 'JSON', JSON.stringify(manifesto)),
  file('Codice', 'SERVER_JS', codiceVero),
  file('Appunti', 'SERVER_JS', '// un file aggiunto a mano: deve restare'),
];

// versioni
{
  const { f } = ambiente({ github: codiceVero, progetto: [] });
  assert.equal(f.versioneScript(codiceVero), versioneVera);
  assert.equal(f.confrontaVersioni('2026-12-15.2', '2026-12-15.1'), 1);
  assert.equal(f.confrontaVersioni('2026-12-15.10', '2026-12-15.9'), 1);
  assert.equal(f.confrontaVersioni('2026-12-01.9', '2026-12-15.1'), -1);
  assert.equal(f.confrontaVersioni('2026-12-15.1', '2026-12-15.1'), 0);
  assert.equal(f.confrontaVersioni('pagina di errore', '2026-12-15.1'), 0);
}

// versione più nuova su GitHub: si installa, gli altri file e i permessi in più restano, i dati di Google si tolgono
{
  const e = ambiente({ github: conVersione('2099-01-01.1'), progetto: progettoNormale() });
  assert.equal(e.f.aggiornaDaGitHub(false), true);
  assert.equal(e.scritture.length, 1);
  const files = e.scritture[0].files;
  assert.deepEqual(files.map((x) => x.name), ['appsscript', 'Codice', 'Appunti']);
  assert.ok(files.every((x) => Object.keys(x).sort().join() === 'name,source,type'), 'si mandano solo nome, tipo e contenuto');
  assert.match(files[1].source, /const VERSIONE_SCRIPT = "2099-01-01\.1"/);
  assert.equal(files[2].source, '// un file aggiunto a mano: deve restare');
  const scopes = JSON.parse(files[0].source).oauthScopes;
  assert.ok(scopes.includes('https://www.googleapis.com/auth/calendar'), 'il permesso in più del progetto resta');
  assert.ok(scopes.includes('https://www.googleapis.com/auth/script.projects'));
  assert.ok(e.log.some((m) => /installata la versione 2099-01-01\.1/.test(m)));
}

// stessa versione o più vecchia: non si tocca niente
for (const v of [versioneVera, '2020-01-01.1']) {
  const e = ambiente({ github: conVersione(v), progetto: progettoNormale() });
  assert.equal(e.f.aggiornaDaGitHub(true), false);
  assert.equal(e.scritture.length, 0, 'mai indietro di versione: ' + v);
}

// la versione nuova chiede un permesso che il progetto non ha: da solo non la installa, a mano sì
{
  const senzaPosta = { ...manifestoVero, oauthScopes: manifestoVero.oauthScopes.filter((s) => !s.endsWith('script.send_mail')) };
  const auto = ambiente({ github: conVersione('2099-01-01.1'), progetto: progettoNormale(senzaPosta) });
  assert.equal(auto.f.aggiornaDaGitHub(false), false);
  assert.equal(auto.scritture.length, 0);
  assert.ok(auto.log.some((m) => /permessi nuovi \(https:\/\/www\.googleapis\.com\/auth\/script\.send_mail\)/.test(m) && /aggiornaOra/.test(m)));
  const aMano = ambiente({ github: conVersione('2099-01-01.1'), progetto: progettoNormale(senzaPosta) });
  assert.equal(aMano.f.aggiornaDaGitHub(true), true);
  assert.ok(aMano.log.some((m) => /esegui «installa»/.test(m)));
}

// da GitHub arriva qualcosa che non è lo script (pagina di errore, file sbagliato): non si installa
for (const github of ['<html>Rate limit</html>', [404, 'Not Found'], 'const VERSIONE_SCRIPT = "2099-01-01.1";']) {
  const e = ambiente({ github, progetto: progettoNormale() });
  assert.throws(() => e.f.aggiornaDaGitHub(true));
  assert.equal(e.scritture.length, 0);
}

// interruttore dell'API spento o permesso mancante: errore chiaro, nessuna scrittura
{
  const spento = ambiente({ github: conVersione('2099-01-01.1'), progetto: progettoNormale(), api: { leggi: [403, '{"error":{"message":"User has not enabled the Apps Script API. Enable it by visiting https://script.google.com/home/usersettings"}}'] } });
  assert.throws(() => spento.f.aggiornaDaGitHub(false), /script\.google\.com\/home\/usersettings/);
  const permesso = ambiente({ github: conVersione('2099-01-01.1'), progetto: progettoNormale(), api: { leggi: [403, '{"error":{"message":"Request had insufficient authentication scopes."}}'] } });
  assert.throws(() => permesso.f.aggiornaDaGitHub(false), /script\.projects/);
}

// progetto con due copie dello script: non si sa quale aggiornare, meglio fermarsi
{
  const e = ambiente({ github: conVersione('2099-01-01.1'), progetto: [...progettoNormale(), file('Copia', 'SERVER_JS', codiceVero)] });
  assert.throws(() => e.f.aggiornaDaGitHub(false), /un solo file/);
  assert.equal(e.scritture.length, 0);
}

// al massimo un controllo all'ora
{
  const e = ambiente({ github: codiceVero, progetto: progettoNormale() });
  e.f.aggiornaSeServe();
  const dopoIlPrimo = e.chiamate.length;
  e.f.aggiornaSeServe();
  assert.ok(dopoIlPrimo > 0);
  assert.equal(e.chiamate.length, dopoIlPrimo, 'il secondo controllo entro un\'ora non scarica niente');
}

// la versione va all'app; senza l'aggiornamento 48 del database (404) non è un errore
{
  const cfg = { url: 'https://supabase.example', key: 'k', token: 't', modalita: 'lettura+email+aggiorna' };
  let ricevuto;
  const ok = ambiente({ github: codiceVero, progetto: [], supabase: (url, corpo) => { ricevuto = { url, corpo }; return [204, '']; } });
  ok.f.mandaVersione(cfg);
  assert.match(ricevuto.url, /\/rpc\/sync_script_push$/);
  assert.deepEqual(ricevuto.corpo, { p_token: 't', p_account: 'sala@example.org', p_versione: versioneVera, p_modalita: 'lettura+email+aggiorna' });
  ambiente({ github: codiceVero, progetto: [], supabase: () => [404, '{"code":"PGRST202"}'] }).f.mandaVersione(cfg);
  assert.throws(() => ambiente({ github: codiceVero, progetto: [], supabase: () => [400, 'Codice di sincronizzazione non valido'] }).f.mandaVersione(cfg), /HTTP 400/);
}

assert.ok(/(^|\+)aggiorna(\+|$)/.test('lettura+email+aggiorna') && !/(^|\+)aggiorna(\+|$)/.test('lettura+aggiornamenti'));
console.log('Script Google: aggiornamento da GitHub e invio della versione verificati.');
