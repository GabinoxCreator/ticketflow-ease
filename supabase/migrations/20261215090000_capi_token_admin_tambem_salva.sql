-- O admin também grava o token da API de Conversões de um produtor.
--
-- Por quê (14/12/2026): em /produtor/configuracoes o admin escolhe o produtor e
-- salva tudo, menos o token: set_meta_capi_token só aceitava o dono
-- (owner_user_id = auth.uid()) e respondia "sem permissao para este produtor".
-- has_meta_capi_token também dizia "não" ao admin, mesmo com token guardado.
--
-- Só muda QUEM pode: dono OU admin. O token continua sem voltar ao navegador
-- e updated_by continua registrando quem gravou.

create or replace function public.set_meta_capi_token(_producer_profile_id uuid, _token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare _dono uuid;
begin
  select owner_user_id into _dono from public.producer_profiles where id = _producer_profile_id;
  if not found
     or (_dono is distinct from auth.uid()
         and not public.has_role(auth.uid(), 'admin'::public.app_role))
     or auth.uid() is null then
    raise exception 'sem permissao para este produtor';
  end if;
  if _token is null or btrim(_token) = '' then
    delete from public.producer_tracking_secrets where producer_profile_id = _producer_profile_id;
    return;
  end if;
  insert into public.producer_tracking_secrets (producer_profile_id, meta_capi_token, updated_at, updated_by)
  values (_producer_profile_id, btrim(_token), now(), auth.uid())
  on conflict (producer_profile_id) do update
    set meta_capi_token = excluded.meta_capi_token, updated_at = now(), updated_by = auth.uid();
end;
$$;

-- Responde só SIM ou NÃO: o token nunca volta para o navegador.
create or replace function public.has_meta_capi_token(_producer_profile_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare _dono uuid;
begin
  select owner_user_id into _dono from public.producer_profiles where id = _producer_profile_id;
  if not found
     or (_dono is distinct from auth.uid()
         and not public.has_role(auth.uid(), 'admin'::public.app_role))
     or auth.uid() is null then
    return false;
  end if;
  return exists (select 1 from public.producer_tracking_secrets
                  where producer_profile_id = _producer_profile_id
                    and coalesce(btrim(meta_capi_token), '') <> '');
end;
$$;

revoke execute on function public.set_meta_capi_token(uuid, text) from public, anon;
revoke execute on function public.has_meta_capi_token(uuid)       from public, anon;
grant  execute on function public.set_meta_capi_token(uuid, text) to authenticated;
grant  execute on function public.has_meta_capi_token(uuid)       to authenticated;
