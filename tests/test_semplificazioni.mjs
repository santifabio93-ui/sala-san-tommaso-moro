// Email che non sono richieste di sala e raggruppamento delle cose da fare.
// Si esegue con: node tests/test_semplificazioni.mjs
import assert from 'node:assert/strict';
import { sembraRichiesta } from '../richieste.js';
import { raggruppa, dividi } from '../promemoria.js';

const m = (mittente_email, oggetto, testo = '') => ({ mittente_email, oggetto, testo });
for (const r of [
  m('news@communication.vivaticket.com', 'Uno spettacolo immersivo', 'Plain text version not available'),
  m('info@acec.it', 'Circolare 1610_26_Incontri di formazione', 'Alle Sale della Comunità'),
  m('arianna@acectriveneta.it', 'Fwd: sollecito link per sala Tommaso Moro'),
  m('trentfilm.italy@gmail.com', 'Fwd: Richiesta materiali promozionali'),
  m('info@filmclubdistribuzione.it', 'Torna in sala!', 'Proponi il film alle scuole. This email was sent to a@b.it'),
  m('info@example.org', 'Offerte di gennaio', 'Per non ricevere altre email: unsubscribe'),
]) assert.equal(sembraRichiesta(r), false, r.oggetto);
for (const r of [
  m('anna@example.org', 'Richiesta disponibilità per un incontro formativo'),
  m('anna@example.org', 'Info', 'Vorremmo una serata a febbraio'),
  m('teatro@example.org', 'I: R: sopraluogo'),
  m('info@acec.it', 'Richiesta della sala per un convegno'),
  m('scuolafilm@example.org', 'Saggio', 'Vorremmo prenotare la vostra sala per il saggio'),
  m('anna@example.org', 'Affitto sala', 'Firma: unsubscribe'),
  m('', ''),
]) assert.equal(sembraRichiesta(r), true, r.oggetto + r.testo);

const nol = (t) => ({ liv: 'warn', testo: t, link: '#cinema', gruppo: { k: 'noleggio', testo: (n) => `${n} film` } });
const sch = (liv, entro) => ({ liv, entro, quando: entro, testo: 'scheda', link: '#evento/x', gruppo: { k: 'scheda', link: '#schede', testo: (n) => `${n} schede` } });
const cose = [sch('warn', '2027-01-09'), nol('a'), sch('ko', '2027-01-02'), nol('b'), { liv: 'info', testo: 'backup', link: '#economia' }];
const g = raggruppa(cose);
assert.deepEqual(g.map((x) => x.testo), ['2 schede', '2 film', 'backup']);
assert.deepEqual([g[0].liv, g[0].entro, g[0].link, g[0].voci.length], ['ko', '2027-01-02', '#schede', 2]);
assert.equal(raggruppa([cose[1]])[0], cose[1], 'una voce sola resta com\'è');
const d = dividi([...g, { liv: 'warn', entro: '2027-01-03', testo: 'turni' }, { liv: 'warn', entro: '2027-01-08', testo: 'prova' }, { liv: 'warn', subito: true, testo: 'richiesta' }], '2027-01-04');
assert.deepEqual(d.subito.map((x) => x.testo), ['2 schede', 'turni', 'richiesta']);
assert.deepEqual(d.dopo.map((x) => x.testo), ['2 film', 'backup', 'prova']);
console.log('Richieste di sala e cose da fare: verificati.');
