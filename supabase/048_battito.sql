-- Sala San Tommaso Moro — aggiornamento 48: il «battito» dello script Google e il registro degli aggiornamenti.
-- 1) Lo script Google manda a ogni giro la sua versione e la sua modalità: così l'app e il controllo automatico
--    di GitHub sanno se è vivo e se si è aggiornato.
-- 2) La funzione battito() dice solo QUANDO lo script ha letto l'ultima volta ogni cosa, con quale versione, e quali
--    aggiornamenti del database sono stati applicati: nessun dato della sala, nessun indirizzo email. La usa il
--    controllo di GitHub, che ogni ora avvisa per email se lo script si è fermato.
-- 3) Il registro manutenzione.migrazioni ricorda quali di questi file sono già stati eseguiti: lo riempie il workflow
--    «Aggiorna il database» di GitHub, che da qui in avanti esegue da solo i file nuovi o cambiati.
-- Da eseguire in Supabase: SQL Editor → New query → incolla tutto → Run. Si può rieseguire senza problemi.

-- ---------- registro degli aggiornamenti (fuori dallo schema public: non si legge dall'app né dal sito) ----------
create schema if not exists manutenzione;
revoke all on schema manutenzione from public;
create table if not exists manutenzione.migrazioni (
  nome text primary key,                     -- es. 048_battito.sql
  impronta text,                             -- SHA-256 del file eseguito (null = eseguito a mano prima del registro)
  come text not null default 'automatico',   -- automatico | gia_applicato
  applicata timestamptz not null default now()
);
revoke all on manutenzione.migrazioni from public;
alter table manutenzione.migrazioni enable row level security; -- nessuna regola: solo il proprietario (le funzioni e GitHub)

-- ---------- versione dello script Google, per account ----------
alter table public.settings add column if not exists script_versioni jsonb not null default '{}'::jsonb;

create or replace function public.sync_script_push(p_token text, p_account text, p_versione text, p_modalita text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.sync_check(p_token);
  update public.settings
     set script_versioni = coalesce(script_versioni, '{}'::jsonb) || jsonb_build_object(
           left(coalesce(nullif(p_account, ''), 'script'), 120),
           jsonb_build_object('versione', left(coalesce(p_versione, ''), 40),
                              'modalita', left(coalesce(p_modalita, ''), 200),
                              'quando', now()))
   where id = 1;
end $$;
revoke all on function public.sync_script_push(text, text, text, text) from public;
grant execute on function public.sync_script_push(text, text, text, text) to anon;

-- ---------- il battito: solo orari, versioni e nomi dei file SQL ----------
create or replace function public.battito()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'adesso', now(),
    -- to_jsonb(s)->'colonna' dà null anche se un aggiornamento vecchio non è stato eseguito
    'letture', jsonb_build_object(
      'calendario', to_jsonb(s)->'sync_calendario',
      'email', to_jsonb(s)->'sync_email',
      'cinebot', to_jsonb(s)->'sync_cinebot',
      'c1', to_jsonb(s)->'sync_c1',
      'prima_nota', to_jsonb(s)->'sync_prima_nota',
      'fatture', to_jsonb(s)->'sync_fatture',
      'sas', to_jsonb(s)->'sync_sas',
      'rubrica', to_jsonb(s)->'sync_rubrica'),
    -- una voce per ogni account Google che fa girare lo script, senza l'indirizzo
    'script', coalesce((select jsonb_agg(v order by v->>'quando' desc) from jsonb_each(coalesce(s.script_versioni, '{}'::jsonb)) as e(k, v)), '[]'::jsonb),
    -- solo quelli eseguiti davvero da GitHub: i vecchi segnati come «già applicati» restano da verificare a vista
    'migrazioni', coalesce((select jsonb_agg(m.nome order by m.nome) from manutenzione.migrazioni m where m.come = 'automatico'), '[]'::jsonb))
  from public.settings s where s.id = 1
$$;
revoke all on function public.battito() from public;
grant execute on function public.battito() to anon, authenticated;

select public.battito() is not null as battito;
