// © 2026 Fabio Santi, per la Sala San Tommaso Moro. Tutti i diritti riservati (vedi LICENSE).
/**
 * Sala San Tommaso Moro — sincronizzazione automatica con l'app.
 *
 * Va copiato in Google Apps Script (https://script.google.com) in ciascun account Google:
 *  - salatommasomoro@gmail.com  → MODALITA = "lettura+email"    (legge il calendario, non lo modifica mai + email della sala)
 *                                  poi, se vuoi, "calendario+email" (anche le prenotazioni create nell'app finiscono nel calendario)
 *  - santifabio93@gmail.com     → MODALITA = "email"            (solo le email che parlano della sala)
 *
 * SICUREZZA DEL CALENDARIO
 *  - In "lettura" lo script non scrive, non modifica e non cancella nulla nel calendario.
 *  - In "calendario" lo script modifica o cancella SOLO gli eventi che ha creato lui (contrassegnati
 *    con un'etichetta invisibile). Gli eventi esistenti o creati a mano non vengono mai toccati.
 *
 * Impostazioni (Impostazioni progetto → Proprietà script):
 *   SUPABASE_URL   https://uayqjbzpumsnynuoeayo.supabase.co
 *   SUPABASE_KEY   la chiave pubblica (sb_publishable_...)
 *   SYNC_TOKEN     il codice di sincronizzazione mostrato dallo script SQL 002
 *   MODALITA       "lettura+email", "calendario+email" oppure "email"; aggiungi "+cinema" per leggere
 *                  anche la programmazione da Cinebot (es. "lettura+email+cinema"); aggiungi "+c1" per leggere
 *                  i riepiloghi C1 dalla cartella Drive e dagli allegati email (es. "lettura+email+cinema+c1")
 *   C1_CARTELLA    (facoltativo) id della cartella Drive con i C1; se manca si usa quella della sala
 *                  aggiungi "+primanota" per leggere la contabilità (SalaTommasoMoro.xlsx nella cartella «prima nota»)
 *   PRIMA_NOTA_FILE (facoltativo) id del file .xlsx della prima nota. Di solito non serve: lo script legge SalaTommasoMoro.xlsx
 *                  (il registro di chi tiene i conti, fogli «Prima nota 26», «Prima nota 2025»…) nella cartella «prima nota»;
 *                  se quel file non si apre, cerca il registro più recente nella cartella (PRIMA_NOTA_CARTELLA per cambiarla).
 *                  Ogni riga la classifica da sola: settore dal codice, categoria dalla descrizione, evento dal C1.
 *   PRIMA_NOTA_ORDINATA (facoltativo) id di un file «ordinato» (foglio «Prima nota» + «Piano dei conti») da cui
 *                  prendere settore, categoria ed evento sistemati a mano. Senza, non si usa.
 *                  aggiungi "+sas" per copiare nell'app le email di ACEC Triveneta (conferme di programmazione e
 *                  risposte alle richieste di film); va messo nell'account che riceve le email del SAS
 *                  aggiungi "+foglietto" per mandare ogni giovedì mattina al parroco l'email con il programma della
 *                  settimana per il foglietto parrocchiale (destinatario e testo si impostano nell'app, in Sito web);
 *                  serve il permesso di inviare email (script.send_mail in appsscript.json)
 *                  aggiungi "+rubrica" (nell'account della sala) per portare nella rubrica dell'app le persone con cui
 *                  la sala ha scambiato email: solo le conversazioni in cui la sala ha scritto o risposto (niente
 *                  pubblicità né newsletter), con nome, indirizzo, telefono trovato nella firma e ultima email.
 *                  La prima volta legge tutta la posta inviata, un po' alla volta; poi ogni 6 ore le novità.
 *                  Se nell'account della sala lo script serve solo per questo, basta MODALITA = "rubrica": non tocca
 *                  il calendario e non legge le richieste (lo fa già l'altro account). Lo SYNC_TOKEN può essere lo stesso.
 *                  aggiungi "+fatture" per leggere i PDF delle fatture dei film (cartelle Drive «FATTURE FILM 2026», «… 2027»…;
 *                  oppure gli id in FATTURE_CARTELLA, separati da virgola): l'app le confronta con la prima nota
 *                  aggiungi "+aggiorna" perché lo script si aggiorni da solo, una volta all'ora, all'ultima versione
 *                  pubblicata su GitHub (ramo main). Serve una volta per account: l'interruttore «API Google Apps
 *                  Script» acceso in https://script.google.com/home/usersettings e il permesso script.projects
 *                  (appsscript.json di GitHub, poi «installa»). Non torna mai indietro di versione e, se una versione
 *                  nuova chiede altri permessi, non la installa da solo: lo dice nel log (esegui «aggiornaOra»).
 *   CALENDARIO     (facoltativo) id del calendario; se manca si usa quello principale dell'account
 *   CALENDARIO_DAL (facoltativo) da che giorno leggere il calendario, es. 2026-01-01; se manca, gli ultimi 60 giorni
 *   CALENDARIO_APP (per la modalità "+app") id di un SECONDO calendario, es. «Sala – App», che lo script tiene
 *                  allineato con l'app: prenotazioni nate nell'app o dalle email, proiezioni del cinema, sopralluoghi.
 *                  Il calendario principale resta in sola lettura. Serve il permesso di scrittura sul calendario
 *                  (in appsscript.json: calendar al posto di calendar.readonly). Lo script modifica e cancella solo
 *                  gli eventi che ha creato lui in quel calendario; quelli aggiunti a mano restano.
 *
 * PERMESSI: insieme a questo file va copiato anche "appsscript.json" (manifest), che limita lo script
 * alla SOLA LETTURA di calendario ed email. Google stesso impedisce allo script qualsiasi modifica.
 * (Solo per la modalità "calendario+email" va sostituito calendar.readonly con calendar.)
 *
 * Poi esegui una volta la funzione "installa": chiede i permessi e attiva il controllo ogni 15 minuti.
 */

const VERSIONE_SCRIPT = "2026-12-29.2"; // compare nel log e nell'app; con «+aggiorna» si confronta con quella su GitHub
const FUSO = "Europe/Rome";
const GIORNI_INDIETRO = 60;
const GIORNI_AVANTI = 400;
const CONTRASSEGNO = "creatoDallAppSala"; // tag invisibile sugli eventi creati dall'app
// email che parlano della sala e sembrano richieste; quelle con un'etichetta Gmail "Sala-Richieste" messa a mano entrano sempre
const RICERCA_EMAIL =
  '-from:me newer_than:21d -category:promotions -category:social ' +
  '(label:sala-richieste OR (("tommaso moro" OR "sala") ' +
  '(richiesta OR richiedere OR prenotare OR prenotazione OR disponibilità OR disponibile OR utilizzo OR conferenza OR evento OR serata OR incontro)))';

function installa() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("sincronizza").timeBased().everyMinutes(15).create();
  sincronizza();
  Logger.log("Installato: la sincronizzazione girerà ogni 15 minuti.");
}

function sincronizza() {
  const cfg = leggiImpostazioni();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  // ogni parte va avanti anche se un'altra dà errore; gli errori finiscono nel log e alla fine fanno fallire l'esecuzione
  const errori = [];
  const prova = (nome, fn) => { try { fn(); } catch (e) { errori.push(nome + ": " + e.message); Logger.log("ERRORE " + nome + ": " + e.message); } };
  try {
    Logger.log("Script versione " + VERSIONE_SCRIPT + " · modalità: " + cfg.modalita);
    // prima di tutto: se su GitHub c'è una versione nuova si installa (vale dal giro successivo)
    if (/(^|\+)aggiorna(\+|$)/.test(cfg.modalita)) prova("aggiornamento", () => aggiornaSeServe());
    prova("versione", () => mandaVersione(cfg));
    spostaMemoriaC1();
    const scrivi = cfg.modalita.indexOf("calendario") !== -1;
    if (scrivi || cfg.modalita.indexOf("lettura") !== -1) prova("calendario", () => sincronizzaCalendario(cfg, scrivi));
    if (cfg.modalita.indexOf("email") !== -1) prova("email", () => leggiEmail(cfg));
    if (cfg.modalita.indexOf("cinema") !== -1) prova("cinema", () => leggiCinebotSeServe(cfg));
    if (cfg.modalita.indexOf("c1") !== -1) prova("c1", () => leggiC1(cfg, 30));
    if (cfg.modalita.indexOf("fatture") !== -1) prova("fatture", () => leggiFatture(cfg, false));
    if (cfg.modalita.indexOf("primanota") !== -1) prova("prima nota", () => leggiPrimaNota(cfg, false));
    if (cfg.modalita.indexOf("sas") !== -1) prova("sas", () => leggiSas(cfg));
    if (/(^|\+)app(\+|$)/.test(cfg.modalita)) prova("calendario dell'app", () => sincronizzaCalendarioApp(cfg));
    if (cfg.modalita.indexOf("foglietto") !== -1) prova("foglietto", () => inviaFogliettoSeServe(cfg));
    if (cfg.modalita.indexOf("rubrica") !== -1) prova("rubrica", () => leggiRubricaSeServe(cfg));
  } finally {
    lock.releaseLock();
  }
  if (errori.length) throw new Error(errori.join(" | "));
}

// da eseguire a mano per verificare la lettura di Cinebot: ignora il limite di una volta all'ora
function provaCinebot() {
  const cfg = leggiImpostazioni();
  Logger.log("Modalità: " + cfg.modalita + (cfg.modalita.indexOf("cinema") === -1 ? "  ← manca «+cinema»: la lettura automatica non partirà" : ""));
  leggiCinebot(cfg);
  PropertiesService.getScriptProperties().setProperty("CINEBOT_ULTIMA", String(Date.now()));
}

function leggiImpostazioni() {
  const p = PropertiesService.getScriptProperties().getProperties();
  ["SUPABASE_URL", "SUPABASE_KEY", "SYNC_TOKEN"].forEach((k) => {
    if (!p[k]) throw new Error("Manca la proprietà dello script " + k);
  });
  return {
    url: p.SUPABASE_URL.replace(/\/$/, ""),
    key: p.SUPABASE_KEY,
    token: p.SYNC_TOKEN,
    modalita: (p.MODALITA || "email").toLowerCase(),
    calendario: p.CALENDARIO || "",
    calendarioApp: p.CALENDARIO_APP || "",
    c1Cartella: p.C1_CARTELLA || C1_CARTELLA_SALA,
    primaNotaCartella: p.PRIMA_NOTA_CARTELLA || PRIMA_NOTA_CARTELLA,
    primaNotaFile: p.PRIMA_NOTA_FILE || PRIMA_NOTA_FILE,
  };
}

function rpc(cfg, nome, corpo) {
  const res = UrlFetchApp.fetch(cfg.url + "/rest/v1/rpc/" + nome, {
    method: "post",
    contentType: "application/json",
    headers: { apikey: cfg.key },
    payload: JSON.stringify(Object.assign({ p_token: cfg.token }, corpo)),
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code >= 300) throw new Error(nome + " → HTTP " + code + ": " + res.getContentText());
  const testo = res.getContentText();
  return testo ? JSON.parse(testo) : null;
}

/* ---------------- battito e aggiornamento automatico ---------------- */

// a ogni giro lo script dice all'app con che versione e modalità gira: se si ferma, l'app e il controllo di GitHub
// se ne accorgono (aggiornamento 48 del database). L'indirizzo dell'account resta nel database, non nel battito pubblico.
function mandaVersione(cfg) {
  try {
    rpc(cfg, "sync_script_push", { p_account: Session.getEffectiveUser().getEmail() || "script", p_versione: VERSIONE_SCRIPT, p_modalita: cfg.modalita });
  } catch (e) {
    if (/HTTP 404/.test(e.message)) return; // senza l'aggiornamento 48 la funzione non c'è ancora: non è un errore dello script
    throw e;
  }
}

// con «+aggiorna» nella MODALITA lo script si aggiorna da solo dall'ultima versione su GitHub (ramo main).
// Serve una volta sola, per ogni account: l'interruttore «API Google Apps Script» acceso in
// https://script.google.com/home/usersettings e il permesso script.projects (appsscript.json, poi «installa»).
// Non torna mai a una versione più vecchia e non installa da solo una versione che chiede permessi nuovi.
const AGGIORNA_DA = "https://raw.githubusercontent.com/santifabio93-ui/sala-san-tommaso-moro/main/google-apps-script/";
const AGGIORNA_OGNI_MINUTI = 60;

function aggiornaSeServe() {
  const mem = PropertiesService.getScriptProperties();
  if (Date.now() - Number(mem.getProperty("AGGIORNA_ULTIMA") || 0) < AGGIORNA_OGNI_MINUTI * 60000) return;
  mem.setProperty("AGGIORNA_ULTIMA", String(Date.now()));
  aggiornaDaGitHub(false);
}

// da eseguire a mano: installa subito l'ultima versione di GitHub, anche se chiede permessi nuovi (poi esegui «installa»)
function aggiornaOra() {
  aggiornaDaGitHub(true);
}

function aggiornaDaGitHub(aMano) {
  const codice = scaricaDaGitHub("Sincronizzazione.gs");
  const nuova = versioneScript(codice);
  if (!nuova || codice.indexOf("function sincronizza(") === -1 || codice.indexOf("function aggiornaDaGitHub(") === -1)
    throw new Error("il file scaricato da GitHub non sembra lo script della sala: non lo installo");
  if (confrontaVersioni(nuova, VERSIONE_SCRIPT) <= 0) {
    if (aMano) Logger.log("Aggiornamento: lo script è già all'ultima versione (" + VERSIONE_SCRIPT + "; su GitHub " + nuova + ").");
    return false;
  }
  const manifestoGitHub = JSON.parse(scaricaDaGitHub("appsscript.json"));
  const api = "https://script.googleapis.com/v1/projects/" + ScriptApp.getScriptId() + "/content";
  const auth = { Authorization: "Bearer " + ScriptApp.getOAuthToken() };
  const letto = UrlFetchApp.fetch(api, { headers: auth, muteHttpExceptions: true });
  if (letto.getResponseCode() !== 200) throw new Error(erroreApiScript(letto));
  const files = JSON.parse(letto.getContentText()).files || [];
  const principale = files.filter((f) => f.type === "SERVER_JS" && f.source.indexOf("const VERSIONE_SCRIPT") !== -1);
  const manifesto = files.find((f) => f.type === "JSON" && f.name === "appsscript");
  if (principale.length !== 1 || !manifesto) throw new Error("nel progetto non trovo un solo file dello script e il suo appsscript.json: aggiorna a mano");
  const unito = unisciManifesto(manifesto.source, manifestoGitHub);
  if (unito.nuoviPermessi.length && !aMano) {
    Logger.log("Aggiornamento: la versione " + nuova + " chiede permessi nuovi (" + unito.nuoviPermessi.join(", ") +
      "): non la installo da solo. Apri lo script, esegui «aggiornaOra» e poi «installa».");
    return false;
  }
  principale[0].source = codice;
  manifesto.source = unito.testo;
  const scritto = UrlFetchApp.fetch(api, {
    method: "put", contentType: "application/json", headers: auth, muteHttpExceptions: true,
    payload: JSON.stringify({ files: files.map((f) => ({ name: f.name, type: f.type, source: f.source })) }),
  });
  if (scritto.getResponseCode() !== 200) throw new Error(erroreApiScript(scritto));
  Logger.log("Aggiornamento: installata la versione " + nuova + " (prima " + VERSIONE_SCRIPT + "); vale dal prossimo giro." +
    (unito.nuoviPermessi.length ? " Ora esegui «installa» per confermare i permessi nuovi: " + unito.nuoviPermessi.join(", ") : ""));
  return true;
}

function scaricaDaGitHub(nome) {
  const r = UrlFetchApp.fetch(AGGIORNA_DA + nome + "?t=" + Date.now(), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error("GitHub → HTTP " + r.getResponseCode() + " scaricando " + nome);
  return r.getContentText();
}

const versioneScript = (codice) => (String(codice).match(/const VERSIONE_SCRIPT = "(\d{4}-\d{2}-\d{2}\.\d+)"/) || [])[1] || "";

// "2026-12-15.2" > "2026-12-15.1" > "2026-12-01.9"; con una versione illeggibile non si aggiorna (0)
function confrontaVersioni(a, b) {
  const pa = /^(\d{4}-\d{2}-\d{2})\.(\d+)$/.exec(a || ""), pb = /^(\d{4}-\d{2}-\d{2})\.(\d+)$/.exec(b || "");
  if (!pa || !pb) return 0;
  if (pa[1] !== pb[1]) return pa[1] < pb[1] ? -1 : 1;
  return Math.sign(Number(pa[2]) - Number(pb[2]));
}

// il manifest di GitHub, tenendo i permessi e i servizi in più del progetto (es. il calendario in scrittura per «+app»)
function unisciManifesto(testoAttuale, nuovo) {
  const attuale = JSON.parse(testoAttuale || "{}");
  const prima = attuale.oauthScopes || [], dopo = nuovo.oauthScopes || [];
  const unito = Object.assign({}, nuovo, { oauthScopes: dopo.concat(prima.filter((s) => dopo.indexOf(s) === -1)) });
  const servizi = ((nuovo.dependencies || {}).enabledAdvancedServices || []).slice();
  ((attuale.dependencies || {}).enabledAdvancedServices || []).forEach((s) => {
    if (!servizi.some((x) => x.serviceId === s.serviceId)) servizi.push(s);
  });
  if (servizi.length) unito.dependencies = Object.assign({}, nuovo.dependencies, { enabledAdvancedServices: servizi });
  return { testo: JSON.stringify(unito, null, 2), nuoviPermessi: dopo.filter((s) => prima.indexOf(s) === -1) };
}

function erroreApiScript(res) {
  const t = res.getContentText();
  if (/Apps Script API|usersettings/i.test(t)) return "per questo account è spento l'interruttore «API Google Apps Script»: accendilo in https://script.google.com/home/usersettings";
  if (res.getResponseCode() === 403) return "manca il permesso di aggiornare lo script (script.projects): incolla l'appsscript.json di GitHub ed esegui «installa»";
  return "API di Apps Script → HTTP " + res.getResponseCode() + ": " + t.slice(0, 300);
}

/* ---------------- calendario ---------------- */

function calendario(cfg) {
  return cfg.calendario ? CalendarApp.getCalendarById(cfg.calendario) : CalendarApp.getDefaultCalendar();
}

const creatoDallApp = (e) => e && e.getTag(CONTRASSEGNO) === "1";

function sincronizzaCalendario(cfg, scrivi) {
  const cal = calendario(cfg);
  if (!cal) throw new Error("Calendario non trovato: " + cfg.calendario);
  const scritti = [], cancellati = [];

  // 1. solo in modalità "calendario": scrivo le prenotazioni create o modificate nell'app
  const pending = scrivi ? rpc(cfg, "sync_calendar_pending", {}) : {};
  (pending.scrivi || []).forEach((b) => {
    try {
      const ev = b.gcal_id ? cal.getEventById(b.gcal_id) : null;
      if (ev && !creatoDallApp(ev)) {
        // evento nato sul calendario: non lo tocco, segno solo che è allineato
        scritti.push({ id: b.id });
        return;
      }
      const titolo = titoloCalendario(b);
      let e = ev;
      if (b.giornata_intera) {
        const giorno = dataLocale(b.data, "00:00");
        if (e) { e.setAllDayDate(giorno); e.setTitle(titolo); }
        else e = cal.createAllDayEvent(titolo, giorno);
      } else {
        const inizio = dataLocale(b.data, b.inizio), fine = dataLocale(b.data, b.fine);
        if (e) { e.setTime(inizio, fine); e.setTitle(titolo); }
        else e = cal.createEvent(titolo, inizio, fine);
      }
      e.setTag(CONTRASSEGNO, "1");
      e.setDescription(b.note || "");
      scritti.push({ id: b.id, gcal_id: e.getId() });
    } catch (err) {
      Logger.log("Non scritto " + b.titolo + ": " + err);
    }
  });
  (pending.cancella || []).forEach((id) => {
    try {
      const e = cal.getEventById(id);
      if (creatoDallApp(e)) e.deleteEvent(); // gli eventi nati sul calendario non vengono mai cancellati
      cancellati.push(id);
    } catch (err) {
      Logger.log("Non cancellato " + id + ": " + err);
    }
  });
  if (scritti.length || cancellati.length) rpc(cfg, "sync_calendar_ack", { p_written: scritti, p_deleted: cancellati });

  // 2. poi leggo il calendario e aggiorno l'app
  // gli ultimi 60 giorni; con CALENDARIO_DAL (es. 2026-01-01) da quel giorno (in standby: va aggiunta a mano)
  const oggi = new Date();
  const dalProp = PropertiesService.getScriptProperties().getProperty("CALENDARIO_DAL");
  const dalGiorno = dalProp && /^\d{4}-\d{2}-\d{2}$/.test(dalProp) ? dataLocale(dalProp, "00:00").getTime() : Infinity;
  const da = new Date(Math.min(dalGiorno, oggi.getTime() - GIORNI_INDIETRO * 864e5));
  const a = new Date(oggi.getTime() + GIORNI_AVANTI * 864e5);
  const eventi = cal.getEvents(da, a).map(eventoPerApp).filter(Boolean);
  const esito = rpc(cfg, "sync_calendar_pull", {
    p_from: Utilities.formatDate(da, FUSO, "yyyy-MM-dd"),
    p_to: Utilities.formatDate(a, FUSO, "yyyy-MM-dd"),
    p_events: eventi,
  });
  Logger.log("Calendario: scritti " + scritti.length + ", cancellati " + cancellati.length + ", dall'app → " + JSON.stringify(esito));
}

/* ---------------- secondo calendario, gestito dall'app ---------------- */
const CHIAVE_APP = "chiaveSalaApp"; // tag invisibile con la chiave dell'elemento dell'app (b:prenotazione, p:proiezione, s:sopralluogo)
function sincronizzaCalendarioApp(cfg) {
  if (!cfg.calendarioApp) throw new Error("Manca la proprietà CALENDARIO_APP (id del secondo calendario)");
  const cal = CalendarApp.getCalendarById(cfg.calendarioApp);
  if (!cal) throw new Error("Calendario dell'app non trovato: " + cfg.calendarioApp);
  const principale = calendario(cfg);
  if (principale && principale.getId() === cal.getId()) throw new Error("CALENDARIO_APP deve essere un calendario diverso da quello principale della sala");
  const voluti = rpc(cfg, "sync_calendario_app", {}) || [];
  const oggi = new Date(), da = new Date(oggi.getTime() - 31 * 864e5), a = new Date(oggi.getTime() + 367 * 864e5);
  const esistenti = {};
  cal.getEvents(da, a).forEach((e) => { const k = e.getTag(CHIAVE_APP); if (k) { if (esistenti[k]) e.deleteEvent(); else esistenti[k] = e; } });
  let creati = 0, aggiornati = 0, cancellati = 0, cambi = 0;
  const MAX = 80; // al massimo 80 modifiche per giro, il resto al giro dopo (limiti di Google Calendar)
  voluti.forEach((v) => {
    if (cambi >= MAX) return;
    const e = esistenti[v.chiave];
    delete esistenti[v.chiave];
    const inizio = v.giornata ? dataLocale(v.data, "00:00") : dataLocale(v.data, v.inizio);
    const fine = v.giornata ? null : dataLocale(v.data, v.fine > v.inizio ? v.fine : "23:59");
    if (e && e.isAllDayEvent() === !!v.giornata) {
      const ok = e.getTitle() === v.titolo && (e.getDescription() || "") === (v.descrizione || "") &&
        (v.giornata ? e.getAllDayStartDate().getTime() === inizio.getTime() : e.getStartTime().getTime() === inizio.getTime() && e.getEndTime().getTime() === fine.getTime());
      if (ok) return;
      e.setTitle(v.titolo); e.setDescription(v.descrizione || "");
      if (v.giornata) e.setAllDayDate(inizio); else e.setTime(inizio, fine);
      aggiornati++; cambi++;
      return;
    }
    if (e) { e.deleteEvent(); cambi++; }
    const nuovo = v.giornata ? cal.createAllDayEvent(v.titolo, inizio) : cal.createEvent(v.titolo, inizio, fine);
    nuovo.setDescription(v.descrizione || "");
    nuovo.setTag(CHIAVE_APP, v.chiave);
    creati++; cambi++;
    Utilities.sleep(120);
  });
  // ciò che non c'è più nell'app (annullato, spostato fuori periodo, cancellato): solo eventi creati dallo script
  Object.keys(esistenti).forEach((k) => { if (cambi < MAX) { esistenti[k].deleteEvent(); cancellati++; cambi++; } });
  Logger.log("Calendario dell'app: " + voluti.length + " elementi · creati " + creati + ", aggiornati " + aggiornati + ", cancellati " + cancellati + (cambi >= MAX ? " (continua al prossimo giro)" : ""));
}
// da eseguire a mano per provare il calendario dell'app
function provaCalendarioApp() {
  const cfg = leggiImpostazioni();
  Logger.log("Modalità: " + cfg.modalita + (/(^|\+)app(\+|$)/.test(cfg.modalita) ? "" : "  ← manca «+app»: l'aggiornamento automatico non partirà"));
  sincronizzaCalendarioApp(cfg);
}

function eventoPerApp(e) {
  const titoloGrezzo = (e.getTitle() || "").trim();
  if (!titoloGrezzo) return null;
  const giornata = e.isAllDayEvent();
  const inizio = giornata ? e.getAllDayStartDate() : e.getStartTime();
  const fine = giornata ? null : e.getEndTime();
  const data = Utilities.formatDate(inizio, FUSO, "yyyy-MM-dd");
  let oraFine = giornata ? "23:59" : Utilities.formatDate(fine, FUSO, "HH:mm");
  const oraInizio = giornata ? "00:00" : Utilities.formatDate(inizio, FUSO, "HH:mm");
  if (!giornata && (Utilities.formatDate(fine, FUSO, "yyyy-MM-dd") !== data || oraFine <= oraInizio)) oraFine = "23:59";
  const p = analizzaTitolo(titoloGrezzo);
  // gli eventi ricorrenti (es. cineforum) hanno lo stesso id per tutte le date: aggiungo la data
  const id = e.isRecurringEvent() ? e.getId() + "|" + data : e.getId();
  return {
    gcal_id: id,
    titolo: p.titolo,
    referente: p.referente,
    telefono: p.telefono,
    tipo: indovinaTipo(p.titolo),
    stato: p.stato,
    data: data,
    inizio: oraInizio,
    fine: oraFine,
    giornata_intera: giornata,
    comune: p.comune,
    note: (e.getDescription() || "").replace(/<[^>]+>/g, " ").trim().slice(0, 2000),
  };
}

// "Conferenza ... Ref. Carnio Valerio 333-3899850 EVENTO DA PERFEZIONARE!!!"
function analizzaTitolo(t) {
  let stato = "confermata", titolo = t, referente = "", telefono = "";
  if (/^\s*annullat[oa]\b/i.test(titolo)) { stato = "annullata"; titolo = titolo.replace(/^\s*annullat[oa]\s*[–-]?\s*/i, ""); }
  if (/^\s*opzione\b/i.test(titolo)) { stato = "opzione"; titolo = titolo.replace(/^\s*opzione\s*[–-]?\s*/i, ""); }
  if (/da perfezionare/i.test(titolo)) { stato = "opzione"; titolo = titolo.replace(/\.?\s*evento da perfezionare!*/i, ""); }
  const m = titolo.match(/\bref\.?\s*([^0-9+]{2,60}?)\s*((?:\+39\s?)?[0-9][0-9 .\/-]{6,})/i);
  if (m) {
    referente = m[1].replace(/[.,;:\s]+$/, "").trim();
    telefono = m[2].trim();
    titolo = titolo.replace(m[0], "");
  }
  titolo = titolo.replace(/\s{2,}/g, " ").replace(/[\s.,;]+$/, "").trim();
  // serate della convenzione con il Comune: «Comune», «comunale» (Amministrazione comunale, Consiglio comunale…)
  const comune = /\b(comune|comunale|comunali)\b/i.test(t);
  return { titolo: titolo || t, referente: referente, telefono: telefono, stato: stato, comune: comune };
}

function titoloCalendario(b) {
  let t = b.titolo;
  if (b.referente) t += ". Ref. " + b.referente + (b.telefono ? " " + b.telefono : "");
  if (b.stato === "opzione") t = "OPZIONE – " + t;
  if (b.stato === "annullata") t = "ANNULLATO – " + t;
  return t;
}

function indovinaTipo(t) {
  const s = t.toLowerCase();
  if (/cineforum|proiezione|film|cinema/.test(s)) return "Cinema / proiezione";
  if (/teatro|spettacolo|concerto|musical/.test(s)) return "Spettacolo / concerto";
  if (/conferenza|incontro|serata|relatore|humanitas|aido/.test(s)) return "Conferenza / incontro";
  if (/catechismo|parrocchi|fidanzati|messa|genitori/.test(s)) return "Attività parrocchiale";
  if (/corso|laboratorio/.test(s)) return "Corso / laboratorio";
  if (/assemblea|riunione/.test(s)) return "Riunione / assemblea";
  return "";
}

function dataLocale(giorno, ora) {
  return Utilities.parseDate(giorno + " " + ora, FUSO, "yyyy-MM-dd HH:mm");
}

/* ---------------- cinema (Cinebot) ---------------- */

const CINEBOT_SITO = "https://ticket.cinebot.it";
const CINEBOT_SALA = "/s.tommasomoro/";
const CINEBOT_OGNI_MINUTI = 60;

// la programmazione cambia di rado: la leggo al massimo una volta all'ora
function leggiCinebotSeServe(cfg) {
  const props = PropertiesService.getScriptProperties();
  const ultima = Number(props.getProperty("CINEBOT_ULTIMA") || 0);
  if (Date.now() - ultima < CINEBOT_OGNI_MINUTI * 60000) return;
  leggiCinebot(cfg);
  props.setProperty("CINEBOT_ULTIMA", String(Date.now()));
}

function scaricaPagina(percorso) {
  const res = UrlFetchApp.fetch(CINEBOT_SITO + percorso, {
    muteHttpExceptions: true, followRedirects: true,
    headers: { "User-Agent": "Mozilla/5.0 (compatible; SalaSanTommasoMoro/1.0)", "Accept-Language": "it-IT,it;q=0.9" },
  });
  if (res.getResponseCode() !== 200) throw new Error("Cinebot " + percorso + " → HTTP " + res.getResponseCode() + " " + res.getContentText().slice(0, 200));
  return res.getContentText("UTF-8");
}

function testoPulito(html) {
  return html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/&egrave;/g, "è").replace(/&agrave;/g, "à").replace(/&ograve;/g, "ò").replace(/&igrave;/g, "ì").replace(/&ugrave;/g, "ù").replace(/&eacute;/g, "é")
    .replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

// le date di Cinebot non hanno l'anno: scelgo l'anno che le rende più vicine a oggi (al massimo 2 mesi nel passato)
function annoPer(giorno, mese, oggi) {
  const y = oggi.getFullYear();
  const d = new Date(y, mese - 1, giorno);
  return d < new Date(y, oggi.getMonth() - 2, oggi.getDate()) ? y + 1 : y;
}

function leggiCinebot(cfg) {
  const oggi = new Date();
  const home = scaricaPagina(CINEBOT_SALA);
  const films = {};
  Logger.log("Cinebot: pagina scaricata, " + home.length + " caratteri");
  const blocchi = home.match(/<a href="\/s\.tommasomoro\/(?:evento|titolo)\/\d+_[^"]*" class="eventi-item[\s\S]*?<\/a>/g) || [];
  blocchi.forEach((blk) => {
    const link = blk.match(/href="(\/s\.tommasomoro\/(evento|titolo)\/(\d+)_[^"]*)"/);
    const percorso = link[1], tipo = link[2], numero = link[3];
    const loc = blk.match(/src="(\/s\.tommasomoro\/titolo\/(\d+)\/locandina)"/);
    const idTitolo = loc ? loc[2] : (tipo === "titolo" ? numero : "evento-" + numero);
    const titolo = testoPulito((blk.match(/<h4 class="title">([\s\S]*?)<\/h4>/) || [])[1] || "");
    if (!titolo) return;
    // indizi per capire se è un film o un altro spettacolo: sottotitolo, prezzo, visto di censura (solo i film)
    const sotto = testoPulito((blk.match(/<h5 class="title">([\s\S]*?)<\/h5>/) || [])[1] || "");
    const prezzo = blk.match(/fa-shopping-cart"><\/i>\s*&euro;\s*([\d.,]+)/);
    const visto = testoPulito((blk.match(/class="film-classificazione-testo">([\s\S]*?)<\/div>/) || [])[1] || "");
    const f = films[idTitolo] || (films[idTitolo] = {
      cinebot_id: idTitolo, titolo: titolo,
      locandina: loc ? CINEBOT_SITO + loc[1] + "/hq" : "",
      url: CINEBOT_SITO + (tipo === "titolo" ? percorso : percorso),
      info: {},
      proiezioni: [],
    });
    if (sotto) f.info.sottotitolo = sotto;
    if (prezzo) f.info.prezzo = Number(prezzo[1].replace(",", "."));
    if (visto) f.info.classificazione = visto;
    const aggiungi = (key, data, ora) => { if (!f.proiezioni.some((p) => p.key === key)) f.proiezioni.push({ key: key, data: data, ora: ora }); };
    if (tipo === "evento") {
      // "Dom 01/11 21:00"
      const q = blk.match(/fa-calendar"><\/i>\s*[A-Za-zÀ-ú]+\s+(\d{1,2})\/(\d{1,2})\s+(\d{1,2}:\d{2})/);
      if (q) {
        const g = +q[1], m = +q[2];
        aggiungi("ev" + numero, annoPer(g, m, oggi) + "-" + ("0" + m).slice(-2) + "-" + ("0" + g).slice(-2), ("0" + q[3]).slice(-5));
      }
    } else {
      // pagina del titolo: una riga per ogni spettacolo, con data completa e ora
      const pagina = scaricaPagina(percorso);
      const righe = pagina.match(/<tr[^>]*data-date="\d{2}\/\d{2}\/\d{4}"[\s\S]*?<\/tr>/g) || [];
      righe.forEach((r) => {
        const d = r.match(/data-date="(\d{2})\/(\d{2})\/(\d{4})"/);
        const ev = r.match(/\/evento\/(\d+)/);
        const ora = r.match(/fa-clock"><\/i>\s*(\d{1,2}:\d{2})/);
        if (d && ev && ora) aggiungi("ev" + ev[1], d[3] + "-" + d[2] + "-" + d[1], ("0" + ora[1]).slice(-5));
      });
      f.url = CINEBOT_SITO + percorso;
    }
  });
  const elenco = Object.keys(films).map((k) => films[k]);
  if (!elenco.length) { Logger.log("Cinebot: nessun film trovato, la pagina potrebbe essere cambiata"); return; }
  const esito = rpc(cfg, "sync_cinebot_push", { p_films: elenco });
  Logger.log("Cinebot: " + JSON.stringify(esito));
}

/* ---------------- foglietto parrocchiale ---------------- */

const GIORNI_IT = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const MESI_IT = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
function dataIt(iso, conGiorno) {
  const p = iso.split("-").map(Number), d = new Date(p[0], p[1] - 1, p[2]);
  return (conGiorno ? GIORNI_IT[d.getDay()] + " " : "") + p[2] + " " + MESI_IT[p[1] - 1];
}

// il giovedì dalle 7, una volta sola: l'email al parroco con gli appuntamenti pubblici della settimana
function inviaFogliettoSeServe(cfg) {
  const ora = new Date();
  if (Utilities.formatDate(ora, FUSO, "u") !== "4" || Number(Utilities.formatDate(ora, FUSO, "H")) < 7) return;
  const d = rpc(cfg, "sync_foglietto", {});
  if (!d || !d.attivo || !d.email || d.inviato === d.oggi) return;
  mandaFoglietto(d, d.email);
  rpc(cfg, "sync_foglietto_inviato", {});
  Logger.log("Foglietto: email mandata a " + d.email);
}

// da eseguire a mano: manda l'email di prova a te (all'account dello script), non al parroco
function provaFoglietto() {
  const cfg = leggiImpostazioni();
  const d = rpc(cfg, "sync_foglietto", {});
  const me = Session.getEffectiveUser().getEmail();
  mandaFoglietto(d, me);
  Logger.log("Foglietto: email di prova mandata a " + me + (cfg.modalita.indexOf("foglietto") === -1 ? "  ← manca «+foglietto» nella MODALITA: il giovedì non partirà da sola" : ""));
}

function testoFoglietto(d) {
  // un rigo per giorno e titolo, con tutti gli orari
  const righe = [];
  (d.voci || []).forEach((v) => {
    const r = righe.find((x) => x.data === v.data && x.titolo === v.titolo);
    if (r) { if (v.ora) r.ore.push(v.ora); return; }
    righe.push({ data: v.data, titolo: v.titolo, tipo: v.tipo, ore: v.ora ? [v.ora] : [], prezzo: v.prezzo });
  });
  const riga = (r) => {
    const giorno = dataIt(r.data, true).replace(/^./, (c) => c.toUpperCase());
    const cosa = (["Sala", "Comune"].indexOf(r.tipo) === -1 ? r.tipo + ": " : "") + "«" + r.titolo + "»";
    const ore = r.ore.length ? ", ore " + r.ore.join(" e ") : "";
    const ingresso = r.prezzo === 0 ? " – ingresso libero" : r.prezzo > 0 ? " – ingresso " + String(r.prezzo).replace(".", ",") + " €" : "";
    return giorno + " – " + cosa + ore + ingresso;
  };
  const periodo = "da " + dataIt(d.dal, true) + " a " + dataIt(d.al, true);
  const saluto = "Caro " + (d.nome || "don Giorgio") + ",";
  const corpo = righe.length
    ? ["ecco gli appuntamenti della Sala San Tommaso Moro per il foglietto parrocchiale, " + periodo + ":", "", "SALA SAN TOMMASO MORO"].concat(righe.map(riga))
    : ["questa settimana (" + periodo + ") in Sala San Tommaso Moro non ci sono appuntamenti aperti al pubblico."];
  const testo = [saluto].concat(corpo, d.note ? ["", d.note] : [], ["", "Programma e biglietti: www.salasantommasomoro.it", "", "Grazie e buona giornata,", d.firma || "Sala San Tommaso Moro"]).join("\n");
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">' + testo.split("\n").map((l) => l === "SALA SAN TOMMASO MORO" ? "<b>" + l + "</b>" : esc(l)).join("<br>") + "</div>";
  return { oggetto: "Sala San Tommaso Moro – programma per il foglietto (" + dataIt(d.dal) + " – " + dataIt(d.al) + ")", testo: testo, html: html };
}

function mandaFoglietto(d, a) {
  const t = testoFoglietto(d);
  MailApp.sendEmail({ to: a, subject: t.oggetto, body: t.testo, htmlBody: t.html, name: "Sala San Tommaso Moro" });
}

/* ---------------- C1 (riepiloghi SIAE) ---------------- */

const C1_CARTELLA_SALA = "1LijEKEdzesBJlG57_fbOWlNcSnaQ05GL"; // cartella "C1" su Drive dell'account della sala
const C1_DAL = "2026-01-01";
const C1_RICERCA_EMAIL = "has:attachment filename:pdf newer_than:60d (C1 OR C1E OR riepilogo OR bordero OR borderò OR cinebot)";

// legge i PDF non ancora letti (cartella Drive e allegati email), al massimo `limite` per volta
function leggiC1(cfg, limite) {
  const props = memoriaC1();
  const fatti = (k) => props.getProperty("C1_" + k) === "1";
  const segna = (k) => props.setProperty("C1_" + k, "1");
  const daLeggere = [];

  // 1) cartella Drive (servizio DriveApp incluso in Apps Script, in sola lettura)
  const file = DriveApp.getFolderById(cfg.c1Cartella).getFilesByType(MimeType.PDF);
  while (file.hasNext()) {
    const f = file.next();
    const chiave = f.getId() + "_" + f.getLastUpdated().getTime();
    if (!fatti(chiave)) daLeggere.push({ chiave: chiave, nome: f.getName(), fonte: "drive", fonte_id: f.getId(), scarica: () => f.getBlob() });
  }

  // 2) allegati email
  const lista = Gmail.Users.Messages.list("me", { q: C1_RICERCA_EMAIL, maxResults: 50 });
  (lista.messages || []).forEach((m) => {
    if (fatti("mail_" + m.id)) return;
    const msg = Gmail.Users.Messages.get("me", m.id, { format: "full" });
    const allegati = [];
    const cerca = (p) => { if (p.filename && /\.pdf$/i.test(p.filename) && p.body && p.body.attachmentId) allegati.push(p); (p.parts || []).forEach(cerca); };
    cerca(msg.payload);
    if (!allegati.length) { segna("mail_" + m.id); return; }
    allegati.forEach((a, i) => daLeggere.push({
      chiave: i === allegati.length - 1 ? "mail_" + m.id : "mail_" + m.id + "_" + i, nome: a.filename, fonte: "email", fonte_id: m.id,
      scarica: () => Utilities.newBlob(byteDaGmail(Gmail.Users.Messages.Attachments.get("me", m.id, a.body.attachmentId).data), "application/pdf", a.filename),
    }));
  });

  const eventi = [], daSegnare = [];
  let letti = 0, scartati = 0;
  for (const f of daLeggere) {
    if (letti >= limite) break;
    letti++;
    try {
      const trovati = analizzaC1(testoDaPdfLocale(f.scarica().getBytes()));
      if (!trovati.length) scartati++;
      trovati.filter((e) => e.data >= C1_DAL).forEach((e) => eventi.push(Object.assign(e, { fonte: f.fonte, fonte_id: f.fonte_id, file_nome: f.nome })));
      daSegnare.push(f.chiave);
    } catch (err) {
      Logger.log("C1 non letto: " + f.nome + " → " + err.message);
    }
  }
  // i file si segnano come letti solo dopo che l'app ha ricevuto i dati: se l'invio fallisce, al giro dopo si riprova
  let esito = { c1: 0 };
  for (let i = 0; i < eventi.length; i += 25) {
    const r = rpc(cfg, "sync_c1_push", { p_items: eventi.slice(i, i + 25) });
    esito = { c1: esito.c1 + ((r && r.c1) || 0) };
  }
  daSegnare.forEach(segna);
  Logger.log("C1: file letti " + letti + " di " + daLeggere.length + " da leggere (" + scartati + " non sono C1), serate dal 2026 trovate " + eventi.length + " → " + JSON.stringify(esito));
}

// ---- decompressore DEFLATE minimo (formato zlib/FlateDecode), per leggere i PDF senza servizi esterni ----
function inflaZlib(dati) {
  const src = dati, out = [];
  let pos = 2, bitBuf = 0, bitCnt = 0; // salto l'intestazione zlib (2 byte)
  const bit = (n) => { while (bitCnt < n) { if (pos >= src.length) throw new Error("PDF troncato"); bitBuf |= (src[pos++] & 255) << bitCnt; bitCnt += 8; } const v = bitBuf & ((1 << n) - 1); bitBuf >>>= n; bitCnt -= n; return v; };
  const costruisci = (lunghezze) => {
    const conta = new Array(16).fill(0), offs = new Array(16).fill(0), simboli = [];
    lunghezze.forEach((l) => conta[l]++); conta[0] = 0;
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + conta[i - 1];
    lunghezze.forEach((l, s) => { if (l) simboli[offs[l]++] = s; });
    return { conta, simboli };
  };
  const decodifica = (t) => {
    let codice = 0, primo = 0, indice = 0;
    for (let l = 1; l < 16; l++) {
      codice |= bit(1); const c = t.conta[l];
      if (codice - c < primo) return t.simboli[indice + (codice - primo)];
      indice += c; primo += c; primo <<= 1; codice <<= 1;
    }
    throw new Error("Codice non valido nel PDF");
  };
  const BASE_L = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const EXTRA_L = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const BASE_D = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const EXTRA_D = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const fissaL = costruisci(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
  const fissaD = costruisci(new Array(30).fill(5));
  let ultimo = 0;
  while (!ultimo) {
    ultimo = bit(1);
    const tipo = bit(2);
    if (tipo === 0) {
      bitBuf = 0; bitCnt = 0;
      const len = (src[pos] & 255) | ((src[pos + 1] & 255) << 8); pos += 4;
      for (let i = 0; i < len; i++) out.push(src[pos++] & 255);
      continue;
    }
    let tl, td;
    if (tipo === 1) { tl = fissaL; td = fissaD; }
    else if (tipo === 2) {
      const hl = bit(5) + 257, hd = bit(5) + 1, hc = bit(4) + 4;
      const ordine = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
      const lc = new Array(19).fill(0);
      for (let i = 0; i < hc; i++) lc[ordine[i]] = bit(3);
      const tc = costruisci(lc), lens = [];
      while (lens.length < hl + hd) {
        const s = decodifica(tc);
        if (s < 16) lens.push(s);
        else if (s === 16) { const p = lens[lens.length - 1]; for (let r = bit(2) + 3; r > 0; r--) lens.push(p); }
        else if (s === 17) { for (let r = bit(3) + 3; r > 0; r--) lens.push(0); }
        else { for (let r = bit(7) + 11; r > 0; r--) lens.push(0); }
      }
      tl = costruisci(lens.slice(0, hl)); td = costruisci(lens.slice(hl));
    } else throw new Error("Blocco compresso non valido");
    for (;;) {
      let s = decodifica(tl);
      if (s < 256) { out.push(s); continue; }
      if (s === 256) break;
      s -= 257;
      const len = BASE_L[s] + bit(EXTRA_L[s]);
      const ds = decodifica(td), dist = BASE_D[ds] + bit(EXTRA_D[ds]);
      for (let i = 0; i < len; i++) out.push(out[out.length - dist]);
    }
  }
  return out;
}

// estrae il testo dai PDF semplici (come i C1 di Cinebot/JasperReports): ricompone le righe in base alla posizione
function testoDaPdfLocale(byte) {
  const b = Array.from(byte, (x) => x & 255);
  const latin = (arr) => arr.map((c) => String.fromCharCode(c)).join("");
  const testo = latin(b);
  // gli oggetti del PDF, con il contenuto dei flussi già decompresso
  const oggetti = {}, flussi = [];
  const reObj = /(\d+)\s+0\s+obj\b/g;
  let m;
  while ((m = reObj.exec(testo))) {
    const fineObj = testo.indexOf("endobj", reObj.lastIndex);
    if (fineObj < 0) break;
    const corpo = testo.slice(reObj.lastIndex, fineObj);
    const st = corpo.match(/stream\r?\n/);
    let dizionario = corpo, dati = null;
    if (st) {
      dizionario = corpo.slice(0, st.index);
      const inizio = reObj.lastIndex + st.index + st[0].length, fine = testo.indexOf("endstream", inizio);
      dati = b.slice(inizio, fine);
      if (/FlateDecode/.test(dizionario)) { try { dati = inflaZlib(dati); } catch (e) { dati = null; } }
      else if (/\/Filter/.test(dizionario)) dati = null;
    }
    oggetti[m[1]] = { diz: dizionario, dati: dati ? latin(dati) : null };
    if (dati) flussi.push(oggetti[m[1]]);
    reObj.lastIndex = fineObj;
  }
  // tabelle ToUnicode dei caratteri: nome del font → { codice → testo }, e quanti byte per codice
  const hexTesto = (h) => { let s = ""; for (let i = 0; i + 3 < h.length + 1; i += 4) s += String.fromCharCode(parseInt(h.substr(i, 4), 16)); return s; };
  const leggiCmap = (c) => {
    const mappa = {}; let larghezza = 1;
    (c.match(/begincodespacerange([\s\S]*?)endcodespacerange/) || [, ""])[1].replace(/<([0-9a-f]+)>/i, (_, h) => (larghezza = h.length / 2));
    (c.match(/beginbfchar[\s\S]*?endbfchar/g) || []).forEach((blocco) => blocco.replace(/<([0-9a-f]+)>\s*<([0-9a-f]+)>/gi, (_, a, d) => (mappa[parseInt(a, 16)] = hexTesto(d))));
    (c.match(/beginbfrange[\s\S]*?endbfrange/g) || []).forEach((blocco) => blocco.replace(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(<[0-9a-f]+>|\[[^\]]*\])/gi, (_, a, z, d) => {
      const da = parseInt(a, 16), a2 = parseInt(z, 16);
      if (d[0] === "<") { const base = parseInt(d.slice(1, -1), 16); for (let k = da; k <= a2; k++) mappa[k] = String.fromCharCode(base + k - da); }
      else (d.match(/<([0-9a-f]+)>/gi) || []).forEach((x, i) => (mappa[da + i] = hexTesto(x.slice(1, -1))));
    }));
    return { mappa, larghezza };
  };
  const font = {};
  Object.keys(oggetti).forEach((n) => {
    (oggetti[n].diz.match(/\/Font\s*<<([\s\S]*?)>>/g) || []).forEach((d) => d.replace(/\/([^\s/<>]+)\s+(\d+)\s+0\s+R/g, (_, nome, rif) => {
      const f = oggetti[rif], tu = f && (f.diz.match(/\/ToUnicode\s+(\d+)\s+0\s+R/) || [])[1];
      if (tu && oggetti[tu] && oggetti[tu].dati) font[nome] = leggiCmap(oggetti[tu].dati);
    }));
  });
  const decodifica = (codici, f) => {
    if (!f) return codici.map((c) => String.fromCharCode(c)).join("");
    let s = "";
    for (let i = 0; i < codici.length; i += f.larghezza) {
      const c = f.larghezza === 2 ? (codici[i] << 8) | (codici[i + 1] || 0) : codici[i];
      s += f.mappa[c] != null ? f.mappa[c] : f.larghezza === 1 ? String.fromCharCode(c) : "";
    }
    return s;
  };
  const daLetterale = (q) => {
    const out = [];
    for (let i = 1; i < q.length - 1; i++) {
      let c = q[i];
      if (c === "\\") {
        const n = q[++i];
        const ott = q.slice(i).match(/^[0-7]{1,3}/);
        if (ott) { out.push(parseInt(ott[0], 8)); i += ott[0].length - 1; continue; }
        out.push(({ n: 10, r: 13, t: 9, b: 8, f: 12 })[n] ?? n.charCodeAt(0));
      } else out.push(c.charCodeAt(0));
    }
    return out;
  };
  const voci = [];
  flussi.forEach((fl) => {
    const p = fl.dati;
    if (!/\bBT\b/.test(p)) return;
    // pagina capovolta («1 0 0 -1 … cm»): le righe vanno dall'alto in basso con la y che cresce
    const giu = /^\s*q?\s*1 0 -?0 -1 [-\d.]+ [-\d.]+ cm/.test(p) ? -1 : 1;
    let fontCorrente = null;
    p.split(/\bBT\b/).slice(1).forEach((bl) => {
      const corpo = bl.split(/\bET\b/)[0];
      let x = 0, y = 0;
      const tm = corpo.match(/([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+Tm/);
      if (tm) { x = +tm[5]; y = +tm[6]; }
      const td = corpo.match(/([-\d.]+)\s+([-\d.]+)\s+T[dD]/);
      if (!tm && td) { x = +td[1]; y = +td[2]; }
      let s = "";
      const reOp = /\/([^\s/]+)\s+[-\d.]+\s+Tf|\((?:\\.|[^\\)])*\)\s*Tj|<[0-9a-fA-F\s]*>\s*Tj|\[(?:[^\]]*)\]\s*TJ/g;
      let k;
      while ((k = reOp.exec(corpo))) {
        if (k[1]) { fontCorrente = font[k[1]] || null; continue; }
        const parti = k[0].match(/\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]*>/g) || [];
        s += parti.map((q) => q[0] === "<" ? decodifica((q.slice(1, -1).replace(/\s/g, "").match(/../g) || []).map((h) => parseInt(h, 16)), fontCorrente) : decodifica(daLetterale(q), fontCorrente)).join("");
      }
      if (s.trim()) voci.push({ x, y: y * giu, s: s.trim() });
    });
  });
  // righe dall'alto in basso, parole da sinistra a destra (tolleranza di 3 punti sull'altezza)
  voci.sort((a, c) => c.y - a.y || a.x - c.x);
  const righe = [];
  voci.forEach((v) => {
    const r = righe.find((rr) => Math.abs(rr.y - v.y) <= 3);
    if (r) r.v.push(v); else righe.push({ y: v.y, v: [v] });
  });
  righe.sort((a, c) => c.y - a.y);
  return righe.map((r) => r.v.sort((a, c) => a.x - c.x).map((v) => v.s).join(" ")).join("\n");
}

// riconosce uno o più eventi in un riepilogo C1 (testo estratto dal PDF)
const NUM = "\\d{1,3}(?:\\.\\d{3})*,\\d{2}";
function numIt(s) { return Number(String(s).replace(/\./g, "").replace(",", ".")) || 0; }
function analizzaC1(testoGrezzo) {
  const t = testoGrezzo.replace(/\s+/g, " ");
  const parti = t.split(/Titolo dell'opera\s*\/\s*manifestazione:/i).slice(1);
  const eventi = [];
  const prima = t.split(/Titolo dell'opera\s*\/\s*manifestazione:/i);
  parti.forEach((p, i) => {
    const intestazione = prima[i];
    const tipo = (intestazione.match(/Tipo evento \(1\):\s*([^:]*?)\s*$/i) || [])[1] || "";
    const titolo = ((p.match(/^\s*(.*?)\s+Autore:/) || [])[1] || "").trim();
    const autore = ((p.match(/Autore:\s*(.*?)\s+Esecutore:/) || [])[1] || "").trim();
    const naz = ((p.match(/Nazionalit[àa]:\s*(.*?)\s+Numero opere/) || [])[1] || "").trim();
    const d = p.match(/Data evento:\s*(\d{2})\/(\d{2})\/(\d{4})/);
    const o = p.match(/Ora evento:\s*(\d{1,2})[.:,](\d{2})/);
    if (!titolo || !d) return;
    const fine = p.search(/TOTALE GENERALE:/i);
    const corpo = fine >= 0 ? p.slice(0, fine + 200) : p;
    const reRiga = new RegExp("\\b([A-Z]{2})\\s+(\\d+)\\s+([A-Z]\\d{1,2})\\s+(?:([A-Za-zÀ-ú][A-Za-zÀ-ú .'-]*?)\\s+)?(" + NUM + ")\\s+(\\d+)\\s+(" + NUM + ")\\s+(" + NUM + ")\\s+(" + NUM + ")\\s+(" + NUM + ")\\s+(" + NUM + ")\\s+(" + NUM + ")\\s+(\\d+)", "g");
    const righe = [];
    const preassolta = corpo.search(/TOTALE IVA da assolvere:/i);
    let m;
    while ((m = reRiga.exec(corpo))) {
      righe.push({
        settore: m[1], capienza: Number(m[2]), codice: m[3], descrizione: (m[4] || "").trim(), prezzo: numIt(m[5]), n: Number(m[6]),
        lordo: numIt(m[7]), imponibile_iva: numIt(m[11]), iva: numIt(m[12]), annullati: Number(m[13]),
        iva_preassolta: preassolta >= 0 && m.index > preassolta,
      });
    }
    const tot = corpo.match(new RegExp("TOTALE GENERALE:\\s*(\\d+)\\s+(" + NUM + ")\\s+(" + NUM + ")\\s+(" + NUM + ")\\s+(" + NUM + ")\\s+(" + NUM + ")\\s+(" + NUM + ")", "i"));
    const omaggi = righe.filter((r) => r.prezzo === 0 || /^O/.test(r.codice)).reduce((s, r) => s + r.n, 0);
    const spettatori = tot ? Number(tot[1]) : righe.reduce((s, r) => s + r.n, 0);
    eventi.push({
      titolo, autore, nazionalita: naz, tipo_evento: tipo.replace(/^\d+\s*-?\s*/, "").trim(),
      data: d[3] + "-" + d[2] + "-" + d[1], ora: o ? ("0" + o[1]).slice(-2) + ":" + o[2] : "00:00",
      spettatori, omaggi, paganti: spettatori - omaggi, capienza: righe.reduce((mx, r) => Math.max(mx, r.capienza || 0), 0),
      lordo: tot ? numIt(tot[2]) : righe.reduce((s, r) => s + r.lordo, 0),
      imponibile_iva: tot ? numIt(tot[6]) : righe.reduce((s, r) => s + r.imponibile_iva, 0),
      iva: tot ? numIt(tot[7]) : righe.reduce((s, r) => s + r.iva, 0),
      righe,
    });
  });
  return eventi;
}

// dimentica quali C1 sono già stati letti: al prossimo giro vengono riletti tutti (nell'app non si duplicano)
function azzeraC1() {
  spostaMemoriaC1();
  const props = memoriaC1();
  const chiavi = Object.keys(props.getProperties()).filter((k) => k.indexOf("C1_") === 0);
  chiavi.forEach((k) => props.deleteProperty(k));
  Logger.log("Memoria dei C1 azzerata (" + chiavi.length + " voci): verranno riletti tutti");
}

// la memoria dei C1 già letti sta tra le proprietà dell'utente, così non riempie l'elenco delle Proprietà script
function memoriaC1() { return PropertiesService.getUserProperties(); }

// sposta la vecchia memoria dei C1 fuori dalle Proprietà script (le versioni precedenti la salvavano lì)
function spostaMemoriaC1() {
  const script = PropertiesService.getScriptProperties(), utente = memoriaC1();
  const vecchie = Object.keys(script.getProperties()).filter((k) => k.indexOf("C1_") === 0 && k !== "C1_CARTELLA");
  vecchie.forEach((k) => { utente.setProperty(k, script.getProperty(k)); script.deleteProperty(k); });
  return vecchie.length;
}

// da eseguire a mano una volta: ripulisce l'elenco delle Proprietà script e attiva tutte le letture
function sistemaProprieta() {
  const spostate = spostaMemoriaC1();
  const script = PropertiesService.getScriptProperties();
  const parti = (script.getProperty("MODALITA") || "").toLowerCase().split("+").filter(Boolean);
  if (parti.indexOf("calendario") === -1 && parti.indexOf("lettura") === -1) parti.unshift("lettura");
  ["email", "cinema", "c1", "primanota"].forEach((p) => { if (parti.indexOf(p) === -1) parti.push(p); });
  script.setProperty("MODALITA", parti.join("+"));
  Logger.log("Spostate " + spostate + " voci di memoria dei C1 fuori dall'elenco. Proprietà script rimaste: " + Object.keys(script.getProperties()).join(", "));
  Logger.log("MODALITA ora è: " + parti.join("+"));
}

// da eseguire a mano: azzera la memoria, mostra cosa legge dal C1 più recente, poi legge subito fino a 60 C1
function provaC1() {
  const cfg = leggiImpostazioni();
  azzeraC1();
  Logger.log("Script versione " + VERSIONE_SCRIPT + " · modalità: " + cfg.modalita + (cfg.modalita.indexOf("c1") === -1 ? "  ← manca «+c1»: la lettura automatica non partirà" : ""));
  const it = DriveApp.getFolderById(cfg.c1Cartella).getFilesByType(MimeType.PDF);
  let ultimo = null;
  while (it.hasNext()) { const f = it.next(); if (!ultimo || f.getLastUpdated() > ultimo.getLastUpdated()) ultimo = f; }
  if (ultimo) {
    const testo = testoDaPdfLocale(ultimo.getBlob().getBytes());
    Logger.log("Esempio (" + ultimo.getName() + "): " + testo.replace(/\s+/g, " ").slice(0, 700));
    Logger.log("Riconosciuto: " + JSON.stringify(analizzaC1(testo).map((e) => ({ titolo: e.titolo, data: e.data, ora: e.ora, spettatori: e.spettatori, lordo: e.lordo }))));
  } else Logger.log("Nella cartella C1 non trovo PDF: controlla C1_CARTELLA");
  leggiC1(cfg, 60);
}

/* ---------------- Prima nota (file Excel .xlsx su Drive) ---------------- */

const PRIMA_NOTA_FILE = "1FhwKxeZpTFJP3prXtaejCP_niT8i6JdB"; // SalaTommasoMoro.xlsx: il registro dei conti, unica fonte dei dati economici
const PRIMA_NOTA_CARTELLA = "1KSzWGLti_4rA8h97tTTjOQ8pn8KHcG0s"; // cartella "prima nota" su Drive della sala (se il file sopra non si apre)

// legge la prima nota solo quando il file è cambiato (o sempre, con forza = true)
function leggiPrimaNota(cfg, forza) {
  const props = PropertiesService.getScriptProperties();
  const f = filePrimaNota(cfg);
  if (!f.fonte) {
    // il file può essere stato appena cancellato e non ancora ricaricato: si aspetta in silenzio per 3 giorni
    const ultima = +props.getProperty("PN_LETTA") || 0;
    const msg = "Prima nota: non trovo SalaTommasoMoro.xlsx né un altro registro .xlsx nella cartella «prima nota»";
    if (ultima && Date.now() - ultima < 3 * 864e5) { Logger.log(msg + " (forse lo stanno ricaricando: riprovo più tardi)"); return; }
    throw new Error(msg);
  }
  props.setProperty("PN_LETTA", String(Date.now()));
  const chiave = [f.fonte, f.arricchimento].filter(Boolean).map((x) => x.getId() + "_" + x.getLastUpdated().getTime()).join("|");
  if (!forza && props.getProperty("PN_ULTIMO") === chiave) return;
  const righe = primaNotaDaXlsx(f.fonte.getBlob(), f.arricchimento ? f.arricchimento.getBlob() : null);
  if (!righe.length) throw new Error("Prima nota: nel file «" + f.fonte.getName() + "» non trovo i movimenti (fogli «Prima nota 26», «Prima nota 2025»… oppure «Prima nota»)");
  righe.forEach((r) => delete r.daRegole);
  const regole = primaNotaDaXlsx.regole || 0;
  const esito = rpc(cfg, "sync_prima_nota_push", { p_file: f.fonte.getName() + (f.arricchimento ? " + " + f.arricchimento.getName() : ""), p_rows: righe });
  props.setProperty("PN_ULTIMO", chiave);
  const e = righe.reduce((s, r) => s + (r.entrate || 0), 0), u = righe.reduce((s, r) => s + (r.uscite || 0), 0);
  Logger.log("Prima nota «" + f.fonte.getName() + "»" + (f.arricchimento ? " (con le correzioni di «" + f.arricchimento.getName() + "»)" : "") + ": " + righe.length + " movimenti, entrate " + e.toFixed(2) + ", uscite " + u.toFixed(2)
    + (regole ? ", " + regole + " classificati in automatico" : "") + " → " + JSON.stringify(esito));
}

// il file da leggere: SalaTommasoMoro.xlsx (PRIMA_NOTA_FILE). Chi tiene i conti lo scarica, lo cancella e ricarica quello
// aggiornato: il file nuovo ha un altro id. Allora si cerca il registro più recente (fogli «Prima nota 26», «Prima nota 2025»…)
// nella cartella «prima nota» e, se lì non c'è, in tutto Drive per nome («SalaTommasoMoro…xlsx»); quello trovato si ricorda
// (PN_FILE_TROVATO) per le volte dopo. Altrimenti un file «ordinato» com'era prima.
// Le correzioni di un file «ordinato» si usano solo se lo indica la proprietà PRIMA_NOTA_ORDINATA.
function filePrimaNota(cfg) {
  const props = PropertiesService.getScriptProperties(), memo = JSON.parse(props.getProperty("PN_TIPI") || "{}"), nuovo = {};
  const apri = (id) => { try { const f = DriveApp.getFileById(id); return f.isTrashed() ? null : f; } catch (e) { return null; } };
  // che tipo di file è (registro, ordinato o altro): si guarda solo quando il file cambia
  const tipo = (f) => {
    const m = memo[f.getId()], t = f.getLastUpdated().getTime();
    if (m && m.t === t) return (nuovo[f.getId()] = m).tipo;
    let x = "";
    try { x = tipoPrimaNota(fogliXlsx(f.getBlob())); } catch (e) { Logger.log("Prima nota: «" + f.getName() + "» non leggibile: " + e.message); }
    nuovo[f.getId()] = { t: t, tipo: x };
    return x;
  };
  // prima il file indicato nelle proprietà, poi SalaTommasoMoro.xlsx (se la proprietà è rimasta a un file vecchio)
  // e poi l'ultimo trovato; se uno di questi è il più recente della cartella, si usa senza altre ricerche
  let fonte = null;
  const trovato = props.getProperty("PN_FILE_TROVATO");
  const candidati = [...new Set([cfg.primaNotaFile, PRIMA_NOTA_FILE, trovato].filter(Boolean))].map((id) => ({ id: id, f: apri(id) }));
  const ricaricati = candidati.filter((c) => !c.f).map((c) => c.id);
  // un file nuovo nella cartella (ricaricato) vince su quello indicato, se è più recente
  const piuRecente = (() => {
    let m = null;
    [...new Set([cfg.primaNotaCartella, PRIMA_NOTA_CARTELLA].filter(Boolean))].forEach((id) => {
      try {
        const it = DriveApp.getFolderById(id).getFiles();
        while (it.hasNext()) { const f = it.next(); if (/\.xlsx$/i.test(f.getName()) && !f.isTrashed() && (!m || f.getLastUpdated() > m.getLastUpdated())) m = f; }
      } catch (e) { /* la cartella si guarda di nuovo più sotto */ }
    });
    return m;
  })();
  if (piuRecente && !candidati.some((c) => c.f && c.f.getId() === piuRecente.getId()) && candidati.every((c) => !c.f || c.f.getLastUpdated() < piuRecente.getLastUpdated()) && tipo(piuRecente) === "registro") fonte = piuRecente;
  if (!fonte) candidati.some((c) => {
    const f = c.f;
    if (!f) return false;
    if (tipo(f) !== "registro") { Logger.log("Prima nota: in «" + f.getName() + "» non trovo i fogli «Prima nota 26», «Prima nota 2025»…"); return false; }
    return (fonte = f);
  });
  if (!fonte && ricaricati.length) Logger.log("Prima nota: il file " + ricaricati.join(", ") + " non c'è più o è nel cestino (forse è stato ricaricato): cerco quello nuovo");
  if (!fonte) {
    const xlsx = [];
    [...new Set([cfg.primaNotaCartella, PRIMA_NOTA_CARTELLA].filter(Boolean))].forEach((id) => {
      try {
        const it = DriveApp.getFolderById(id).getFiles();
        while (it.hasNext()) { const f = it.next(); if (/\.xlsx$/i.test(f.getName()) && !f.isTrashed()) xlsx.push(f); }
      } catch (e) { Logger.log("Prima nota: la cartella " + id + " non si apre (" + e.message + ")"); }
    });
    // fuori dalla cartella: per nome in tutto Drive (se è stato ricaricato altrove)
    if (!xlsx.some((f) => tipo(f) === "registro")) {
      try {
        const it = DriveApp.searchFiles('title contains "SalaTommasoMoro" and trashed = false');
        while (it.hasNext()) { const f = it.next(); if (/\.xlsx$/i.test(f.getName())) xlsx.push(f); }
      } catch (e) { Logger.log("Prima nota: ricerca in Drive non riuscita (" + e.message + ")"); }
    }
    xlsx.sort((a, b) => b.getLastUpdated() - a.getLastUpdated());
    fonte = xlsx.find((f) => tipo(f) === "registro") || xlsx.find((f) => tipo(f) === "ordinato") || null;
    if (fonte) Logger.log("Prima nota: uso «" + fonte.getName() + "» (" + fonte.getId() + ")");
  }
  if (fonte) props.setProperty("PN_FILE_TROVATO", fonte.getId());
  props.setProperty("PN_TIPI", JSON.stringify(nuovo));
  let arricchimento = null;
  const idOrd = props.getProperty("PRIMA_NOTA_ORDINATA");
  if (fonte && idOrd && tipo(fonte) === "registro") {
    arricchimento = apri(idOrd);
    if (!arricchimento) Logger.log("Prima nota: il file ordinato " + idOrd + " (PRIMA_NOTA_ORDINATA) non si apre o è nel cestino: lo ignoro");
  }
  return { fonte: fonte, arricchimento: arricchimento };
}
const normPn = (s) => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
const fogliRegistro = (fogli) => Object.keys(fogli).filter((n) => /^\s*prima\s*nota\s*(\d{2}|\d{4})\s*$/i.test(n));
function tipoPrimaNota(fogli) {
  if (fogliRegistro(fogli).length) return "registro";
  if (Object.keys(fogli).some((n) => normPn(n) === "primanota") && Object.keys(fogli).some((n) => normPn(n).indexOf("pianodeiconti") !== -1)) return "ordinato";
  return "";
}

// apre il file Excel (è uno zip di file XML) e ne legge i fogli come tabelle di valori
function fogliXlsx(blob) {
  const voci = {};
  Utilities.unzip(Utilities.newBlob(blob.getBytes(), "application/zip", "file.zip")).forEach((b) => (voci[b.getName()] = b));
  const testo = (n) => (voci[n] ? voci[n].getDataAsString("UTF-8") : "");
  const xmlTesto = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&");
  const condivise = (testo("xl/sharedStrings.xml").match(/<si>[\s\S]*?<\/si>/g) || [])
    .map((si) => xmlTesto((si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, "")).join("")));
  const rels = {};
  (testo("xl/_rels/workbook.xml.rels").match(/<Relationship\b[^>]*>/g) || []).forEach((r) => {
    const id = (r.match(/Id="([^"]+)"/) || [])[1], t = (r.match(/Target="([^"]+)"/) || [])[1];
    if (id && t) rels[id] = t.replace(/^\/?(xl\/)?/, "xl/");
  });
  const fogli = {};
  (testo("xl/workbook.xml").match(/<sheet\b[^>]*>/g) || []).forEach((s) => {
    const nome = xmlTesto((s.match(/name="([^"]*)"/) || [])[1] || "");
    const rid = (s.match(/r:id="([^"]+)"/) || [])[1];
    const xml = testo(rels[rid] || "");
    const righe = [];
    (xml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || []).forEach((riga) => {
      const r = +((riga.match(/<row\b[^>]*\br="(\d+)"/) || [])[1]) || righe.length + 1;
      const valori = [];
      (riga.match(/<c\b[^>]*\/>|<c\b[^>]*>[\s\S]*?<\/c>/g) || []).forEach((c) => {
        const ref = (c.match(/\br="([A-Z]+)\d+"/) || [])[1];
        if (!ref) return;
        const col = ref.split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const tipo = (c.match(/\bt="([^"]+)"/) || [])[1];
        const v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let val = null;
        if (tipo === "s" && v != null) val = condivise[+v];
        else if (tipo === "inlineStr") val = xmlTesto((c.match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1] || "");
        else if (tipo === "str" || tipo === "e") val = v != null ? xmlTesto(v) : null;
        else if (tipo === "b") val = v === "1";
        else if (v != null) val = Number(v);
        valori[col] = val;
      });
      righe[r - 1] = valori;
    });
    fogli[nome] = righe;
  });
  return fogli;
}

// i movimenti: dal registro (con le correzioni del file ordinato, se c'è) oppure dal file ordinato
function primaNotaDaXlsx(blob, blobArricchimento) {
  const fogli = fogliXlsx(blob);
  if (tipoPrimaNota(fogli) === "registro") return primaNotaRegistro(fogli, blobArricchimento ? primaNotaOrdinata(fogliXlsx(blobArricchimento)) : []);
  return primaNotaOrdinata(fogli);
}
// il file «ordinato»: foglio «Prima nota» con codici di settore e categoria; nomi dal foglio «Piano dei conti»
function primaNotaOrdinata(fogli) {
  const norm = normPn;
  const nomeFoglio = (cerca) => Object.keys(fogli).find((n) => norm(n) === cerca) || Object.keys(fogli).find((n) => norm(n).indexOf(cerca) !== -1);
  const pn = fogli[nomeFoglio("primanota")] || [];
  const pc = fogli[nomeFoglio("pianodeiconti")] || [];
  const settori = {}, categorie = {};
  pc.forEach((r) => {
    if (!r) return;
    if (typeof r[0] === "number" && r[1]) settori[r[0]] = String(r[1]).trim();
    if (r[3] && /^[EU]\d+$/i.test(String(r[3]).trim()) && r[5]) categorie[String(r[3]).trim().toUpperCase()] = { tipo: String(r[4] || "").trim(), nome: String(r[5]).trim() };
  });
  const iHead = pn.findIndex((r) => r && r.some((v) => norm(v) === "data") && r.some((v) => norm(v).indexOf("entrate") === 0));
  if (iHead < 0) return [];
  const h = pn[iHead].map(norm);
  const col = (...nomi) => h.findIndex((x) => nomi.some((n) => x === n || x.indexOf(n) === 0));
  const C = {
    n: col("n"), data: col("data"), anno: col("annocompetenza"), sett: col("codsettore"), settNome: col("settore"), cat: col("codcat"), catNome: col("categoria"),
    contro: col("controparte"), descr: col("descrizione"), doc: col("ndocumento"), evento: col("eventotitolo", "evento"),
    entrate: col("entrate"), uscite: col("uscite"), tipo: col("tipomovimento"), file: col("documentoindrive"), note: col("note"), riga: col("rigaprimanota"),
  };
  const dataIso = (v) => {
    if (typeof v === "number") { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5); return d.toISOString().slice(0, 10); }
    const m = String(v || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    return m ? m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2) : null;
  };
  const importo = (v) => (typeof v === "number" ? v : v ? Number(String(v).replace(/[€\s.]/g, "").replace(",", ".")) || 0 : 0);
  const txt = (r, i) => (i >= 0 && r[i] != null ? String(r[i]).trim() : "");
  const out = [];
  pn.slice(iHead + 1).forEach((r) => {
    if (!r) return;
    const data = dataIso(r[C.data]);
    const e = importo(r[C.entrate]), u = importo(r[C.uscite]);
    if (!data || (!e && !u)) return;
    const cs = r[C.sett] != null && r[C.sett] !== "" ? Number(r[C.sett]) : null;
    const cc = txt(r, C.cat).toUpperCase();
    out.push({
      n: typeof r[C.n] === "number" ? r[C.n] : out.length + 1, data: data,
      anno: typeof r[C.anno] === "number" ? r[C.anno] : +data.slice(0, 4),
      cod_settore: cs, settore: settori[cs] || txt(r, C.settNome) || (cs != null ? "Settore " + cs : "Senza settore"),
      cod_cat: cc, categoria: (categorie[cc] && categorie[cc].nome) || txt(r, C.catNome) || cc || "Senza categoria",
      controparte: txt(r, C.contro), descrizione: txt(r, C.descr), n_documento: txt(r, C.doc), evento: txt(r, C.evento),
      entrate: Math.round(e * 100) / 100, uscite: Math.round(u * 100) / 100,
      tipo_movimento: txt(r, C.tipo) || "Movimento", documento: txt(r, C.file), note: txt(r, C.note),
      riga: typeof r[C.riga] === "number" ? r[C.riga] : null,
    });
  });
  return out;
}

/* il registro di chi tiene i conti: fogli «Prima nota 26», «Prima nota 2025»… con le colonne
   anno rif. · codice · Data · descrizione · nr fatt. · entrate · uscite · data/evento · Codice Evento */
const SETTORI_PN = { 2: "Affitto sala", 3: "Donazioni", 4: "Costi struttura sala", 5: "Energia asilo", 101: "Cinema in famiglia", 102: "Cineforum",
  103: "Teatro", 104: "Musica", 105: "Danza", 106: "Auditorium Trebaseleghe", 107: "Rassegna cinema" };
const CATEGORIE_PN = { E01: "Biglietteria (borderò C1)", E02: "Affitto / utilizzo sala", E03: "Erogazioni liberali e donazioni", E99: "Altre entrate",
  U01: "Noleggio film e licenze", U02: "SIAE diritti d'autore", U03: "Biglietteria online, commissioni e POS", U04: "Programmazione ACEC",
  U05: "Compagnie, artisti e organizzazione spettacoli", U06: "Service audio e luci", U07: "Extra serata (ospitalità, foto, trasporti)",
  U08: "Energia elettrica", U09: "Acqua", U10: "Manutenzioni e sicurezza impianti", U11: "Comunicazione e social media", U12: "Telefonia e allarme",
  U13: "Assicurazioni", U14: "Materiali e piccoli acquisti", U15: "Rassegna Auditorium Trebaseleghe", U99: "Altre uscite" };
// la categoria dalla descrizione (regole ricavate dalle righe già sistemate a mano)
function categoriaPn(testo, entrata, settore) {
  const t = String(testo).toLowerCase();
  if (entrata) {
    if (/^\s*c1\b|\bc1\s|biglietter|borderò|bordero|\bstm\b.*bigliett|incasso serata/.test(t)) return "E01";
    if (/erogazione comune|convenzione/.test(t)) return "E02";
    if (/donaz|donoz|erogaz|liberal|offert|contribut/.test(t) || settore === 3) return "E03";
    if (/utilizzo sala|affitto|compenso|fattura|erogazione comune|convenzione/.test(t) || settore === 2) return "E02";
    return "E99";
  }
  if (/\bsiae\b/.test(t)) return "U02";
  if (/stripe|cinebot|\bcbot\b|numia|\bpos\b|commi\w*sion/.test(t)) return "U03";
  if (/\bacec\b/.test(t)) return "U04";
  if (/amazon|\bcd\b|minuteria|duplicat|\btape\b|panno|materia|acquist|cancelleria|de grandis|peroni|endrizzi/.test(t)) return "U14";
  if (/cilindro|trebaseleghe/.test(t) && settore === 106) return "U15";
  if (/noleggio|\bnolo\b|\bfilms?\b|docufilm|mplc|distribu|licenz/.test(t)) return "U01";
  if (/audio|\bluci\b|service|corazza/.test(t)) return "U06";
  if (/fotograf|pul+m+an|panini|presentator|ospitalit|\bcena\b|pranzo|rinfresco|fipex/.test(t)) return "U07";
  if (/\benel\b|energia|contator/.test(t)) return "U08";
  if (/\betra\b|acquedott|\bacqua\b/.test(t)) return "U09";
  if (/manut|verific|ascensor|allarm|emergenz|vergati|meca|ca\.?\s?mon|\bimq\b|zago|condizionam|riparaz|intervent|antincend|estintor/.test(t)) return "U10";
  if (/social|newsletter|benini|grafic|volantin|manifest|tipografi|pubblicit/.test(t)) return "U11";
  if (/\btim\b|telefon|guardian|\b956\b/.test(t)) return "U12";
  if (/assicuraz/.test(t)) return "U13";
  if (/compagni|teatr|organizza|cachet|artist|spettacol|compenso|cilindro|esibizion|maestr|\bm°|balletto|concerto|orchestr/.test(t)) return "U05";
  if (settore >= 100) return "U05"; // le altre spese di uno spettacolo sono quasi sempre per chi si esibisce
  return "U99";
}
const titoloPn = (s) => String(s || "").replace(/\s+/g, " ").trim();
// lo stesso evento scritto in modi diversi («THE SQUARE» nella fattura, «The Squere» nel C1, «SANTIAGO» e «Santiago Un
// Cammino per…»): si uniscono i nomi simili usati a non più di 90 giorni di distanza, così costi e incassi stanno insieme.
// Il nome che resta è quello usato più volte (a parità, quello del C1, poi il più lungo).
function unificaEventi(righe) {
  const norm = (t) => String(t).toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  const lev = (a, b) => {
    if (Math.abs(a.length - b.length) > 2) return 99;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  };
  const comune = (a, b) => { // la parte comune più lunga
    let best = 0;
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) { let k = 0; while (a[i + k] && a[i + k] === b[j + k]) k++; if (k > best) best = k; }
    return best;
  };
  const simili = (a, b) => {
    if (a === b) return true;
    const corto = a.length < b.length ? a : b, lungo = corto === a ? b : a;
    if (corto.length >= 4 && lungo.indexOf(corto) === 0) return true;
    if (corto.length >= 6 && lungo.indexOf(corto) !== -1) return true;
    if (corto.length >= 7 && lev(a, b) <= Math.min(2, Math.floor(corto.length / 6))) return true;
    const c = comune(a, b);
    return c >= 10 && c >= 0.6 * corto.length;
  };
  const gruppi = {};
  righe.forEach((r) => {
    if (!r.evento) return;
    const k = norm(r.evento);
    if (k.length < 3) return;
    const g = (gruppi[k] = gruppi[k] || { k: k, dal: r.data, al: r.data, nomi: {} });
    if (r.data < g.dal) g.dal = r.data;
    if (r.data > g.al) g.al = r.data;
    const n = (g.nomi[r.evento] = g.nomi[r.evento] || { volte: 0, c1: false });
    n.volte++;
    if (r.cod_cat === "E01") n.c1 = true;
  });
  const lista = Object.keys(gruppi).map((k) => gruppi[k]), capo = {};
  const trova = (k) => (capo[k] && capo[k] !== k ? (capo[k] = trova(capo[k])) : k);
  const giorni = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5;
  const distanza = (x, y) => (x.al < y.dal ? giorni(x.al, y.dal) : y.al < x.dal ? giorni(y.al, x.dal) : 0);
  for (let i = 0; i < lista.length; i++) for (let j = i + 1; j < lista.length; j++) {
    const x = lista[i], y = lista[j];
    if (distanza(x, y) <= 90 && simili(x.k, y.k)) capo[trova(x.k)] = trova(y.k);
  }
  const insieme = {};
  lista.forEach((g) => (insieme[trova(g.k)] = insieme[trova(g.k)] || []).push(g));
  const nome = {};
  Object.keys(insieme).forEach((c) => {
    const nomi = {};
    insieme[c].forEach((g) => Object.keys(g.nomi).forEach((n) => { const x = (nomi[n] = nomi[n] || { volte: 0, c1: false }); x.volte += g.nomi[n].volte; x.c1 = x.c1 || g.nomi[n].c1; }));
    const scelto = Object.keys(nomi).sort((a, b) => nomi[b].volte - nomi[a].volte || nomi[b].c1 - nomi[a].c1 || b.length - a.length)[0];
    insieme[c].forEach((g) => (nome[g.k] = scelto));
  });
  righe.forEach((r) => { if (r.evento && nome[norm(r.evento)]) r.evento = nome[norm(r.evento)]; });
}
function primaNotaRegistro(fogli, ordinati) {
  const norm = normPn;
  // settori: i nomi di sempre, poi il foglio «codifiche», poi quelli del file ordinato
  const settori = Object.assign({}, SETTORI_PN);
  (fogli[Object.keys(fogli).find((n) => norm(n) === "codifiche")] || []).forEach((r) => {
    if (!r) return;
    const cod = typeof r[3] === "number" ? r[3] : typeof r[2] === "number" ? r[2] : null, nome = titoloPn(r[1] || r[0]);
    if (cod != null && nome && !settori[cod]) settori[cod] = nome.charAt(0).toUpperCase() + nome.slice(1);
  });
  ordinati.forEach((o) => { if (o.cod_settore != null && o.settore && !/^Settore /.test(o.settore)) settori[o.cod_settore] = o.settore; });
  // le righe sistemate a mano: per data e descrizione, raggruppate per riga del registro (una riga può diventare più movimenti)
  const corr = {};
  ordinati.forEach((o) => {
    if (!o.riga) return;
    const k = o.data + "|" + norm(o.descrizione);
    const g = (corr[k] = corr[k] || []);
    let gr = g.find((x) => x.riga === o.riga);
    if (!gr) g.push((gr = { riga: o.riga, righe: [] }));
    gr.righe.push(o);
  });
  const out = [];
  let regole = 0;
  fogliRegistro(fogli).sort().forEach((nomeFoglio) => {
    const nn = +nomeFoglio.match(/(\d{2,4})\s*$/)[1], annoFoglio = nn < 100 ? 2000 + nn : nn;
    const pn = fogli[nomeFoglio] || [];
    const iHead = pn.findIndex((r) => r && r.some((v) => norm(v) === "data") && r.some((v) => norm(v).indexOf("entrate") === 0));
    if (iHead < 0) return;
    const h = pn[iHead].map(norm);
    const col = (...nomi) => h.findIndex((x) => nomi.some((n) => x === n || x.indexOf(n) === 0));
    const C = { anno: col("annorif"), cod: col("codice"), data: col("data"), descr: col("descrizione"), doc: col("nrfatt", "nfatt", "fattura"),
      entrate: col("entrate"), uscite: col("uscite"), note: col("dataevento", "note"), codEv: col("codiceevento") };
    const dataIso = (v) => {
      if (typeof v === "number") { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5); return d.toISOString().slice(0, 10); }
      const m = String(v || "").match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
      if (!m || +m[2] < 1 || +m[2] > 12) return null;
      const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : annoFoglio;
      return y + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
    };
    const importo = (v) => (typeof v === "number" ? v : v ? Number(String(v).replace(/[€\s.]/g, "").replace(",", ".")) || 0 : 0);
    const txt = (r, i) => (i < 0 || r[i] == null ? "" : String(r[i]).trim());
    const righe = [];
    pn.slice(iHead + 1).forEach((r, k) => {
      if (!r) return;
      const data = dataIso(r[C.data]), e = Math.round(importo(r[C.entrate]) * 100) / 100, u = Math.round(importo(r[C.uscite]) * 100) / 100;
      if (!data || (!e && !u)) return;
      const cod = typeof r[C.cod] === "number" ? r[C.cod] : r[C.cod] ? Number(String(r[C.cod]).replace(/\D/g, "")) || null : null;
      righe.push({ data: data, cod: cod, descr: txt(r, C.descr), doc: typeof r[C.doc] === "number" ? String(r[C.doc]) : txt(r, C.doc), e: e, u: u,
        note: typeof r[C.note] === "number" ? "" : txt(r, C.note), codEv: typeof r[C.codEv] === "number" ? r[C.codEv] : null,
        anno: typeof r[C.anno] === "number" ? r[C.anno] : null });
    });
    // titoli degli eventi: dal C1 con il codice evento (le commissioni dicono «ev 148»)
    const titoloC1 = (d) => titoloPn(String(d).replace(/^\s*c1\s*/i, "").replace(/^(?:[\s\/-]*(?:\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{1,2}[:.]\d{2}))+[\s\/-]*/, ""));
    const eventi = {};
    righe.forEach((x) => { if (x.codEv && /^\s*c1\b/i.test(x.descr)) eventi[x.codEv] = titoloC1(x.descr); });
    righe.forEach((x) => {
      const corrette = corr[x.data + "|" + norm(x.descr)] || [];
      // (una nota di credito scritta tra le entrate nel file ordinato è un'uscita in negativo)
      const i = corrette.findIndex((g) => { const ge = g.righe.reduce((s, o) => s + o.entrate, 0), gu = g.righe.reduce((s, o) => s + o.uscite, 0);
        return (Math.abs(ge - x.e) < 0.01 && Math.abs(gu - x.u) < 0.01) || (!x.u && Math.abs(ge) < 0.01 && Math.abs(gu + x.e) < 0.01); });
      if (i >= 0) { corrette.splice(i, 1)[0].righe.forEach((o) => { const c = Object.assign({}, o); delete c.riga; out.push(c); }); return; }
      regole++;
      const testo = x.descr + " " + x.note;
      let cc = categoriaPn(testo, x.e > 0 && !x.u, x.cod), e = x.e, u = x.u, nota = /nota\s*(di\s*)?credito|storno|rettific/i.test(testo);
      // un rimborso tra le entrate (SIAE, noleggio film, compagnie…) è una nota di credito: un'uscita in negativo
      if (cc === "E99") { const cu = categoriaPn(testo, false, x.cod); if (cu !== "U99") { cc = cu; u = -e; e = 0; nota = true; } }
      let evento = "";
      if (/^\s*c1\b/i.test(x.descr)) evento = titoloC1(x.descr);
      else { const ev = testo.match(/\bev\.?\s*(\d{2,4})\b/i); if (ev && eventi[+ev[1]]) evento = eventi[+ev[1]]; }
      if (!evento && cc === "U01") {
        const m = testo.match(/noleggio\s+(?:copia\s+|docufilm\s+|film\s+)*([^\d\n]{3,60})/i) || x.note.match(/\bfilm:?\s+([^\d\n]{3,60})/i) || x.note.match(/^\s*([^()\d\n]{3,60}?)\s*\(\d{4}\)/);
        if (m) evento = titoloPn(m[1].replace(/\b(tenitura|proiezione|ricalcolo|del|dal)\b.*$/i, "").replace(/^(?:(?:srl|s\.r\.l\.?|spa|distr\.?|distribuzione)\s+)+/i, "")
          .replace(/\s*-\s*(?:minimo garantito|programmazione).*$/i, "").replace(/\s+(?:prog\.?|errat\w* condizioni|incassi bordero)\s*$/i, "").replace(/\s*-\s*$/, ""));
      }
      out.push({
        n: 0, data: x.data, anno: x.anno || +x.data.slice(0, 4), cod_settore: x.cod, settore: settori[x.cod] || (x.cod != null ? "Settore " + x.cod : "Senza settore"),
        cod_cat: cc, categoria: CATEGORIE_PN[cc], descrizione: titoloPn(x.descr),
        // chi paga o chi riceve: per le donazioni scritte «Erogazione liberale» il nome è nella colonna accanto
        controparte: cc === "E01" ? "Biglietteria – pubblico" : cc === "E03" && /^(erogazione liberale|donazion[ei]|erogazione)$/i.test(titoloPn(x.descr)) && x.note ? titoloPn(x.note) : titoloPn(x.descr),
        n_documento: x.doc, evento: evento, entrate: e, uscite: u,
        tipo_movimento: nota ? "Nota di credito / rettifica" : "Movimento", documento: "", note: titoloPn(x.note),
      });
    });
  });
  // i movimenti scritti solo nel file ordinato (aggiunti da documenti, previsti…) che nel registro non ci sono
  ordinati.filter((o) => !o.riga).forEach((o) => {
    if (!out.some((x) => x.data === o.data && Math.abs(x.entrate - o.entrate) < 0.01 && Math.abs(x.uscite - o.uscite) < 0.01)) { const c = Object.assign({}, o); delete c.riga; out.push(c); }
  });
  unificaEventi(out);
  out.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  out.forEach((r, i) => (r.n = i + 1));
  primaNotaDaXlsx.regole = regole;
  return out;
}

// da eseguire a mano: legge subito la prima nota e mostra i totali nel log
function provaPrimaNota() {
  const cfg = leggiImpostazioni();
  Logger.log("Script versione " + VERSIONE_SCRIPT + " · modalità: " + cfg.modalita + (cfg.modalita.indexOf("primanota") === -1 ? "  ← manca «+primanota»: la lettura automatica non partirà" : ""));
  const f = filePrimaNota(cfg);
  Logger.log("File letto: " + (f.fonte ? f.fonte.getName() + " (modificato il " + f.fonte.getLastUpdated() + ")" : "nessuno") + (f.arricchimento ? " · correzioni da: " + f.arricchimento.getName() : ""));
  leggiPrimaNota(cfg, true);
}

/* ---------------- email ---------------- */

// legge le email con il servizio Gmail in sola lettura (non sposta, non etichetta, non cancella nulla)
function leggiEmail(cfg) {
  const account = Session.getActiveUser().getEmail() || "account";
  const lista = Gmail.Users.Threads.list("me", { q: RICERCA_EMAIL, maxResults: 30 });
  const items = [];
  (lista.threads || []).forEach((t) => {
    const msg = Gmail.Users.Threads.get("me", t.id, { format: "full" }).messages[0];
    const intestazione = (nome) => ((msg.payload.headers || []).find((h) => h.name.toLowerCase() === nome) || {}).value || "";
    const da = intestazione("from"), oggetto = intestazione("subject");
    if (/noreply|no-reply|newsletter|brevosend|mailchimp|notifiche|notification/i.test(da)) return;
    const ricevuta = new Date(Number(msg.internalDate));
    const testo = (corpoTesto(msg.payload) || msg.snippet || "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
    const quando = trovaDataOra(oggetto + "\n" + testo, ricevuta);
    const nome = (da.match(/^\s*"?([^"<]+?)"?\s*</) || [])[1] || "";
    const email = (da.match(/<([^>]+)>/) || [null, da])[1].trim();
    items.push({
      thread_id: t.id,
      link: "https://mail.google.com/mail/?authuser=" + encodeURIComponent(account) + "#all/" + t.id,
      mittente: nome || email,
      mittente_email: email,
      oggetto: oggetto,
      testo: testo.slice(0, 4000),
      data_proposta: quando.data,
      ora_proposta: quando.ora,
      ricevuta: ricevuta.toISOString(),
    });
  });
  const nuove = items.length ? rpc(cfg, "sync_email_push", { p_account: account, p_items: items }) : 0;
  Logger.log("Email: controllate " + items.length + ", nuove richieste " + nuove);
}

/* ---------------- email del SAS (ACEC Triveneta) ---------------- */
// copia nell'app le email arrivate da acectriveneta.it: l'app ne ricava programmazione confermata e risposte.
// La prima volta guarda un anno indietro, poi gli ultimi 30 giorni; gli id già consegnati restano in memoria.
const SAS_RICERCA = "from:(acectriveneta.it) -from:me";
function leggiSas(cfg) {
  const mem = PropertiesService.getUserProperties();
  const visti = JSON.parse(mem.getProperty("SAS_VISTI") || "[]");
  const prima = !mem.getProperty("SAS_INIZIATO");
  const lista = Gmail.Users.Messages.list("me", { q: SAS_RICERCA + (prima ? " newer_than:365d" : " newer_than:30d"), maxResults: prima ? 200 : 50 });
  const account = Session.getActiveUser().getEmail() || "account";
  const nuovi = (lista.messages || []).filter((m) => visti.indexOf(m.id) === -1);
  // Gmail a volte risponde «Internal error» su un messaggio: riprovo, poi lo salto e lo ritento ai giri successivi
  const falliti = JSON.parse(mem.getProperty("SAS_FALLITI") || "{}"), saltati = [];
  const leggi = (id) => {
    for (let i = 0; i < 3; i++) {
      try { return Gmail.Users.Messages.get("me", id, { format: "full" }); }
      catch (e) { if (i === 2) throw e; Utilities.sleep(1500 * (i + 1)); }
    }
  };
  const messaggi = nuovi.slice(0, 60).map((m) => {
    let msg;
    try { msg = leggi(m.id); }
    catch (e) {
      falliti[m.id] = (falliti[m.id] || 0) + 1;
      Logger.log("SAS: email " + m.id + " non leggibile (" + e.message + "), tentativo " + falliti[m.id] + " di 3");
      if (falliti[m.id] >= 3) saltati.push(m.id);
      return null;
    }
    delete falliti[m.id];
    const intestazione = (nome) => ((msg.payload.headers || []).find((h) => h.name.toLowerCase() === nome) || {}).value || "";
    return {
      id: m.id, thread_id: msg.threadId,
      data: new Date(Number(msg.internalDate)).toISOString(),
      mittente: intestazione("from"), oggetto: intestazione("subject"),
      testo: (corpoTesto(msg.payload) || msg.snippet || "").replace(/\r/g, "").slice(0, 20000),
      link: "https://mail.google.com/mail/?authuser=" + encodeURIComponent(account) + "#all/" + msg.threadId,
    };
  }).filter(Boolean);
  // anche senza email nuove: segna che la lettura è avvenuta
  for (let i = 0; i === 0 || i < messaggi.length; i += 20) rpc(cfg, "sync_sas_push", { p_messaggi: messaggi.slice(i, i + 20) });
  // memoria degli ultimi 500 id consegnati (solo dopo l'invio riuscito) e di quelli lasciati perdere dopo 3 tentativi
  saltati.forEach((id) => delete falliti[id]);
  mem.setProperty("SAS_FALLITI", JSON.stringify(falliti));
  mem.setProperty("SAS_VISTI", JSON.stringify(messaggi.map((m) => m.id).concat(saltati, visti).slice(0, 500)));
  const resto = nuovi.length - Math.min(nuovi.length, 60);
  // il primo giro (un anno indietro) finisce solo quando non resta più niente da leggere
  if (!resto) mem.setProperty("SAS_INIZIATO", "1");
  Logger.log("SAS: " + messaggi.length + " email nuove consegnate" + (resto ? " (altre " + resto + " al prossimo giro)" : "") + (Object.keys(falliti).length ? ", " + Object.keys(falliti).length + " da riprovare" : ""));
}
// da eseguire a mano per provare la lettura delle email del SAS
function provaSas() {
  const cfg = leggiImpostazioni();
  Logger.log("Modalità: " + cfg.modalita + (cfg.modalita.indexOf("sas") === -1 ? "  ← manca «+sas»: la lettura automatica non partirà" : ""));
  leggiSas(cfg);
}

// il servizio Gmail di Apps Script restituisce i contenuti a volte già come byte, a volte come testo base64
function byteDaGmail(d) {
  if (Array.isArray(d)) return d;
  if (d && typeof d === "object" && typeof d.length === "number") return Array.prototype.slice.call(d);
  let t = String(d || "").replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  while (t.length % 4) t += "=";
  return Utilities.base64Decode(t);
}

// testo semplice dell'email: la parte text/plain, altrimenti l'HTML ripulito
function corpoTesto(parte) {
  const decodifica = (d) => {
    try { return Utilities.newBlob(byteDaGmail(d)).getDataAsString("UTF-8"); }
    catch (e) { Logger.log("Testo email non decodificato (tipo " + typeof d + (d && d.length ? ", lunghezza " + d.length : "") + "): uso l'anteprima"); return ""; }
  };
  const trova = (p, tipo) => {
    if (p.mimeType === tipo && p.body && p.body.data) return decodifica(p.body.data);
    for (const sub of p.parts || []) { const r = trova(sub, tipo); if (r) return r; }
    return "";
  };
  const plain = trova(parte, "text/plain");
  if (plain) return plain;
  return trova(parte, "text/html").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&euro;/gi, "€").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&([aeiou])grave;/gi, (_, v) => ({ a: "à", e: "è", i: "ì", o: "ò", u: "ù" })[v.toLowerCase()]).replace(/&eacute;/gi, "é").replace(/&amp;/g, "&").replace(/[ \t]{2,}/g, " ");
}

const MESI = { gennaio: 1, febbraio: 2, marzo: 3, aprile: 4, maggio: 5, giugno: 6, luglio: 7, agosto: 8, settembre: 9, ottobre: 10, novembre: 11, dicembre: 12 };

// riconosce "4 dicembre 2026", "giovedì 4 dicembre", "04/12/2026", "4/12" e "ore 20.45", "alle 20:30", "dalle 18"
function trovaDataOra(testo, ricevuta) {
  const s = testo.toLowerCase();
  let g = null, m = null, y = null;
  let r = s.match(/\b(\d{1,2})\s*(?:°|º)?\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)(?:\s+(\d{4}))?/);
  if (r) { g = +r[1]; m = MESI[r[2]]; y = r[3] ? +r[3] : null; }
  else {
    r = s.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/);
    if (r && +r[2] >= 1 && +r[2] <= 12 && +r[1] >= 1 && +r[1] <= 31) { g = +r[1]; m = +r[2]; y = r[3] ? (+r[3] < 100 ? 2000 + +r[3] : +r[3]) : null; }
  }
  let data = "";
  if (g && m) {
    if (!y) {
      y = ricevuta.getFullYear();
      const prova = new Date(y, m - 1, g);
      if (prova < new Date(ricevuta.getFullYear(), ricevuta.getMonth(), ricevuta.getDate())) y++;
    }
    data = y + "-" + ("0" + m).slice(-2) + "-" + ("0" + g).slice(-2);
  }
  let ora = "";
  const o = s.match(/\b(?:ore|alle|dalle|h\.?)\s*(\d{1,2})(?:[.:,](\d{2}))?\b/);
  if (o && +o[1] < 24) ora = ("0" + o[1]).slice(-2) + ":" + (o[2] || "00");
  return { data: data, ora: ora };
}

/* ---------------- rubrica: le persone con cui la sala ha scambiato email ---------------- */
// Si guardano solo le conversazioni in cui la sala ha scritto o risposto (posta inviata): così pubblicità, newsletter
// e notifiche restano fuori. Per ogni persona: nome, indirizzo, prima e ultima email, oggetto e telefono della firma.
const RUBRICA_BLOCCO = 40; // conversazioni per giro (ogni 15 minuti) durante la prima lettura
const NON_PERSONE = /no-?reply|do-?not-?reply|newsletter|mailer-daemon|postmaster|notific|bounce|calendar|invitations|@(?:[\w-]+\.)*(?:google|googlemail|facebookmail|linkedin|paypal|amazon|apple|microsoft|github|mailchimp|sendgrid|brevo|sendinblue)\./i;
function leggiRubricaSeServe(cfg) {
  const mem = PropertiesService.getUserProperties();
  const fine = mem.getProperty("RUBRICA_FINE"), ultima = Number(mem.getProperty("RUBRICA_ULTIMA") || 0);
  if (fine && Date.now() - ultima < 6 * 3600e3) return;
  leggiRubrica(cfg, mem, !fine);
}
function leggiRubrica(cfg, mem, primaVolta) {
  const account = Session.getActiveUser().getEmail() || "account";
  let mie = [account.toLowerCase()];
  try { mie = mie.concat((Gmail.Users.Settings.SendAs.list("me").sendAs || []).map((a) => String(a.sendAsEmail).toLowerCase())); } catch (e) {}
  const pagina = primaVolta ? mem.getProperty("RUBRICA_PAGINA") || "" : "";
  const lista = Gmail.Users.Threads.list("me", Object.assign({ q: primaVolta ? "in:sent" : "in:sent newer_than:3d", maxResults: RUBRICA_BLOCCO }, pagina ? { pageToken: pagina } : {}));
  const persone = {};
  const indirizzi = (t) => {
    const out = [], re = /(?:"([^"]*)"\s*|([^"<>,;@]*?)\s*)<?([\w.+'-]+@[\w-]+(?:\.[\w-]+)+)>?/g;
    let m; while ((m = re.exec(String(t || "")))) out.push({ nome: (m[1] || m[2] || "").trim().replace(/^'+|'+$/g, ""), email: m[3].toLowerCase() });
    return out;
  };
  const aggiungi = (a, quando, oggetto, link, f) => {
    if (!a.email || mie.indexOf(a.email) !== -1 || NON_PERSONE.test(a.email)) return;
    const nome = a.nome && a.nome.indexOf("@") === -1 ? a.nome : "";
    const p = persone[a.email] || (persone[a.email] = { email: a.email, nome: "", telefono: "", ente: "", ruolo: "", sito: "", oggetto: "", link: "", primo: quando, ultimo: quando, conv: {} });
    if (nome && (!p.nome || quando >= p.ultimo)) p.nome = nome;
    ["telefono", "ente", "ruolo", "sito"].forEach((k) => { if (f && f[k] && (!p[k] || quando >= p.ultimo)) p[k] = f[k]; });
    if (quando <= p.primo) p.primo = quando;
    if (quando >= p.ultimo) { p.ultimo = quando; p.oggetto = oggetto; p.link = link; }
    if (!p.conv[link] || quando > p.conv[link].data) p.conv[link] = { data: quando, oggetto: oggetto, link: link };
  };
  (lista.threads || []).forEach((t) => {
    let th;
    try { th = Gmail.Users.Threads.get("me", t.id, { format: "full" }); } catch (e) { Logger.log("Rubrica: conversazione " + t.id + " non letta: " + e.message); return; }
    const link = "https://mail.google.com/mail/?authuser=" + encodeURIComponent(account) + "#all/" + t.id;
    (th.messages || []).forEach((msg) => {
      const h = (nome) => ((msg.payload.headers || []).find((x) => x.name.toLowerCase() === nome) || {}).value || "";
      const quando = new Date(Number(msg.internalDate)).toISOString(), oggetto = h("subject").slice(0, 200);
      const da = indirizzi(h("from"))[0];
      if (da && mie.indexOf(da.email) !== -1) indirizzi(h("to") + "," + h("cc")).forEach((a) => aggiungi(a, quando, oggetto, link, null));
      else if (da) aggiungi(da, quando, oggetto, link, firma(corpoTesto(msg.payload) || msg.snippet || "", da));
    });
  });
  const items = Object.keys(persone).map((k) => {
    const p = persone[k], conv = Object.keys(p.conv).map((l) => p.conv[l]).sort((a, b) => (a.data < b.data ? 1 : -1)).slice(0, 12);
    delete p.conv; p.conversazioni = conv; return p;
  });
  // si manda anche un elenco vuoto: segna che la lettura è avvenuta, altrimenti dopo tre giorni senza email inviate l'app direbbe che lo script è fermo
  for (let i = 0; i === 0 || i < items.length; i += 100) rpc(cfg, "sync_rubrica_push", { p_items: items.slice(i, i + 100) });
  if (primaVolta) {
    if (lista.nextPageToken) mem.setProperty("RUBRICA_PAGINA", lista.nextPageToken);
    else { mem.deleteProperty("RUBRICA_PAGINA"); mem.setProperty("RUBRICA_FINE", "1"); }
  }
  mem.setProperty("RUBRICA_ULTIMA", String(Date.now()));
  Logger.log("Rubrica: " + (lista.threads || []).length + " conversazioni lette, " + items.length + " contatti mandati all'app" + (primaVolta ? (lista.nextPageToken ? " (prima lettura: continua al prossimo giro)" : " (prima lettura finita)") : ""));
}
// la parte nuova dell'email, senza il testo citato delle risposte
function parteNuova(testo) {
  return String(testo).split(/\n\s*(?:Il .{3,120}ha scritto:|On .{3,120}wrote:|-{2,}\s*(?:Messaggio originale|Original Message)|Da:\s|From:\s|Inviato da\s)/i)[0]
    .split("\n").filter((r) => !/^\s*>/.test(r)).join("\n");
}
// il primo cellulare (o un fisso con «tel») nella parte nuova dell'email
function telefonoFirma(testo) {
  const nuovo = parteNuova(testo);
  const cell = nuovo.match(/(?:\+39[\s.]?)?\b3\d{2}[\s.\/-]?\d{3}[\s.-]?\d{3,4}\b/);
  if (cell) return cell[0].trim();
  const fisso = nuovo.match(/\b(?:tel|telefono|tel\.)\s*[:.]?\s*((?:\+39[\s.]?)?0\d{1,3}[\s.\/-]?\d{5,8})\b/i);
  return fisso ? fisso[1].trim() : "";
}
// dalla firma (le ultime righe della parte nuova): telefono, ente o associazione, ruolo, sito
const ENTE_RE = /\b(associazion[ei]|a\.?p\.?s\.?|o\.?d\.?v\.?|a\.?s\.?d\.?|coro|corale|banda|pro ?loco|comune di|unione dei comuni|regione|provincia|istituto|scuola|liceo|universit|parrocchia|diocesi|oratorio|gruppo|compagnia|teatro|cooperativa|fondazione|circolo|club|polisportiva|comitato|consulta|biblioteca|s\.?r\.?l\.?s?|s\.?n\.?c\.?|s\.?a\.?s\.?|s\.?p\.?a\.?|studio|agenzia|ufficio|accademia|onlus|aps|ets)\b/i;
const RUOLO_RE = /\b(president[ea]|vicepresident[ea]|segretari[oa]|tesorier[ea]|direttor[ea]|direttivo|responsabile|referente|coordinat(?:ore|rice)|dirigente|maestr[oa]|parroco|sindac[oa]|assessore|consiglier[ea]|insegnante|docente|organizzat(?:ore|rice)|titolare|amministrat(?:ore|rice)|ufficio stampa)\b/i;
function firma(testo, da) {
  const nuovo = parteNuova(testo);
  const righe = nuovo.replace(/\s[|•·]\s/g, "\n").split("\n").map((r) => r.replace(/[*_|]+/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  // la firma: dalle formule di saluto in giù, altrimenti le ultime 8 righe
  let i = -1;
  righe.forEach((r, k) => { if (/^(?:cordiali saluti|distinti saluti|saluti|un saluto|grazie|grazie mille|buona giornata|buona serata|a presto|ciao)\b/i.test(r)) i = k; });
  const fine = righe.slice(i >= 0 ? i + 1 : Math.max(0, righe.length - 8)).filter((r) => r.length <= 90);
  const ente = fine.filter((r) => ENTE_RE.test(r) && !/@/.test(r) && !/https?:|www\./i.test(r) && !RUOLO_RE.test(r)).slice(0, 2).map((r) => r.replace(/^[-–—\s]+/, "")).join(" · ");
  const ruolo = (fine.find((r) => RUOLO_RE.test(r) && r !== ente && r.length <= 60) || "");
  const sito = ((nuovo.match(/\b(?:https?:\/\/|www\.)[^\s<>()"']+/gi) || []).find((u) => !/google\.|goo\.gl|facebook\.com\/sharer|mailtrack|unsubscribe|aka\.ms|outlook|apple\.com/i.test(u)) || "").replace(/[.,;]+$/, "");
  return { telefono: telefonoFirma(testo), ente: ente.slice(0, 120), ruolo: ruolo.slice(0, 120), sito: sito.slice(0, 200) };
}
// da eseguire a mano una volta dopo un aggiornamento: rilegge da capo tutta la posta inviata (a blocchi, come la prima volta)
function rileggiRubrica() {
  const mem = PropertiesService.getUserProperties();
  ["RUBRICA_FINE", "RUBRICA_PAGINA", "RUBRICA_ULTIMA"].forEach((k) => mem.deleteProperty(k));
  provaRubrica();
}
// da eseguire a mano: legge subito un blocco di posta (la prima volta riparte dall'inizio) e scrive nel log cosa trova
function provaRubrica() {
  const cfg = leggiImpostazioni(), mem = PropertiesService.getUserProperties();
  Logger.log("Script versione " + VERSIONE_SCRIPT + " · modalità: " + cfg.modalita + (cfg.modalita.indexOf("rubrica") === -1 ? "  ← manca «+rubrica»: la lettura automatica non partirà" : ""));
  leggiRubrica(cfg, mem, !mem.getProperty("RUBRICA_FINE"));
  Logger.log(JSON.stringify(firma("Buongiorno, vi confermo la data.\n\nCordiali saluti\nMario Rossi\nPresidente\nCoro San Biagio APS\ncell. 347 123 4567\nwww.corosanbiagio.it\n\nIl giorno lun 3 nov, Sala ha scritto:\n> 333 0000000")));
}

/* ---------------- fatture dei film (PDF della fattura elettronica su Drive) ---------------- */
// legge solo i PDF nuovi o cambiati (20 per giro); a ogni giro manda anche l'elenco dei PDF presenti,
// così una fattura spostata o cancellata dalla cartella sparisce anche dall'app
function cartelleFatture() {
  const p = PropertiesService.getScriptProperties().getProperty("FATTURE_CARTELLA");
  if (p) return p.split(",").map((id) => DriveApp.getFolderById(id.trim()));
  const out = [], it = DriveApp.searchFolders('title contains "FATTURE FILM" and trashed = false');
  while (it.hasNext()) out.push(it.next());
  return out;
}
function leggiFatture(cfg, tutte) {
  const mem = PropertiesService.getScriptProperties();
  const viste = tutte ? {} : JSON.parse(mem.getProperty("FATTURE_VISTE") || "{}"), nuoveViste = {};
  const presenti = [], daLeggere = [];
  cartelleFatture().forEach((cartella) => {
    const it = cartella.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      if (!/\.pdf$/i.test(f.getName()) && f.getMimeType() !== "application/pdf") continue;
      const t = f.getLastUpdated().getTime();
      presenti.push(f.getId());
      if (viste[f.getId()] === t) nuoveViste[f.getId()] = t; else daLeggere.push(f);
    }
  });
  const fatture = daLeggere.slice(0, 20).map((f) => {
    nuoveViste[f.getId()] = f.getLastUpdated().getTime();
    let dati = {};
    try { dati = analizzaFattura(testoDaPdfLocale(f.getBlob().getBytes())); } catch (e) { Logger.log("Fattura «" + f.getName() + "» non letta: " + e.message); }
    return Object.assign({ file_id: f.getId(), file_nome: f.getName(), link: f.getUrl() }, dati);
  });
  const firma = presenti.slice().sort().join(",");
  // senza novità si segna comunque la lettura, ogni 6 ore: altrimenti in Stato sembra ferma
  const recente = Date.now() - Number(mem.getProperty("FATTURE_SEGNATA") || 0) < 6 * 3600e3;
  if (!fatture.length && mem.getProperty("FATTURE_PRESENTI") === firma && recente) return;
  const esito = rpc(cfg, "sync_fatture_push", { p_fatture: fatture, p_presenti: presenti });
  mem.setProperty("FATTURE_VISTE", JSON.stringify(nuoveViste));
  mem.setProperty("FATTURE_PRESENTI", firma);
  mem.setProperty("FATTURE_SEGNATA", String(Date.now()));
  Logger.log("Fatture dei film: " + presenti.length + " PDF nelle cartelle, lette " + fatture.length + (daLeggere.length > 20 ? " (altre " + (daLeggere.length - 20) + " al prossimo giro)" : "") + " → " + JSON.stringify(esito));
  fatture.filter((x) => !x.totale).forEach((x) => Logger.log("  ATTENZIONE: in «" + x.file_nome + "» non trovo il totale: non sembra una fattura elettronica"));
}
// da eseguire a mano: rilegge tutte le fatture e scrive nel log cosa trova
function provaFatture() {
  const cfg = leggiImpostazioni();
  Logger.log("Script versione " + VERSIONE_SCRIPT + " · modalità: " + cfg.modalita + (cfg.modalita.indexOf("fatture") === -1 ? "  ← manca «+fatture»: la lettura automatica non partirà" : ""));
  leggiFatture(cfg, true);
}
// i dati di una fattura elettronica (layout dell'Agenzia delle Entrate / DocEasy) dal testo del PDF
function analizzaFattura(testo) {
  const t = String(testo || "").replace(/\r/g, ""), righe = t.split("\n").map((r) => r.trim());
  const num = (s) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;
  const iso = (d) => { const m = String(d || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2) : ""; };
  const fornitore = ((righe[0] || "").match(/^(.*?)(?=(?:via|viale|v\.le|piazza|p\.zza|corso|largo|strada|vicolo|contrada|localit[aà]|loc\.)\s)/i) || [])[1] || (righe[0] || "").split(/P\.IVA/i)[0];
  const doc = t.match(/\b(TD0\d)\s*-\s*(\S+)\s+(\d{1,2}\/\d{1,2}\/\d{4})/);
  const totale = num((t.match(/Totale documento:\s*([\d.,]+)/i) || [])[1]);
  // riepilogo IVA: una riga per aliquota con aliquota, imponibile e imposta
  let imponibile = 0, imposta = 0;
  const iR = righe.findIndex((r) => /^% IVA Natura/i.test(r)), fR = righe.findIndex((r, i) => i > iR && /^Totale documento/i.test(r));
  if (iR >= 0) righe.slice(iR + 1, fR > 0 ? fR : iR + 4).forEach((r) => { const n = r.match(/\d{1,3}(?:\.\d{3})*,\d{2}/g) || []; if (n.length >= 3) { imponibile += num(n[n.length - 2]); imposta += num(n[n.length - 1]); } });
  const iP = righe.findIndex((r) => /Data scadenza/i.test(r));
  const scadenza = iP >= 0 ? iso(((righe.slice(iP + 1, iP + 4).find((r) => /\d{1,2}\/\d{1,2}\/\d{4}\s+[\d.,]+$/.test(r)) || "").match(/(\d{1,2}\/\d{1,2}\/\d{4})\s+[\d.,]+$/) || [])[1]) : "";
  // causale e descrizione delle righe: film, date, condizioni
  const iD = righe.findIndex((r) => /^# Descrizione/i.test(r)), fD = righe.findIndex((r, i) => i > iD && /^Documenti di trasporto|^Dati di riepilogo/i.test(r));
  const corpo = righe.slice(iD + 1, fD > 0 ? fD : iD + 12).join("\n"), causale = righe.slice(1, iD).join(" ");
  const tutto = causale + "\n" + corpo;
  const pulisci = (s) => String(s || "").replace(/\s+/g, " ").replace(/^[-–\s]+|[-–\s]+$/g, "").trim();
  let film = (tutto.match(/Titolo Film\s*:\s*(.+?)\s*-\s*(?:Tenitura|Minimo|MG\b|Programmazione|Data|\d)/i) || [])[1]
    || (tutto.match(/CONDIZIONI:[\d.,]+%--(.+?)--/i) || [])[1]
    || (corpo.match(/^\d+\s+(.+?)\s*\(\d{4}\)\s*-\s*\d{1,2}\/\d{1,2}\/\d{4}/m) || [])[1]
    || (corpo.match(/(?:programmazione|noleggio)\s+(?:per\s+programmazione\s+)?film\s+([^\n]+?)(?:\s+[\d.,]{6,}|$)/im) || [])[1] || "";
  // più film nella stessa fattura (es. licenze MPLC): una voce per riga
  const voci = [];
  corpo.replace(/^\d+\s+(.+?)\s*\(\d{4}\)\s*-\s*(\d{1,2}\/\d{1,2}\/\d{4})/gm, (_, f, d) => voci.push({ film: pulisci(f), data: iso(d) }));
  const dataProiezione = iso((tutto.match(/(?:Tenitura|Programmazione)\s*:\s*(?:dal\s+)?(\d{1,2}\/\d{1,2}\/\d{4})/i) || [])[1])
    || iso((tutto.match(/--(\d{1,2}\/\d{1,2}\/\d{4})--/) || [])[1]) || (voci[0] && voci[0].data) || "";
  const perc = (tutto.match(/(?:al|CONDIZIONI:|\/)\s*(\d{1,2}(?:[.,]\d+)?)\s*%/i) || [])[1];
  const minimo = (tutto.match(/(?:Minimo Garantito\s*:?\s*|MG\s*)([\d.,]+)/i) || [])[1];
  const tipo = /cinebot|biglietti online|vendita biglietti|licenza annuale/i.test(fornitore + " " + corpo) ? "Servizi Cinebot" : /mplc/i.test(fornitore) ? "Licenza MPLC" : "Noleggio film";
  const nota = doc && doc[1] === "TD04";
  return {
    fornitore: pulisci(fornitore).replace(/([a-z])([A-Z]{3,})$/, "$1 $2"), tipo_documento: doc ? doc[1] : "", numero: doc ? doc[2] : "", data: doc ? iso(doc[3]) : "",
    tipo, film: pulisci(film), voci: voci.length > 1 ? voci : [], data_proiezione: dataProiezione,
    percentuale: perc ? Number(perc.replace(",", ".")) : null, minimo: minimo ? num(minimo) : null,
    imponibile: Math.round((nota ? -imponibile : imponibile) * 100) / 100, iva: Math.round((nota ? -imposta : imposta) * 100) / 100,
    totale: Math.round((nota ? -totale : totale) * 100) / 100, scadenza,
  };
}

/* ---------------- prova manuale ---------------- */

function provaRiconoscimento() {
  Logger.log(JSON.stringify(trovaDataOra("data evento: 4 dicembre 2026 ore 20.45; luogo: Sala San Tommaso Moro", new Date())));
  Logger.log(JSON.stringify(analizzaTitolo("Conferenza astronomica del Prof. Barbieri a cura dell'Associazione Palladio (galleria 124 ps). Ref. Carnio Valerio 333-3899850")));
  Logger.log(JSON.stringify(analizzaTitolo("Evento AIDO - In Sala Luigi Bacialli. Ref. Guerra Dario 340-9500022.  EVENTO DA PERFEZIONARE!!!")));
}
