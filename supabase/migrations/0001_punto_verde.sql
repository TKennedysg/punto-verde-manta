-- Punto Verde Manta: esquema inicial (Database + Auth + Storage + Realtime)

create table if not exists public.puntos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  ciudad text not null default 'Manta',
  barrio text,
  descripcion text,
  lat double precision not null,
  lng double precision not null,
  tipo text,
  gravedad text,
  foto_antes text not null,
  foto_despues text,
  estado text not null default 'rojo' check (estado in ('rojo','amarillo','verde')),
  reportado_por uuid references auth.users(id) default auth.uid(),
  adoptado_por uuid references auth.users(id),
  adoptado_at timestamptz,
  limpiado_at timestamptz
);

create table if not exists public.confirmaciones (
  punto_id uuid references public.puntos(id) on delete cascade,
  user_id uuid references auth.users(id) default auth.uid(),
  created_at timestamptz default now(),
  primary key (punto_id, user_id)
);

alter table public.puntos enable row level security;
alter table public.confirmaciones enable row level security;

grant select on public.puntos, public.confirmaciones to anon, authenticated;
grant insert, update on public.puntos to authenticated;
grant insert, delete on public.confirmaciones to authenticated;

create policy "ver puntos" on public.puntos for select using (true);
create policy "ver confirmaciones" on public.confirmaciones for select using (true);
create policy "reportar" on public.puntos for insert to authenticated
  with check (reportado_por = auth.uid());
create policy "adoptar o limpiar" on public.puntos for update to authenticated
  using (estado = 'rojo' or adoptado_por = auth.uid())
  with check (adoptado_por = auth.uid());
create policy "confirmar" on public.confirmaciones for insert to authenticated
  with check (user_id = auth.uid());
create policy "quitar confirmacion" on public.confirmaciones for delete to authenticated
  using (user_id = auth.uid());

alter publication supabase_realtime add table public.puntos, public.confirmaciones;

insert into storage.buckets (id, name, public)
values ('fotos', 'fotos', true)
on conflict (id) do nothing;

create policy "ver fotos" on storage.objects for select
  using (bucket_id = 'fotos');
create policy "subir fotos" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos');
