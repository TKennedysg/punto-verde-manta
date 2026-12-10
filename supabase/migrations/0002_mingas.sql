-- Mingas: jornadas de limpieza comunitarias sobre un punto
create table if not exists public.mingas (
  id uuid primary key default gen_random_uuid(),
  punto_id uuid not null references public.puntos(id) on delete cascade,
  fecha timestamptz not null,
  nota text,
  creado_por uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.minga_asistentes (
  minga_id uuid references public.mingas(id) on delete cascade,
  user_id uuid references auth.users(id) default auth.uid(),
  created_at timestamptz default now(),
  primary key (minga_id, user_id)
);

alter table public.mingas enable row level security;
alter table public.minga_asistentes enable row level security;

grant select on public.mingas, public.minga_asistentes to anon, authenticated;
grant insert on public.mingas to authenticated;
grant insert, delete on public.minga_asistentes to authenticated;

create policy "ver mingas" on public.mingas for select using (true);
create policy "crear minga" on public.mingas for insert to authenticated with check (creado_por = auth.uid());
create policy "ver asistentes" on public.minga_asistentes for select using (true);
create policy "apuntarme" on public.minga_asistentes for insert to authenticated with check (user_id = auth.uid());
create policy "desapuntarme" on public.minga_asistentes for delete to authenticated using (user_id = auth.uid());

alter publication supabase_realtime add table public.mingas, public.minga_asistentes;
