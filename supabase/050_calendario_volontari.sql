-- Sala San Tommaso Moro — aggiornamento 50: il calendario della sala nel link personale dei volontari, in sola lettura.
-- Dal loro link i volontari vedono gli eventi da un mese fa a un anno avanti: data, orario e titolo. Niente prezzi,
-- referenti, telefoni o note: dal titolo si tolgono numeri, email e quello che segue «Prenotazione telefonica…».
-- Di una data in opzione si vede solo che è occupata. Le prenotazioni annullate non compaiono.
-- La funzione legge soltanto: dal link non si può cambiare niente del calendario.
-- Da eseguire in Supabase: SQL Editor → New query → incolla tutto → Run. Si può rieseguire senza problemi.

create or replace function public.titolo_senza_contatti(p_titolo text)
returns text
language sql immutable set search_path = public as $$
  select coalesce(nullif(left(btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(p_titolo, ''),
      '\m(prenotazione\s+(telefonica|via|tramite)|prenotat[oa]\s+da|referente|rif\.|tel\.|telefono|cell\.|cellulare).*$', '', 'i'),
      '[^\s<>()]+@[^\s<>()]+', '', 'g'),
      '(\+39[\s.]*)?\m[03][0-9]{1,3}[\s./-]*([0-9][\s.-]?){5,8}', '', 'g'),
      '\s+', ' ', 'g'), ' \)', ')', 'g'), ' -–,;:(.'), 140), ''), 'Evento')
$$;
revoke all on function public.titolo_senza_contatti(text) from public, anon, authenticated;

create or replace function public.turni_calendario(p_token uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.volontari where token = p_token and attivo) then return null; end if;
  return jsonb_build_object(
    'dal', current_date - 31, 'al', current_date + 365,
    'eventi', coalesce((
      select jsonb_agg(jsonb_build_object(
          'data', b.data, 'stato', b.stato,
          'titolo', case when b.stato = 'confermata' then public.titolo_senza_contatti(b.titolo) else 'Data in opzione' end,
          'giornata_intera', coalesce(b.giornata_intera, false),
          'inizio', to_char(b.inizio, 'HH24:MI'), 'fine', to_char(b.fine, 'HH24:MI'))
        order by b.data, b.inizio, b.id)
      from public.bookings b
      where b.stato in ('confermata', 'opzione') and b.data between current_date - 31 and current_date + 365), '[]'::jsonb));
end $$;
revoke all on function public.turni_calendario(uuid) from public;
grant execute on function public.turni_calendario(uuid) to anon, authenticated;

notify pgrst, 'reload schema';

select exists (select 1 from pg_proc where proname = 'turni_calendario') as calendario_volontari;
