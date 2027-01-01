-- Sala San Tommaso Moro — aggiornamento 49: movimenti di prima nota inseriti direttamente nell'app.
-- I dati economici arrivano da due parti: il file SalaTommasoMoro.xlsx su Drive (come prima) e l'app.
-- - Quelli dell'app stanno in movimenti_app: la lettura del file, che riscrive tutta la prima nota, non li tocca.
-- - In prima_nota entra una copia di quelli che nel file non ci sono, così bilancio, resoconto, donazioni e totali
--   del parroco li contano senza altre modifiche.
-- - Se lo stesso movimento è anche nel file (stesso importo, stesso settore, data a non più di 5 giorni) conta una
--   volta sola: vale quello del file. Con «conta_comunque» si dice che sono due movimenti diversi.
-- Da eseguire in Supabase: SQL Editor → New query → incolla tutto → Run. Si può rieseguire senza problemi.

create table if not exists public.movimenti_app (
  id uuid primary key default gen_random_uuid(),
  data date not null check (data between date '2000-01-01' and date '2100-12-31'),
  anno int not null check (anno between 2000 and 2100),
  cod_settore int,
  settore text not null default '',
  cod_cat text not null default '',
  categoria text not null default '',
  controparte text not null default '',
  descrizione text not null default '',
  n_documento text not null default '',
  evento text not null default '',
  entrate numeric(12, 2) not null default 0 check (entrate >= 0),
  uscite numeric(12, 2) not null default 0 check (uscite >= 0),
  note text not null default '',
  conta_comunque boolean not null default false,
  nel_file boolean not null default false,     -- lo calcola riconcilia_movimenti_app()
  creato_da uuid default auth.uid(),
  creato timestamptz not null default now(),
  check ((entrate > 0) <> (uscite > 0))        -- o entrata o uscita
);
create index if not exists movimenti_app_data on public.movimenti_app (data);

alter table public.movimenti_app enable row level security;
drop policy if exists "movimenti app: admin" on public.movimenti_app;
create policy "movimenti app: admin" on public.movimenti_app
  for all using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- le copie dei movimenti dell'app dentro la prima nota (vuoto = riga del file)
alter table public.prima_nota add column if not exists movimento_app_id uuid references public.movimenti_app(id) on delete cascade;

create or replace function public.riconcilia_movimenti_app()
returns void
language plpgsql security definer set search_path = public as $$
declare
  m public.movimenti_app;
  trovata uuid;
  usate uuid[] := '{}';
begin
  perform pg_advisory_xact_lock(490049);
  delete from public.prima_nota where movimento_app_id is not null;
  for m in select * from public.movimenti_app order by data, creato, id loop
    trovata := null;
    if not m.conta_comunque then
      select p.id into trovata from public.prima_nota p
       where p.movimento_app_id is null
         and p.data between m.data - 5 and m.data + 5
         and p.entrate - p.uscite = m.entrate - m.uscite
         and (p.cod_settore is null or m.cod_settore is null or p.cod_settore = m.cod_settore)
         and not (p.id = any(usate)) -- ogni riga del file vale per un solo movimento dell'app
       order by abs(p.data - m.data), p.n, p.id
       limit 1;
    end if;
    if trovata is null then
      insert into public.prima_nota (data, anno, cod_settore, settore, cod_cat, categoria, controparte, descrizione,
                                     n_documento, evento, entrate, uscite, note, file_nome, movimento_app_id)
      values (m.data, m.anno, m.cod_settore, m.settore, m.cod_cat, m.categoria, m.controparte, m.descrizione,
              m.n_documento, m.evento, m.entrate, m.uscite, m.note, 'App', m.id);
    else
      usate := usate || trovata;
    end if;
    if m.nel_file is distinct from (trovata is not null) then
      update public.movimenti_app set nel_file = (trovata is not null) where id = m.id;
    end if;
  end loop;
end $$;
revoke all on function public.riconcilia_movimenti_app() from public, anon, authenticated;

create or replace function public.movimenti_app_riconcilia_trg()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- le righe che la riconciliazione stessa scrive in prima_nota non la fanno ripartire
  if pg_trigger_depth() = 1 then perform public.riconcilia_movimenti_app(); end if;
  return null;
end $$;
revoke all on function public.movimenti_app_riconcilia_trg() from public, anon, authenticated;

-- a ogni modifica fatta nell'app (non quando cambia solo nel_file)…
drop trigger if exists movimenti_app_cambiati on public.movimenti_app;
create trigger movimenti_app_cambiati
  after insert or delete or update of data, anno, cod_settore, settore, cod_cat, categoria, controparte, descrizione,
    n_documento, evento, entrate, uscite, note, conta_comunque
  on public.movimenti_app for each statement execute function public.movimenti_app_riconcilia_trg();

-- …e a ogni lettura del file di Drive, che riscrive la prima nota
drop trigger if exists prima_nota_riletta on public.prima_nota;
create trigger prima_nota_riletta
  after insert on public.prima_nota for each statement execute function public.movimenti_app_riconcilia_trg();

notify pgrst, 'reload schema';

select to_regclass('public.movimenti_app') is not null as movimenti_app,
  exists (select 1 from pg_trigger where tgname = 'prima_nota_riletta') as riconciliazione;
