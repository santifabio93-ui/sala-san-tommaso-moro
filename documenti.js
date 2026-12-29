// Documenti della sala da stampare: tariffario, conferma di prenotazione e ricevuta di erogazione liberale.
// Anteprima e stampa: qui non si scrive niente nel database. IBAN, firma e condizioni stanno in settings.tariffe.documenti.
const LOGO = new URL('logo-sala.png', import.meta.url).href;
export const DATI_BASE = { intestazione: 'Parrocchia di S. Biagio Vescovo e Martire', indirizzo: 'Via Roma 75, 35017 Piombino Dese (PD)', cf: '92034000288', piva: '03390640286', firma: '', iban: '', oraria: '', acconto: '', giorni_acconto: '', giorni_saldo: '', giorni_disdetta: '' };
export const CAMPI_NUMERO = ['oraria', 'acconto', 'giorni_acconto', 'giorni_saldo', 'giorni_disdetta'];
const escH = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euro = (n) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n);
const cent = (n) => Math.round(Number(n) * 100) / 100;
const giorno = (s) => (/^\d{4}-\d\d-\d\d$/.test(s || '') ? new Date(s + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const giorni = (n) => `${n} ${Number(n) === 1 ? 'giorno' : 'giorni'}`;
export const datiDocumenti = (salvati) => ({ ...DATI_BASE, ...(salvati || {}) });

// controllo delle cifre dell'IBAN (resto 97): un errore di battitura manderebbe i soldi altrove
export function ibanValido(v) {
  const s = String(v || '').replace(/\s/g, '').toUpperCase();
  if (!/^IT\d{2}[A-Z]\d{10}[A-Z0-9]{12}$/.test(s)) return false;
  let r = 0;
  for (const c of s.slice(4) + s.slice(0, 4)) for (const d of String(parseInt(c, 36))) r = (r * 10 + Number(d)) % 97;
  return r === 1;
}
const ibanLeggibile = (v) => String(v || '').replace(/\s/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');

const UNITA = ['', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'];
const DECINE = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];
function sottoMille(n) {
  if (n >= 100) { const c = Math.floor(n / 100); return (c > 1 ? UNITA[c] : '') + 'cento' + sottoMille(n % 100); }
  if (n < 20) return UNITA[n];
  const u = n % 10, d = DECINE[Math.floor(n / 10)];
  return (u === 1 || u === 8 ? d.slice(0, -1) : d) + UNITA[u];
}
// importo in lettere, come sugli assegni: 1250.5 -> «milleduecentocinquanta/50»
export function inLettere(v) {
  const tot = Math.round(Number(v) * 100), n = Math.floor(tot / 100);
  if (!(tot >= 0) || n > 999999) return '';
  const m = Math.floor(n / 1000), r = n % 1000;
  let s = n === 0 ? 'zero' : (m === 1 ? 'mille' : m ? sottoMille(m) + 'mila' : '') + sottoMille(r);
  if (n > 20 && s.endsWith('tre')) s = s.slice(0, -1) + 'é';
  return s + '/' + String(tot % 100).padStart(2, '0');
}

const testata = (titolo, sotto = '') => `<header><img class="doc-logo" src="${LOGO}" alt="Sala San Tommaso Moro"><h1>${titolo}</h1>${sotto ? `<p>${sotto}</p>` : ''}</header>`;
const piede = (d) => `<footer>${escH([d.intestazione, d.indirizzo, d.cf && 'C.F. ' + d.cf, d.piva && 'P.IVA ' + d.piva].filter(Boolean).join(' · '))}<br>Sala San Tommaso Moro · Via Roma 108, Piombino Dese (PD) · salatommasomoro@gmail.com</footer>`;
const firma = (d) => `<div class="doc-firma"><p>Per la ${escH(d.intestazione)}<br>Il legale rappresentante${d.firma ? `, ${escH(d.firma)}` : ''}</p><p class="doc-riga"></p></div>`;
const voci = (righe) => righe.map(([a, b]) => `<tr><td>${escH(a)}</td><td>${escH(b)}</td></tr>`).join('');
const elenco = (xs) => `<ul>${xs.map((x) => `<li>${escH(x)}</li>`).join('')}</ul>`;

export function tariffarioHTML(T, salvati, emesso) {
  const d = datiDocumenti(salvati), iva = Number(T.iva) || 0, p = (k) => euro(Number(T[k]) || 0);
  const nota = !iva ? '' : T.iva_supplementi ? `Importi al netto dell’IVA ${iva}%.` : `Alle tariffe degli spazi si aggiunge l’IVA ${iva}%.`;
  return `${testata('Tariffario per l’utilizzo della sala', `In vigore dal ${escH(giorno(emesso))}`)}
    <table><thead><tr><th scope="col">Spazio</th><th scope="col">Tariffa a giornata</th></tr></thead><tbody>${voci([['Platea con il palco', p('platea')], ['Galleria (conferenze e incontri)', p('galleria')], ['Platea e galleria', p('tutta')], ...(Number(d.oraria) > 0 ? [['Utilizzo limitato ad alcune ore', euro(Number(d.oraria)) + ' l’ora']] : [])])}</tbody></table>
    <table><thead><tr><th scope="col">Servizi aggiuntivi</th><th scope="col">Costo</th></tr></thead><tbody>${voci([['Biglietteria della sala (più le commissioni sui pagamenti online)', p('biglietteria')], ['Tappeto danza', p('tappeto')], ['Attività commerciale durante l’evento', p('commerciale')]])}</tbody></table>
    ${nota ? `<p>${escH(nota)}</p>` : ''}
    <section><h2>La tariffa comprende</h2>${elenco(['l’uso degli spazi richiesti, con allestimento, prove e smontaggio nella stessa giornata;', 'la presenza del personale di sala;', 'l’attrezzatura audio, video e luci in dotazione;', 'le pulizie finali.'])}</section>
    <section><h2>Restano a carico di chi organizza</h2>${elenco(['il tecnico audio e luci: la sala non ha un tecnico interno;', 'il permesso SIAE e i diritti d’autore;', 'per le proiezioni, il noleggio del film.'])}</section>
    <section><h2>Agevolazioni</h2><p>Per gli eventi che raccolgono fondi a favore di gruppi o associazioni della Parrocchia la tariffa si concorda. Per gli eventi con il patrocinio del Comune la richiesta va presentata al Comune.</p></section>${piede(d)}`;
}

// x: { emesso, destinatario, indirizzo, titolo, data, inizio, fine, righe, totale, ivaScorporata, versato, acconto, entro, giorni_saldo, giorni_disdetta, trattenuto, note }
export function confermaHTML(x, salvati) {
  const d = datiDocumenti(salvati), versato = Number(x.versato) || 0, acconto = Number(x.acconto) || 0, saldo = cent(x.totale - versato);
  const passi = ['questa lettera firmata per accettazione, all’indirizzo salatommasomoro@gmail.com;'];
  if (acconto > 0) passi.push(`un acconto di ${euro(acconto)}${x.entro ? ` entro il ${giorno(x.entro)}` : ''}, che sarà scalato dal saldo.`);
  const condizioni = [];
  if (saldo > 0) condizioni.push(['Pagamento', `${x.giorni_saldo !== '' && x.giorni_saldo != null ? `saldo entro ${giorni(x.giorni_saldo)} dalla data dell’evento. ` : ''}${d.iban ? `Bonifico sul conto IBAN ${ibanLeggibile(d.iban)}, intestato a ${d.intestazione}. Causale: «Utilizzo Sala San Tommaso Moro in data ${giorno(x.data)}».` : 'Le modalità di versamento saranno comunicate dalla sala.'}`]);
  if (x.giorni_disdetta !== '' && x.giorni_disdetta != null) condizioni.push(['Disdetta', `va comunicata per iscritto almeno ${giorni(x.giorni_disdetta)} prima dell’evento.${x.trattenuto && acconto > 0 ? ' Oltre questo termine l’acconto non viene restituito.' : ''}`]);
  condizioni.push(['SIAE e tecnico', 'il permesso SIAE e l’eventuale tecnico audio e luci restano a vostro carico.']);
  if (x.note) condizioni.push(['Note', x.note]);
  return `${testata('Conferma di prenotazione', `Piombino Dese, ${escH(giorno(x.emesso))}`)}
    <p>Spett.le <b>${escH(x.destinatario)}</b>${x.indirizzo ? `<br>${escH(x.indirizzo)}` : ''}</p>
    <p>Gentili,<br>siamo lieti di confermare la vostra prenotazione della Sala San Tommaso Moro per l’evento <b>${escH(x.titolo)}</b>, il giorno <b>${escH(giorno(x.data))}</b>, dalle ore ${escH(x.inizio)} alle ore ${escH(x.fine)}.</p>
    <table><thead><tr><th scope="col">Voce</th><th scope="col">Importo</th></tr></thead><tbody>${voci(x.righe.map(([a, b]) => [a, euro(b)]))}</tbody><tfoot><tr><th scope="row">Totale</th><td>${euro(x.totale)}</td></tr>${versato > 0 ? `<tr class="doc-sub"><th scope="row">Già versato</th><td>${euro(versato)}</td></tr><tr class="doc-sub"><th scope="row">Resta da versare</th><td>${euro(Math.max(0, saldo))}</td></tr>` : ''}</tfoot></table>
    ${x.ivaScorporata ? '' : '<p class="quote-small">Importo complessivo concordato, IVA compresa se dovuta.</p>'}
    <p><b>La prenotazione diventa definitiva</b> quando riceviamo:</p><ol>${passi.map((p) => `<li>${escH(p)}</li>`).join('')}</ol>
    ${condizioni.map(([a, b]) => `<p class="quote-lines"><b>${a}:</b> ${escH(b)}</p>`).join('')}
    <p>Vi ringraziamo per aver scelto la nostra sala. Cordiali saluti.</p>${firma(d)}
    <section class="doc-accetta"><h2>Per accettazione</h2><p>Con la firma il richiedente accetta le condizioni di questa lettera e si impegna a versare l’importo indicato.</p>
    <table class="doc-campi"><tbody>${['Nome e cognome di chi firma', 'Indirizzo', 'C.F. / P.IVA', 'Codice univoco (SDI) o PEC', 'Data', 'Firma'].map((c) => `<tr><td>${c}</td><td></td></tr>`).join('')}</tbody></table></section>${piede(d)}`;
}

// x: { numero, emesso, nome, cf, indirizzo, data, importo, modo }
export function ricevutaHTML(x, salvati) {
  const d = datiDocumenti(salvati);
  return `${testata('Ricevuta di erogazione liberale', x.numero ? `N. ${escH(x.numero)}` : '')}
    <p>La ${escH(d.intestazione)}, con sede in ${escH(d.indirizzo)}, C.F. ${escH(d.cf)}, dichiara di aver ricevuto:</p>
    <table class="doc-campi"><tbody>${[['Da', x.nome], ['Codice fiscale / P.IVA', x.cf], ['Indirizzo', x.indirizzo], ['In data', giorno(x.data)], ['La somma di', `${euro(x.importo)} (euro ${inLettere(x.importo)})`], ['Versata con', x.modo]].filter(([, v]) => v).map(([a, b]) => `<tr><td>${a}</td><td>${escH(b)}</td></tr>`).join('')}</tbody></table>
    <p>a titolo di <b>erogazione liberale</b> a sostegno delle attività della Sala San Tommaso Moro. La somma è stata versata liberamente e senza controprestazione.</p>
    <p>Piombino Dese, ${escH(giorno(x.emesso))}</p>${firma(d)}${piede(d)}`;
}

export const STILE = `@page{size:A4;margin:16mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#17212a;margin:0;font-size:11pt;line-height:1.45}.quote-document{max-width:760px;margin:auto}h1{font-size:19pt;color:#007a33;margin:8px 0}h2{font-size:12pt;color:#007a33;margin:16px 0 4px;break-after:avoid}p{margin:8px 0;overflow-wrap:anywhere}ul,ol{margin:4px 0;padding-left:22px}.doc-logo{display:block;width:120px;height:auto}header{border-bottom:2px solid #007a33;padding-bottom:6px;margin-bottom:12px}table{width:100%;border-collapse:collapse;margin:12px 0}th,td{padding:7px 6px;border-bottom:1px solid #ccc;text-align:left;overflow-wrap:anywhere}th:last-child,td:last-child{text-align:right}tfoot{font-weight:bold}.doc-sub{font-weight:normal}.doc-campi td{border:1px solid #999;height:30px}.doc-campi td:first-child{width:36%}.doc-campi td:last-child{text-align:left}.quote-lines{white-space:pre-wrap}.quote-small,footer{font-size:9pt;color:#555}footer{margin-top:22px;border-top:1px solid #ccc;padding-top:8px}.doc-firma{width:58%;margin:20px 0 0 auto;text-align:center;break-inside:avoid}.doc-riga{border-bottom:1px solid #333;height:34px}.doc-accetta{break-before:page}tr{break-inside:avoid}`;

export function creaDocumenti({ getState, calcolaTariffa, esc, iso }) {
  const dialog = document.getElementById('dlg-documento');
  // nella finestra di stampa il logo va dentro la pagina, così è già pronto quando parte la stampa
  let logoDentro = LOGO;
  const caricaLogo = async () => {
    if (logoDentro !== LOGO) return;
    try {
      const r = await fetch(LOGO); if (!r.ok) return;
      const blob = await r.blob();
      logoDentro = await new Promise((si, no) => { const f = new FileReader(); f.onload = () => si(f.result); f.onerror = no; f.readAsDataURL(blob); });
    } catch { /* senza logo il documento si stampa lo stesso */ }
  };
  const oggi = () => iso(new Date());
  const piu = (n) => { const x = new Date(); x.setDate(x.getDate() + Number(n)); return iso(x); };
  const dati = () => datiDocumenti(getState().tariffe?.documenti);
  const campo = ([id, label, value, type = 'text', extra = '']) => type === 'check'
    ? `<div class="field"><label class="check"><input type="checkbox" id="do-${id}"${value ? ' checked' : ''}> ${label}</label></div>`
    : type === 'select' ? `<div class="field h"><label for="do-${id}">${label}</label><select id="do-${id}">${extra.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(value) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`
    : type === 'area' ? `<div class="field"><label for="do-${id}">${label}</label><textarea id="do-${id}">${esc(value)}</textarea></div>`
    : `<div class="field h"><label for="do-${id}">${label}</label><input id="do-${id}" type="${type}" value="${esc(value ?? '')}" ${type === 'number' ? 'min="0" step="any" inputmode="decimal"' : ''}></div>`;
  function apri({ titolo, aiuto, campi, corpo, errore, nomeFile, avviso = '', cambia }) {
    caricaLogo();
    dialog.setAttribute('aria-label', titolo);
    dialog.innerHTML = `<div class="dlg quote-dialog"><div class="dlg-head"><h2>${esc(titolo)}</h2><button class="btn ghost sm" type="button" id="do-close">Chiudi</button></div>
      <p class="hint">${esc(aiuto)}</p>${avviso ? `<div class="warn">${esc(avviso)}</div>` : ''}<div class="form">${campi.map(campo).join('')}</div>
      <p id="do-errors" class="hint" role="status"></p><section aria-label="Anteprima"><h3>Anteprima del documento</h3><article id="do-preview" class="quote-document"></article></section>
      <div class="dlg-foot"><span class="hint">Non modifica i dati e non invia email.</span><button class="btn primary" type="button" id="do-print">Stampa / Salva PDF</button></div></div>`;
    const q = (id) => dialog.querySelector('#do-' + id);
    const leggi = () => Object.fromEntries(campi.map(([id, , , type]) => [id, type === 'check' ? q(id).checked : q(id).value.trim()]));
    const aggiorna = () => { const v = leggi(), e = errore(v); q('errors').textContent = e; q('print').disabled = !!e; q('preview').innerHTML = e ? '<p>Completa i dati per vedere il documento.</p>' : corpo(v); };
    campi.forEach(([id]) => { const el = q(id); el.addEventListener('input', aggiorna); el.addEventListener('change', () => { if (cambia) cambia(id, q); aggiorna(); }); });
    q('close').onclick = () => dialog.close();
    q('print').onclick = () => {
      const v = leggi(); if (errore(v)) return;
      const w = window.open('', '_blank');
      if (!w) { q('errors').textContent = 'Consenti l’apertura della finestra di stampa nel browser e riprova.'; return; }
      w.opener = null;
      w.document.write(`<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(nomeFile(v))}</title><style>${STILE}</style></head><body><article class="quote-document">${corpo(v).replace(LOGO, () => logoDentro)}</article></body></html>`);
      w.document.close(); w.focus();
      const logo = w.document.images[0];
      let fatto = false; const stampa = () => { if (!fatto) { fatto = true; w.print(); } };
      if (logo && !logo.complete) { logo.onload = logo.onerror = stampa; setTimeout(stampa, 1500); } else stampa();
    };
    aggiorna(); dialog.showModal();
  }
  return {
    tariffario() {
      apri({ titolo: 'Tariffario', aiuto: 'Usa le tariffe salvate nella sala. Per cambiarle, chiudi e modifica il riquadro «Tariffe».', campi: [['emesso', 'In vigore dal', oggi(), 'date']],
        errore: (v) => !getState().tariffeDb || getState().loadErr?.settings ? 'Le tariffe salvate non sono disponibili: ricarica la pagina.' : v.emesso ? '' : 'Indica la data.',
        corpo: (v) => tariffarioHTML(getState().tariffe, dati(), v.emesso), nomeFile: () => 'Tariffario Sala San Tommaso Moro' });
    },
    conferma(b) {
      const S = getState(); if (!S.canWrite || b.scheda_parrocchia_id || b.stato === 'annullata') return;
      const d = dati(), scheda = S.schede.filter((s) => s.booking_id === b.id).sort((a, c) => c.creato.localeCompare(a.creato))[0]?.dati || {};
      const calcolo = calcolaTariffa({ ...(b.tariffa || {}) }), prezzo = Number(b.prezzo) || 0;
      const dettaglio = calcolo && Math.abs(calcolo.totale - prezzo) < 0.005 ? calcolo : null;
      const versato = Number(b.incassato) || 0;
      const accontoBase = !versato && Number(d.acconto) > 0 && prezzo > 0 ? cent(prezzo * Number(d.acconto) / 100) : '';
      apri({ titolo: 'Conferma di prenotazione', aiuto: 'Controlla i dati, poi scegli «Salva come PDF» nella finestra di stampa. Le condizioni lasciate vuote non compaiono nella lettera.',
        avviso: [b.stato === 'opzione' && 'La prenotazione è ancora in opzione: confermala prima di mandare la lettera.', !d.iban && 'Manca l’IBAN: si inserisce in Economia → Spese e tariffe → Dati per i documenti.'].filter(Boolean).join(' '),
        campi: [['destinatario', 'Destinatario', scheda.ente || b.referente], ['indirizzo', 'Indirizzo', scheda.indirizzo], ['titolo', 'Evento', b.titolo], ['data', 'Data dell’evento', b.data, 'date'],
          ['inizio', 'Dalle', b.giornata_intera ? '00:00' : b.inizio, 'time'], ['fine', 'Alle', b.giornata_intera ? '23:59' : b.fine, 'time'], ['importo', 'Importo totale (€)', prezzo || '', 'number'], ['emesso', 'Data della lettera', oggi(), 'date'],
          ['acconto', 'Acconto (€)', accontoBase, 'number'], ['entro', 'Acconto entro il', accontoBase && d.giorni_acconto !== '' ? piu(d.giorni_acconto) : '', 'date'], ['giorni_saldo', 'Saldo entro giorni dall’evento', d.giorni_saldo, 'number'], ['giorni_disdetta', 'Disdetta: giorni prima dell’evento', d.giorni_disdetta, 'number'],
          ['trattenuto', 'In caso di disdetta tardiva l’acconto non viene restituito', false, 'check'], ['note', 'Note per il cliente', '', 'area']],
        errore: (v) => !v.destinatario || !v.titolo || !v.data || !v.emesso ? 'Completa destinatario, evento e date.' : !v.inizio || !v.fine || v.fine <= v.inizio ? 'Controlla gli orari: la fine deve essere dopo l’inizio.' : !(Number(v.importo) > 0) ? 'Indica l’importo totale.' : Number(v.acconto) > cent(v.importo - versato) ? 'L’acconto supera l’importo da versare.' : '',
        corpo: (v) => { const tot = cent(v.importo), uguale = dettaglio && Math.abs(dettaglio.totale - tot) < 0.005; return confermaHTML({ ...v, versato, totale: tot, ivaScorporata: !!uguale, righe: uguale ? dettaglio.righe : [['Utilizzo della sala', tot]] }, d); },
        nomeFile: (v) => `Conferma prenotazione - ${v.titolo}` });
    },
    ricevuta(donatore, anno) {
      const doni = donatore.doni.filter((r) => !anno || r.data.startsWith(anno)).slice().reverse();
      if (!doni.length) return;
      apri({ titolo: 'Ricevuta di erogazione liberale', aiuto: 'Una ricevuta per ogni versamento. Numero e codice fiscale non vengono salvati. Dopo averla mandata, spunta «Ricevuta inviata» nella scheda del donatore.',
        campi: [['dono', 'Versamento', 0, 'select', doni.map((r, i) => [i, `${giorno(r.data)} · ${euro(r.entrate)}`])], ['numero', 'Numero della ricevuta', ''], ['nome', 'Donatore', donatore.nome], ['cf', 'Codice fiscale / P.IVA', ''], ['indirizzo', 'Indirizzo', donatore.indirizzo],
          ['modo', 'Versata con', '', 'select', [['', 'Scegli…'], ...['bonifico', 'assegno', 'carta o pagamento online', 'contanti'].map((m) => [m, m])]], ['emesso', 'Data della ricevuta', oggi(), 'date']],
        errore: (v) => (!v.nome || !v.emesso ? 'Completa donatore e data.' : !v.modo ? 'Scegli come è stata versata la somma.' : ''),
        corpo: (v) => { const r = doni[Number(v.dono)]; return ricevutaHTML({ ...v, data: r.data, importo: r.entrate }, dati()); }, nomeFile: (v) => `Ricevuta erogazione liberale - ${v.nome}` });
    },
  };
}
