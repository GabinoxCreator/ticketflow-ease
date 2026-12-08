-- OS-482 (03/12/2026): a assinatura da portaria segue a FOTO NOVA, não só o caminho.
--
-- O defeito: a foto facial é gravada sempre no mesmo caminho (`<id>.jpg`, upsert
-- da `facial-enroll`). O gatilho da OS-246 só apagava a assinatura
-- (`facial_descriptors`) quando o CAMINHO mudava, então quem tirava uma foto nova
-- continuava sendo reconhecido no nosso totem pela foto antiga, para sempre (a
-- tarefa `preparar` só refaz quando não há assinatura). E uma foto que falhou no
-- preparo (`facial_descriptor_falhas`, chave pessoa + caminho) travava também a
-- foto nova no mesmo caminho.
--
-- Hoje ninguém refaz a facial pelo site (não havia tela; conferido em 03/12:
-- 0 perfis com carimbo mais novo que a assinatura). O "Refazer a facial" do perfil
-- (OS-482) passa a existir: daí o conserto.
--
-- O conserto: toda gravação nova da foto carimba `facial_consent_at` (só a
-- `facial-enroll` escreve esse campo; o navegador não pode, gatilho
-- `trg_perfil_guarda_identidade`). Carimbo novo OU caminho novo = a assinatura e
-- as falhas daquela pessoa saem, e a tarefa `preparar` (uma foto a cada 2 minutos,
-- cron `preparar-rostos-checkin`) refaz: em 2 minutos com a fila vazia, que é o
-- normal. Até lá a pessoa NÃO é reconhecida pelo nosso totem (a
-- `facial-checkin-rosto` deixa de fora quem está sem assinatura) e entra pelo QR.
--
-- Limite conhecido (não resolvido aqui): se a `preparar` estiver calculando a foto
-- antiga exatamente nos segundos do refazer, ela grava a assinatura da foto antiga
-- depois que o gatilho apagou, e o caminho igual não a faz refazer. Raro (só quem
-- cadastra e refaz em seguida); a pessoa refazendo de novo resolve.
--
-- Não muda nada para quem não regrava a foto. Volta atrás: o bloco "VOLTA" no fim.

-- Trocar o gatilho pede uma trava rápida em `profiles`: não ficar na fila atrás de
-- uma transação longa (login e compra leem essa tabela). Estourou, rodar de novo.
set lock_timeout = '3s';

create or replace function public.facial_descriptor_segue_a_foto()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.facial_photo_path is distinct from old.facial_photo_path
     or new.facial_consent_at is distinct from old.facial_consent_at then
    delete from public.facial_descriptors where profile_id = new.id;
    delete from public.facial_descriptor_falhas where profile_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_facial_descriptor_segue_a_foto on public.profiles;
create trigger trg_facial_descriptor_segue_a_foto
  after update of facial_photo_path, facial_consent_at on public.profiles
  for each row execute function public.facial_descriptor_segue_a_foto();

revoke all on function public.facial_descriptor_segue_a_foto() from public, anon, authenticated;

-- ---------- a assinatura só entra se a foto ainda é dela ----------
-- O "Apagar a minha facial" (edge `facial-apagar-minha`, OS-482) limpa o perfil e
-- apaga a assinatura. Se a `preparar` já tinha baixado a foto antes disso, o upsert
-- dela chegaria DEPOIS e deixaria a assinatura de quem pediu para apagar, para
-- sempre (o perfil já sem foto não dispara mais nada). Esta trava descarta, sem
-- erro, a assinatura de perfil que não tem mais aquela foto com carimbo. Quem
-- grava assinatura é só a `facial-checkin-rosto` (modo preparar).
create or replace function public.facial_descriptor_so_da_foto_atual()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.profiles p
     where p.id = new.profile_id
       and p.facial_photo_path = new.photo_path
       and p.facial_consent_at is not null
  ) then
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_facial_descriptor_so_da_foto_atual on public.facial_descriptors;
create trigger trg_facial_descriptor_so_da_foto_atual
  before insert or update on public.facial_descriptors
  for each row execute function public.facial_descriptor_so_da_foto_atual();

revoke all on function public.facial_descriptor_so_da_foto_atual() from public, anon, authenticated;

-- VOLTA (só se precisar):
-- create or replace function public.facial_descriptor_segue_a_foto() returns trigger
--   language plpgsql security definer set search_path = public as $$
-- begin
--   if new.facial_photo_path is distinct from old.facial_photo_path then
--     delete from public.facial_descriptors where profile_id = new.id;
--   end if;
--   return new;
-- end; $$;
-- drop trigger if exists trg_facial_descriptor_segue_a_foto on public.profiles;
-- create trigger trg_facial_descriptor_segue_a_foto after update of facial_photo_path on public.profiles
--   for each row execute function public.facial_descriptor_segue_a_foto();
-- drop trigger if exists trg_facial_descriptor_so_da_foto_atual on public.facial_descriptors;
-- drop function if exists public.facial_descriptor_so_da_foto_atual();
