-- =====================================================================
--  JOYPOP Card Giveaway : ตั้งค่าฐานข้อมูล Supabase
--  วิธีใช้: Supabase Dashboard > SQL Editor > New query > วางทั้งไฟล์ > Run
--  รันซ้ำได้ ไม่ทำข้อมูลเดิมหาย
--  !!! แก้อีเมลแอดมินที่บรรทัดท้ายไฟล์ก่อนกด Run !!!
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- ตาราง ----------
create table if not exists public.admins (
  email text primary key
);

create table if not exists public.players (
  id            uuid primary key default gen_random_uuid(),
  joypop_id     text not null,
  display_name  text not null,
  pin_hash      text not null,
  follow_path   text not null,
  live_path     text not null,
  status        text not null default 'pending' check (status in ('pending','approved','rejected')),
  note          text,
  fail_count    int  not null default 0,
  locked_until  timestamptz,
  created_at    timestamptz not null default now()
);
create unique index if not exists players_joypop_id_lower on public.players (lower(joypop_id));

create table if not exists public.cards (
  id          uuid primary key default gen_random_uuid(),
  player_id   uuid not null references public.players(id) on delete cascade,
  image_path  text not null,
  image_hash  text not null unique,
  card_name   text,
  rarity      text,
  caption     text,
  likes       int  not null default 0,
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists cards_player_idx on public.cards (player_id);
create index if not exists cards_created_idx on public.cards (created_at desc);

create table if not exists public.winners (
  id            uuid primary key default gen_random_uuid(),
  player_id     uuid references public.players(id) on delete set null,
  card_id       uuid references public.cards(id) on delete set null,
  joypop_id     text not null,
  display_name  text not null,
  prize         text not null,
  image_path    text,
  created_at    timestamptz not null default now()
);

alter table public.admins  enable row level security;
alter table public.players enable row level security;
alter table public.cards   enable row level security;
alter table public.winners enable row level security;

-- ---------- แอดมิน ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admins a
    where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

drop policy if exists players_admin_all on public.players;
create policy players_admin_all on public.players for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists cards_admin_all on public.cards;
create policy cards_admin_all on public.cards for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists winners_public_read on public.winners;
create policy winners_public_read on public.winners for select to anon, authenticated
  using (true);

drop policy if exists winners_admin_write on public.winners;
create policy winners_admin_write on public.winners for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- ฟังก์ชันช่วย (เรียกจากเว็บตรงไม่ได้) ----------
create or replace function public._check_path(p text) returns boolean
language sql immutable as $$
  select coalesce(p ~ '^[A-Za-z0-9/_.-]{5,200}$', false);
$$;

create or replace function public._new_pin() returns text
language plpgsql volatile security definer set search_path = public, extensions as $$
declare b bytea := gen_random_bytes(3);
begin
  return lpad(((get_byte(b,0) * 65536 + get_byte(b,1) * 256 + get_byte(b,2)) % 1000000)::text, 6, '0');
end $$;

-- ตรวจไอดี + PIN; ใส่ผิด 8 ครั้งล็อก 15 นาที (ไม่ raise เพื่อให้นับครั้งผิดถูกบันทึก)
create or replace function public._auth(p_joypop_id text, p_pin text, out o_id uuid, out o_err text)
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v public.players;
begin
  select * into v from public.players where lower(joypop_id) = lower(trim(p_joypop_id)) for update;
  if not found then o_err := 'NOT_FOUND'; return; end if;
  if v.locked_until is not null and v.locked_until > now() then o_err := 'LOCKED'; return; end if;
  if v.pin_hash <> crypt(coalesce(p_pin, ''), v.pin_hash) then
    update public.players
       set fail_count   = case when fail_count + 1 >= 8 then 0 else fail_count + 1 end,
           locked_until = case when fail_count + 1 >= 8 then now() + interval '15 minutes' else locked_until end
     where id = v.id;
    o_err := 'BAD_PIN'; return;
  end if;
  if v.fail_count > 0 then update public.players set fail_count = 0 where id = v.id; end if;
  o_id := v.id;
end $$;

revoke execute on function public._auth(text, text) from public, anon, authenticated;
revoke execute on function public._new_pin() from public, anon, authenticated;

-- ---------- ฟังก์ชันที่หน้าเว็บเรียก ----------
create or replace function public.register_player(p_joypop_id text, p_name text, p_follow_path text, p_live_path text)
returns json language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  v_id   text := trim(coalesce(p_joypop_id, ''));
  v_name text := trim(coalesce(p_name, ''));
  v_pin  text := public._new_pin();
  v_old  public.players;
begin
  if char_length(v_id) < 2 or char_length(v_id) > 40 then return json_build_object('error','INVALID_ID'); end if;
  if char_length(v_name) < 1 or char_length(v_name) > 40 then return json_build_object('error','INVALID_NAME'); end if;
  if not public._check_path(p_follow_path) or not public._check_path(p_live_path) then return json_build_object('error','INVALID_FILE'); end if;

  select * into v_old from public.players where lower(joypop_id) = lower(v_id);
  if found then
    if v_old.status <> 'rejected' then return json_build_object('error','ID_TAKEN'); end if;
    update public.players
       set display_name = v_name, follow_path = p_follow_path, live_path = p_live_path,
           pin_hash = crypt(v_pin, gen_salt('bf')), status = 'pending', note = null,
           fail_count = 0, locked_until = null, created_at = now()
     where id = v_old.id;
  else
    insert into public.players (joypop_id, display_name, pin_hash, follow_path, live_path)
    values (v_id, v_name, crypt(v_pin, gen_salt('bf')), p_follow_path, p_live_path);
  end if;
  return json_build_object('pin', v_pin);
end $$;

create or replace function public.check_player(p_joypop_id text, p_pin text)
returns json language plpgsql volatile security definer set search_path = public, extensions as $$
declare a record; v public.players;
begin
  select * into a from public._auth(p_joypop_id, p_pin);
  if a.o_err is not null then return json_build_object('error', a.o_err); end if;
  select * into v from public.players where id = a.o_id;
  return json_build_object(
    'joypop_id', v.joypop_id, 'display_name', v.display_name, 'status', v.status, 'note', v.note,
    'cards', (select coalesce(json_agg(json_build_object(
                 'id', c.id, 'image_path', c.image_path, 'card_name', c.card_name, 'rarity', c.rarity,
                 'likes', c.likes, 'hidden', c.hidden, 'created_at', c.created_at) order by c.created_at desc), '[]'::json)
              from public.cards c where c.player_id = v.id));
end $$;

create or replace function public.card_hash_exists(p_hash text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.cards where image_hash = lower(p_hash));
$$;

create or replace function public.add_card(p_joypop_id text, p_pin text, p_image_path text, p_image_hash text,
                                           p_card_name text, p_rarity text, p_caption text, p_max_per_day int default 20)
returns json language plpgsql volatile security definer set search_path = public, extensions as $$
declare a record; v public.players; v_card uuid; v_today int;
begin
  select * into a from public._auth(p_joypop_id, p_pin);
  if a.o_err is not null then return json_build_object('error', a.o_err); end if;
  select * into v from public.players where id = a.o_id;
  if v.status = 'rejected' then return json_build_object('error','REJECTED'); end if;
  if not public._check_path(p_image_path) or coalesce(p_image_hash,'') !~ '^[0-9a-fA-F]{64}$'
     or char_length(coalesce(p_card_name,'')) > 60 or char_length(coalesce(p_rarity,'')) > 20
     or char_length(coalesce(p_caption,'')) > 140 then
    return json_build_object('error','INVALID_CARD');
  end if;
  if exists (select 1 from public.cards where image_hash = lower(p_image_hash)) then
    return json_build_object('error','DUPLICATE');
  end if;
  select count(*) into v_today from public.cards
   where player_id = v.id and created_at > now() - interval '1 day';
  if v_today >= least(greatest(coalesce(p_max_per_day, 20), 1), 50) then
    return json_build_object('error','LIMIT');
  end if;
  insert into public.cards (player_id, image_path, image_hash, card_name, rarity, caption)
  values (v.id, p_image_path, lower(p_image_hash), nullif(trim(p_card_name),''), nullif(trim(p_rarity),''), nullif(trim(p_caption),''))
  returning id into v_card;
  return json_build_object('id', v_card, 'status', v.status);
end $$;

create or replace function public.get_feed(p_limit int default 30, p_offset int default 0, p_rarity text default null)
returns table (id uuid, joypop_id text, display_name text, image_path text, card_name text,
               rarity text, caption text, likes int, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, p.joypop_id, p.display_name, c.image_path, c.card_name, c.rarity, c.caption, c.likes, c.created_at
    from public.cards c join public.players p on p.id = c.player_id
   where p.status = 'approved' and not c.hidden
     and (p_rarity is null or p_rarity = '' or c.rarity = p_rarity)
   order by c.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 60) offset greatest(coalesce(p_offset, 0), 0);
$$;

create or replace function public.like_card(p_id uuid) returns int
language sql volatile security definer set search_path = public as $$
  update public.cards set likes = likes + 1 where id = p_id and not hidden returning likes;
$$;

create or replace function public.get_stats() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'players', (select count(*) from public.players where status = 'approved'),
    'pending', (select count(*) from public.players where status = 'pending'),
    'cards',   (select count(*) from public.cards c join public.players p on p.id = c.player_id
                 where p.status = 'approved' and not c.hidden));
$$;

create or replace function public.admin_reset_pin(p_player_id uuid) returns text
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_pin text := public._new_pin();
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.players set pin_hash = crypt(v_pin, gen_salt('bf')), fail_count = 0, locked_until = null
   where id = p_player_id;
  return v_pin;
end $$;

-- ---------- สิทธิ์เข้าถึงผ่าน API (โปรเจกต์ใหม่ไม่เปิดให้อัตโนมัติ) ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.players, public.cards, public.winners to authenticated;
grant select on public.winners to anon;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.register_player(text, text, text, text) to anon, authenticated;
grant execute on function public.check_player(text, text) to anon, authenticated;
grant execute on function public.card_hash_exists(text) to anon, authenticated;
grant execute on function public.add_card(text, text, text, text, text, text, text, int) to anon, authenticated;
grant execute on function public.get_feed(int, int, text) to anon, authenticated;
grant execute on function public.like_card(uuid) to anon, authenticated;
grant execute on function public.get_stats() to anon, authenticated;
grant execute on function public.admin_reset_pin(uuid) to authenticated;

-- ---------- ที่เก็บรูป ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('cards',  'cards',  true,  3145728, array['image/jpeg','image/png','image/webp']),
  ('proofs', 'proofs', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "jp upload images" on storage.objects;
create policy "jp upload images" on storage.objects for insert to anon, authenticated
  with check (bucket_id in ('cards','proofs'));

drop policy if exists "jp admin read proofs" on storage.objects;
create policy "jp admin read proofs" on storage.objects for select to authenticated
  using (bucket_id = 'proofs' and public.is_admin());

drop policy if exists "jp admin delete images" on storage.objects;
create policy "jp admin delete images" on storage.objects for delete to authenticated
  using (bucket_id in ('cards','proofs') and public.is_admin());

-- =====================================================================
--  แก้อีเมลด้านล่างเป็นอีเมลที่ใช้ล็อกอินหน้าแอดมิน (ต้องตรงกับผู้ใช้ที่สร้างใน Authentication)
-- =====================================================================
insert into public.admins (email) values (lower('ใส่อีเมลแอดมินตรงนี้@example.com'))
on conflict do nothing;
