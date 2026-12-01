-- Sala San Tommaso Moro — aggiornamento 47: le viste «eventi» e «preparazione_operativa» si possono solo leggere.
-- Le due viste mostrano ai volontari una parte delle prenotazioni e della preparazione degli eventi. Una vista semplice
-- però in Postgres si può anche modificare, e lavora con i permessi di chi l'ha creata: con un account da volontario
-- si potevano creare, cambiare o cancellare prenotazioni passando dalla vista, scavalcando le regole della tabella.
-- Qui si toglie ogni permesso di scrittura sulle viste: la lettura resta com'era (filtrata per ruolo).
-- Da eseguire in Supabase: SQL Editor → New query → incolla tutto → Run. Si può rieseguire senza problemi.

revoke insert, update, delete, truncate, references, trigger on public.eventi from public, anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.preparazione_operativa from public, anon, authenticated;
grant select on public.eventi to authenticated;
grant select on public.preparazione_operativa to authenticated;

notify pgrst, 'reload schema';

-- deve dare «false» in tutte e due le colonne
select has_table_privilege('authenticated', 'public.eventi', 'update,insert,delete') as eventi_scrivibile,
       has_table_privilege('authenticated', 'public.preparazione_operativa', 'update,insert,delete') as preparazione_scrivibile;
