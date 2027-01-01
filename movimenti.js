// Movimenti di prima nota inseriti nell'app, accanto a quelli letti dal file di Drive.
export const SETTORI = { 2: "Affitto sala", 3: "Donazioni", 4: "Costi struttura sala", 5: "Energia asilo", 101: "Cinema in famiglia", 102: "Cineforum",
  103: "Teatro", 104: "Musica", 105: "Danza", 106: "Auditorium Trebaseleghe", 107: "Rassegna cinema" };
export const CATEGORIE = { E01: "Biglietteria (borderò C1)", E02: "Affitto / utilizzo sala", E03: "Erogazioni liberali e donazioni", E99: "Altre entrate",
  U01: "Noleggio film e licenze", U02: "SIAE diritti d'autore", U03: "Biglietteria online, commissioni e POS", U04: "Programmazione ACEC",
  U05: "Compagnie, artisti e organizzazione spettacoli", U06: "Service audio e luci", U07: "Extra serata (ospitalità, foto, trasporti)",
  U08: "Energia elettrica", U09: "Acqua", U10: "Manutenzioni e sicurezza impianti", U11: "Comunicazione e social media", U12: "Telefonia e allarme",
  U13: "Assicurazioni", U14: "Materiali e piccoli acquisti", U15: "Rassegna Auditorium Trebaseleghe", U99: "Altre uscite" };

// i nomi usati nel file valgono più di quelli di sempre: così nel bilancio i gruppi non si sdoppiano
export function nomiSettori(primaNota) {
  const nomi = { ...SETTORI };
  primaNota.forEach((r) => { if (r.cod_settore != null && r.settore && !r.movimento_app_id) nomi[r.cod_settore] = r.settore; });
  return nomi;
}
// «1.234,50», «1234.50» e «12» → numero; null se non è un importo
export function leggiImporto(testo) {
  let t = String(testo ?? "").replace(/[€\s]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : null;
}
// dai campi della finestra alla riga da salvare, oppure { errore }
export function componiMovimento(c, settori) {
  const importo = leggiImporto(c.importo), anno = Number(c.anno), t = (v) => String(v || "").trim();
  if (!/^20\d\d-\d\d-\d\d$/.test(c.data || "")) return { errore: "Inserisci la data." };
  if (!(importo > 0)) return { errore: "Inserisci un importo maggiore di zero, per esempio 120,50." };
  if (!settori[c.settore]) return { errore: "Scegli il settore." };
  if (!CATEGORIE[c.categoria] || (c.categoria[0] === "E") !== (c.verso === "entrata")) return { errore: "Scegli la categoria." };
  if (!t(c.descrizione)) return { errore: "Scrivi una descrizione." };
  if (!Number.isInteger(anno) || anno < 2000 || anno > 2100) return { errore: "Controlla l'anno di competenza." };
  return { riga: { data: c.data, anno, cod_settore: Number(c.settore), settore: settori[c.settore], cod_cat: c.categoria, categoria: CATEGORIE[c.categoria],
    descrizione: t(c.descrizione), controparte: t(c.controparte) || (c.categoria === "E01" ? "Biglietteria – pubblico" : t(c.descrizione)),
    n_documento: t(c.documento), evento: t(c.evento), note: t(c.note), entrate: c.verso === "entrata" ? importo : 0, uscite: c.verso === "uscita" ? importo : 0,
    conta_comunque: !!c.conta } };
}

export function creaMovimenti({ client, getState, run, esc, money, fmtShort, oggi, errText, eliminaArea, dopo }) {
  const $ = (id) => document.getElementById(id), dlg = $("dlg-movimento");
  let inModifica = null;
  const verso = () => document.querySelector("#movimento-form [name=mv-verso]:checked").value;
  const opzioni = (voci, scelta) => `<option value="">Scegli…</option>` + voci.map(([k, n]) => `<option value="${esc(k)}"${String(k) === String(scelta ?? "") ? " selected" : ""}>${esc(n)}</option>`).join("");
  const categorie = (scelta) => ($("mv-categoria").innerHTML = opzioni(Object.entries(CATEGORIE).filter(([k]) => (k[0] === "E") === (verso() === "entrata")), scelta));

  function apri(m) {
    const S = getState();
    inModifica = m ? m.id : null;
    const v = m || { data: oggi(), anno: +oggi().slice(0, 4), entrate: 0, uscite: 0 };
    $("mv-head").textContent = m ? "Movimento" : "Registra movimento";
    document.querySelector(`#movimento-form [name=mv-verso][value=${v.entrate > 0 ? "entrata" : "uscita"}]`).checked = true;
    $("mv-data").value = v.data; $("mv-anno").value = v.anno;
    $("mv-importo").value = m ? (v.entrate || v.uscite).toFixed(2).replace(".", ",") : "";
    $("mv-settore").innerHTML = opzioni(Object.entries(nomiSettori(S.primaNota)), v.cod_settore);
    categorie(v.cod_cat);
    $("mv-descrizione").value = v.descrizione || ""; $("mv-evento").value = v.evento || ""; $("mv-note").value = v.note || "";
    $("mv-controparte").value = v.controparte && v.controparte !== v.descrizione ? v.controparte : "";
    $("mv-documento").value = v.n_documento || "";
    $("mv-eventi").innerHTML = [...new Set(S.primaNota.map((r) => r.evento).filter(Boolean))].sort().map((e) => `<option value="${esc(e)}">`).join("");
    // la domanda sul doppione serve solo quando nel file c'è una riga uguale
    $("mv-conta").checked = !!v.conta_comunque; $("mv-doppio").hidden = !(v.nel_file || v.conta_comunque);
    $("mv-error").innerHTML = "";
    eliminaArea("#mv-delete-area", !!m, async () => { await run(client().from("movimenti_app").delete().eq("id", m.id), "Movimento eliminato"); dlg.close(); });
    dlg.showModal();
  }
  document.querySelectorAll("#movimento-form [name=mv-verso]").forEach((r) => (r.onchange = () => categorie("")));
  $("mv-data").onchange = () => { const a = $("mv-data").value.slice(0, 4); if (/^20\d\d$/.test(a)) $("mv-anno").value = a; };
  $("btn-movimento").onclick = () => apri(null);
  $("movimento-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const campo = (k) => $("mv-" + k).value, salva = e.target.querySelector("[type=submit]");
    const { riga, errore } = componiMovimento({ verso: verso(), conta: $("mv-conta").checked, ...Object.fromEntries(["data", "anno", "importo", "settore", "categoria", "descrizione", "controparte", "documento", "evento", "note"].map((k) => [k, campo(k)])) }, nomiSettori(getState().primaNota));
    const mostra = (t) => ($("mv-error").innerHTML = `<div class="warn">${esc(t)}</div>`);
    if (errore) { mostra(errore); return; }
    salva.disabled = true; // un doppio tocco non registra due volte
    try {
      const t = client().from("movimenti_app");
      await run(inModifica ? t.update(riga).eq("id", inModifica) : t.insert(riga), "Movimento salvato");
      dlg.close(); dopo(riga);
    } catch (x) { mostra(errText(x)); } finally { salva.disabled = false; }
  });

  // elenco dei movimenti scritti nell'app, compresi quelli che non contano perché sono già nel file
  function disegna(anno) {
    const S = getState(), el = $("pn-app"), errore = S.loadErr2?.movimentiApp;
    $("btn-movimento").hidden = !!errore || !S.datiCaricati;
    if (errore) { el.innerHTML = `<div class="warn" style="margin-bottom:14px">Per inserire i movimenti nell'app esegui in Supabase lo script <b>049_movimenti_app.sql</b>, poi ricarica la pagina.</div>`; return; }
    const righe = (S.movimentiApp || []).filter((r) => r.data.startsWith(String(anno)) || r.anno === anno).sort((a, b) => b.data.localeCompare(a.data));
    if (!righe.length) { el.innerHTML = ""; return; }
    const doppi = righe.filter((r) => r.nel_file).length;
    el.innerHTML = `<details class="panel" style="margin-bottom:18px"${doppi ? " open" : ""}><summary><b>Inseriti nell'app</b> · ${righe.length}${doppi ? `, di cui ${doppi} già nel file di Drive` : ""}</summary>
      <p class="hint">Un movimento che è anche nel file di Drive conta una volta sola. Tocca una riga per correggerla.</p>
      <div class="tbl-wrap"><table><thead><tr><th>Data</th><th>Descrizione</th><th>Settore · categoria</th><th class="n">Entrate</th><th class="n">Uscite</th><th>Nel bilancio</th></tr></thead><tbody>
      ${righe.map((r) => `<tr class="click" tabindex="0" data-mv="${esc(r.id)}"><td style="white-space:nowrap">${esc(fmtShort(r.data))}</td><td>${esc(r.descrizione)}${r.evento ? `<div class="hint">${esc(r.evento)}</div>` : ""}</td><td>${esc(r.settore)}<div class="hint">${esc(r.categoria)}</div></td><td class="n">${r.entrate ? money(r.entrate) : ""}</td><td class="n">${r.uscite ? money(r.uscite) : ""}</td>
        <td>${r.nel_file ? `<span class="pill acconto">già nel file</span>` : `<span class="pill saldato">contato</span>`}</td></tr>`).join("")}
      </tbody></table></div></details>`;
    el.querySelectorAll("[data-mv]").forEach((x) => {
      x.onclick = () => apri(S.movimentiApp.find((r) => r.id === x.dataset.mv));
      x.onkeydown = (e) => { if (e.key === "Enter") x.onclick(); };
    });
  }
  return { disegna, apri };
}
