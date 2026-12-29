// Quali email sono davvero richieste di sala. Funzione pura, senza dipendenze: si prova con node tests/test_semplificazioni.mjs
// Nel dubbio l'email resta tra le richieste: si mette da parte solo quello che è chiaramente altro, e resta visibile in fondo alla pagina.
const CHIEDE_SALA = /\b(affitt\w*|prenot\w*|noleggi\w*|utilizz\w*|uso|disponibilit\w*|richiest\w*|richied\w*)\W+(?:[\wàèéìòù']+\W+){0,4}(sala|teatro)\b/i;
const INVIO_DI_MASSA = /unsubscribe|disiscri|(annulla|cancella)\w*\s+(?:\w+\s+){0,2}iscrizione|this email was sent to|list-manage\.com|mcusercontent\.com/i;

export function sembraRichiesta(r) {
  const oggetto = String(r.oggetto || ""), testo = String(r.testo || ""), da = String(r.mittente_email || "").toLowerCase();
  if (CHIEDE_SALA.test(oggetto)) return true;
  if (INVIO_DI_MASSA.test(testo) || /^(news|newsletter|marketing|promo)@/.test(da)) return false;
  if (/^\s*(circ\.|circolare)/i.test(oggetto) || /@(?:[\w-]+\.)*(acec|acectriveneta)\.it$/.test(da)) return false;
  // distributori di film: scrivono di materiali e copie, a meno che non chiedano proprio la sala
  if (/film|distribuzion|pictures|vivaticket/.test(da)) return CHIEDE_SALA.test(testo.slice(0, 1500));
  return true;
}
