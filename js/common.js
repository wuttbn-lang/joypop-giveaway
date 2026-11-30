/* ใช้ร่วมกันทั้งหน้าผู้ชมและหน้าแอดมิน: ตั้งค่า, ระบบข้อมูล (Supabase หรือโหมดตัวอย่าง), จัดการรูป, ตัวช่วย UI */
(function () {
  "use strict";

  const CFG = Object.assign({
    SUPABASE_URL: "", SUPABASE_ANON_KEY: "",
    EVENT_TITLE: "อวดการ์ด JOYPOP ลุ้นการ์ดโปเกมอนจริง",
    STREAMER_NAME: "", STREAMER_JOYPOP_ID: "", LIVE_URL: "",
    PRIZE_TEXT: "การ์ดโปเกมอนของจริง", PRIZE_IMAGE: "", DRAW_DATE: "",
    FREE_ENTRY: true, MAX_CARDS_PER_DAY: 20, RARITIES: []
  }, window.EVENT_CONFIG || {});

  // ---------------- ตัวช่วยทั่วไป ----------------
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const ERR_TH = {
    INVALID_ID: "ไอดี JOYPOP ต้องยาว 2–40 ตัวอักษร",
    INVALID_NAME: "กรุณาใส่ชื่อเล่น (ไม่เกิน 40 ตัวอักษร)",
    INVALID_FILE: "ไฟล์รูปไม่ถูกต้อง ลองเลือกรูปใหม่",
    ID_TAKEN: "ไอดีนี้ลงทะเบียนแล้ว ให้ใช้แท็บ \"เข้าสู่ระบบด้วย PIN\"",
    NOT_FOUND: "ไม่พบไอดีนี้ ต้องลงทะเบียนก่อน",
    BAD_PIN: "PIN ไม่ถูกต้อง",
    LOCKED: "ใส่ PIN ผิดหลายครั้ง ลองใหม่ในอีก 15 นาที",
    REJECTED: "บัญชีนี้ไม่ผ่านการตรวจ ให้ลงทะเบียนใหม่พร้อมรูปแคปที่ถูกต้อง",
    DUPLICATE: "รูปการ์ดนี้ถูกอัปโหลดไปแล้ว",
    LIMIT: "วันนี้อัปโหลดครบจำนวนแล้ว พรุ่งนี้มาใหม่นะ",
    FORBIDDEN: "บัญชีนี้ไม่มีสิทธิ์แอดมิน",
    INVALID_CARD: "ข้อมูลการ์ดไม่ถูกต้อง"
  };
  function errMsg(e) {
    const m = String((e && (e.message || e.error)) || e || "");
    for (const k in ERR_TH) if (m.includes(k)) return ERR_TH[k];
    if (/Invalid login credentials/i.test(m)) return "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง";
    if (/quota/i.test(m)) return "พื้นที่โหมดตัวอย่างเต็ม กดล้างข้อมูลตัวอย่างในหน้าแอดมิน";
    return m || "เกิดข้อผิดพลาด";
  }
  class AppError extends Error { constructor(code) { super(code); this.code = code; } }
  const check = (res) => { if (res && res.error) throw new AppError(res.error); return res; };

  function rarityOf(id) {
    return CFG.RARITIES.find((r) => r.id === id) || { id: id || "", label: id || "", color: "#7d7aa0" };
  }
  function timeAgo(iso) {
    const s = Math.max(1, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return "เมื่อสักครู่";
    if (s < 3600) return Math.floor(s / 60) + " นาทีที่แล้ว";
    if (s < 86400) return Math.floor(s / 3600) + " ชม.ที่แล้ว";
    return Math.floor(s / 86400) + " วันที่แล้ว";
  }

  function toast(msg, type) {
    let box = $("#toasts");
    if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.appendChild(box); }
    const t = document.createElement("div");
    t.className = "toast " + (type || "");
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => t.classList.add("out"), 3600);
    setTimeout(() => t.remove(), 4000);
  }

  function lightbox(src, caption) {
    const lb = document.createElement("div");
    lb.className = "lightbox";
    lb.innerHTML = `<button class="lb-close" aria-label="ปิด">✕</button><img alt=""><div class="lb-cap"></div>`;
    lb.querySelector("img").src = src;
    lb.querySelector(".lb-cap").innerHTML = caption || "";
    const close = () => { lb.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    lb.addEventListener("click", (e) => { if (e.target === lb || e.target.classList.contains("lb-close")) close(); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(lb);
  }

  // ทำให้การ์ดเอียงตามนิ้ว/เมาส์ + แสงโฮโล
  function bindTilt(root) {
    root.addEventListener("pointermove", (e) => {
      const el = e.target.closest(".tcard");
      if (!el || e.pointerType === "touch") return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.style.setProperty("--rx", ((0.5 - y) * 14).toFixed(2) + "deg");
      el.style.setProperty("--ry", ((x - 0.5) * 14).toFixed(2) + "deg");
      el.style.setProperty("--px", (x * 100).toFixed(1) + "%");
      el.style.setProperty("--py", (y * 100).toFixed(1) + "%");
    });
    root.addEventListener("pointerout", (e) => {
      const el = e.target.closest(".tcard");
      if (el && !el.contains(e.relatedTarget)) { el.style.removeProperty("--rx"); el.style.removeProperty("--ry"); }
    });
  }

  // ---------------- รูปภาพ ----------------
  function loadImg(src) {
    return new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("เปิดรูปไม่ได้ (รองรับ JPG / PNG / WebP)"));
      i.src = src;
    });
  }
  async function compressImage(file, maxSide, quality) {
    if (!file) throw new Error("ยังไม่ได้เลือกรูป");
    if (!/^image\//.test(file.type)) throw new Error("กรุณาเลือกไฟล์รูปภาพ");
    if (file.size > 20 * 1024 * 1024) throw new Error("ไฟล์ใหญ่เกิน 20MB");
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImg(url);
      const s = Math.min(1, (maxSide || 1280) / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const x = c.getContext("2d");
      x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
      x.drawImage(img, 0, 0, w, h);
      return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("แปลงรูปไม่สำเร็จ"))), "image/jpeg", quality || 0.85));
    } finally { URL.revokeObjectURL(url); }
  }
  async function sha256(file) {
    const d = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function blobToDataURL(blob, maxSide) {
    const small = await compressImage(new File([blob], "x.jpg", { type: blob.type || "image/jpeg" }), maxSide || 520, 0.78);
    return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(small); });
  }

  // ---------------- ระบบข้อมูล: Supabase ----------------
  function supabaseBackend() {
    const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
    const pub = (p) => (p ? sb.storage.from("cards").getPublicUrl(p).data.publicUrl : "");
    const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args || {}); if (error) throw error; return data; };
    async function upload(bucket, blob) {
      const path = new Date().toISOString().slice(0, 10) + "/" + crypto.randomUUID() + ".jpg";
      const { error } = await sb.storage.from(bucket).upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (error) throw error;
      return path;
    }
    async function fetchAll(build) {
      const out = []; const step = 1000;
      for (let from = 0; ; from += step) {
        const { data, error } = await build().range(from, from + step - 1);
        if (error) throw error;
        out.push(...data);
        if (data.length < step) return out;
      }
    }
    const mapCard = (c) => Object.assign({}, c, { imageUrl: pub(c.image_path) });

    return {
      mode: "supabase",
      async register({ joypopId, name, followBlob, liveBlob }) {
        const f = await upload("proofs", followBlob);
        const l = await upload("proofs", liveBlob);
        return check(await rpc("register_player", { p_joypop_id: joypopId, p_name: name, p_follow_path: f, p_live_path: l }));
      },
      async me(joypopId, pin) {
        const r = check(await rpc("check_player", { p_joypop_id: joypopId, p_pin: pin }));
        r.cards = (r.cards || []).map(mapCard);
        return r;
      },
      async addCard({ joypopId, pin, blob, hash, cardName, rarity, caption }) {
        if (await rpc("card_hash_exists", { p_hash: hash })) throw new AppError("DUPLICATE");
        await this.me(joypopId, pin); // ตรวจ PIN ก่อนอัปโหลดรูป
        const path = await upload("cards", blob);
        return check(await rpc("add_card", {
          p_joypop_id: joypopId, p_pin: pin, p_image_path: path, p_image_hash: hash,
          p_card_name: cardName, p_rarity: rarity, p_caption: caption, p_max_per_day: CFG.MAX_CARDS_PER_DAY
        }));
      },
      async feed({ limit, offset, rarity }) {
        return (await rpc("get_feed", { p_limit: limit, p_offset: offset, p_rarity: rarity || null })).map(mapCard);
      },
      async like(id) { return await rpc("like_card", { p_id: id }); },
      async stats() { return await rpc("get_stats"); },
      async winners() {
        const { data, error } = await sb.from("winners").select("*").order("created_at", { ascending: false });
        if (error) throw error;
        return data.map(mapCard);
      },

      // ---- แอดมิน ----
      async adminSession() {
        const { data } = await sb.auth.getSession();
        if (!data.session) return null;
        const ok = await rpc("is_admin");
        return ok ? { email: data.session.user.email } : { email: data.session.user.email, notAdmin: true };
      },
      async adminLogin(email, password) {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        const s = await this.adminSession();
        if (!s || s.notAdmin) { await sb.auth.signOut(); throw new AppError("FORBIDDEN"); }
        return s;
      },
      async adminSendLink(email) {
        const { error } = await sb.auth.signInWithOtp({
          email, options: { emailRedirectTo: location.origin + location.pathname }
        });
        if (error) throw error;
      },
      async adminLogout() { await sb.auth.signOut(); },
      async adminPlayers() {
        const rows = await fetchAll(() => sb.from("players")
          .select("id,joypop_id,display_name,status,note,follow_path,live_path,created_at")
          .order("created_at", { ascending: false }));
        const paths = rows.flatMap((r) => [r.follow_path, r.live_path]);
        const urls = {};
        for (let i = 0; i < paths.length; i += 400) {
          const { data, error } = await sb.storage.from("proofs").createSignedUrls(paths.slice(i, i + 400), 3600);
          if (error) throw error;
          data.forEach((d) => { if (d.signedUrl) urls[d.path] = d.signedUrl; });
        }
        return rows.map((r) => Object.assign(r, { followUrl: urls[r.follow_path] || "", liveUrl: urls[r.live_path] || "" }));
      },
      async adminSetStatus(id, status, note) {
        const { error } = await sb.from("players").update({ status, note: note || null }).eq("id", id);
        if (error) throw error;
      },
      async adminResetPin(id) { return await rpc("admin_reset_pin", { p_player_id: id }); },
      async adminCards() {
        const rows = await fetchAll(() => sb.from("cards")
          .select("id,player_id,image_path,card_name,rarity,caption,likes,hidden,created_at,players(joypop_id,display_name,status)")
          .order("created_at", { ascending: false }));
        return rows.map((c) => Object.assign(mapCard(c), {
          joypop_id: c.players && c.players.joypop_id, display_name: c.players && c.players.display_name,
          player_status: c.players && c.players.status
        }));
      },
      async adminSetHidden(id, hidden) {
        const { error } = await sb.from("cards").update({ hidden }).eq("id", id);
        if (error) throw error;
      },
      async adminDeleteCard(card) {
        const { error } = await sb.from("cards").delete().eq("id", card.id);
        if (error) throw error;
        await sb.storage.from("cards").remove([card.image_path]);
      },
      async adminAddWinner(w) {
        const { error } = await sb.from("winners").insert({
          player_id: w.player_id, card_id: w.card_id || null, joypop_id: w.joypop_id,
          display_name: w.display_name, prize: w.prize, image_path: w.image_path || null
        });
        if (error) throw error;
      },
      async adminDeleteWinner(id) {
        const { error } = await sb.from("winners").delete().eq("id", id);
        if (error) throw error;
      }
    };
  }

  // ---------------- ระบบข้อมูล: โหมดตัวอย่าง (เก็บในเบราว์เซอร์) ----------------
  function demoBackend() {
    const KEY = "jp_demo_db_v1";
    const uid = () => crypto.randomUUID();
    const sampleArt = (name, c1, c2, rarity) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient><radialGradient id="r" cx=".5" cy=".42" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="300" height="420" rx="18" fill="#1a1530"/><rect x="12" y="12" width="276" height="396" rx="12" fill="url(#g)"/><rect x="26" y="58" width="248" height="180" rx="8" fill="#0d0b1f" opacity=".35"/><circle cx="150" cy="148" r="86" fill="url(#r)"/><circle cx="150" cy="150" r="46" fill="#fff" opacity=".85"/><circle cx="136" cy="140" r="7" fill="#1a1530"/><circle cx="164" cy="140" r="7" fill="#1a1530"/><path d="M134 166 q16 14 32 0" stroke="#1a1530" stroke-width="5" fill="none" stroke-linecap="round"/><text x="26" y="44" font-family="Arial" font-weight="700" font-size="22" fill="#fff">${name}</text><text x="274" y="44" text-anchor="end" font-family="Arial" font-weight="700" font-size="18" fill="#fff">${rarity}</text><rect x="26" y="258" width="248" height="120" rx="8" fill="#fff" opacity=".22"/><text x="150" y="324" text-anchor="middle" font-family="Arial" font-size="16" fill="#fff">ภาพตัวอย่าง</text></svg>`);
    function seed() {
      const now = Date.now();
      const p1 = { id: uid(), joypop_id: "mint_pulls", display_name: "มิ้นท์", pin: "123456", status: "approved", note: null, created_at: new Date(now - 864e5 * 2).toISOString(), followUrl: sampleArt("Follow", "#334", "#556", ""), liveUrl: sampleArt("Live", "#433", "#655", "") };
      const p2 = { id: uid(), joypop_id: "boss_card99", display_name: "บอสสายเปิด", pin: "123456", status: "approved", note: null, created_at: new Date(now - 864e5).toISOString(), followUrl: sampleArt("Follow", "#334", "#556", ""), liveUrl: sampleArt("Live", "#433", "#655", "") };
      const p3 = { id: uid(), joypop_id: "newbie_ton", display_name: "ต้น", pin: "123456", status: "pending", note: null, created_at: new Date(now - 36e5).toISOString(), followUrl: sampleArt("Follow", "#2b3a55", "#456", ""), liveUrl: sampleArt("Live", "#553a2b", "#654", "") };
      const mk = (p, name, c1, c2, rarity, caption, h, likes) => ({ id: uid(), player_id: p.id, imageUrl: sampleArt(name, c1, c2, rarity), image_hash: uid(), card_name: name, rarity, caption, likes, hidden: false, created_at: new Date(now - h * 36e5).toISOString() });
      return {
        players: [p1, p2, p3],
        cards: [
          mk(p1, "Ember Fox", "#ff7a3d", "#ff2d6f", "SR", "สุ่มรอบที่ 3 ก็ออก!", 30, 12),
          mk(p2, "Tide Turtle", "#2fd3ff", "#3b5bff", "SSR", "ไลฟ์เมื่อคืนดวงดีมาก", 20, 31),
          mk(p1, "Leaf Sprite", "#55e07a", "#1d9b6c", "R", "", 12, 4),
          mk(p2, "Volt Mouse", "#ffe14d", "#ff9d00", "SP", "SP ใบแรกในชีวิต", 5, 58),
          mk(p3, "Moon Owl", "#a38bff", "#5a3dd6", "UR", "รอแอดมินตรวจอยู่", 1, 0)
        ],
        winners: []
      };
    }
    let db;
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
    if (!db) { db = seed(); }
    const save = () => localStorage.setItem(KEY, JSON.stringify(db));
    save();
    const wait = (ms) => new Promise((r) => setTimeout(r, ms || 250));
    const find = (id) => db.players.find((p) => p.joypop_id.toLowerCase() === String(id || "").trim().toLowerCase());
    function auth(id, pin) {
      const p = find(id);
      if (!p) throw new AppError("NOT_FOUND");
      if (p.pin !== pin) throw new AppError("BAD_PIN");
      return p;
    }
    const pub = (c) => {
      const p = db.players.find((x) => x.id === c.player_id) || {};
      return Object.assign({}, c, { joypop_id: p.joypop_id, display_name: p.display_name, player_status: p.status });
    };

    return {
      mode: "demo",
      async register({ joypopId, name, followBlob, liveBlob }) {
        await wait();
        const id = String(joypopId || "").trim(), nm = String(name || "").trim();
        if (id.length < 2 || id.length > 40) throw new AppError("INVALID_ID");
        if (nm.length < 1 || nm.length > 40) throw new AppError("INVALID_NAME");
        const pin = String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
        const followUrl = await blobToDataURL(followBlob, 700), liveUrl = await blobToDataURL(liveBlob, 700);
        const old = find(id);
        if (old && old.status !== "rejected") throw new AppError("ID_TAKEN");
        if (old) Object.assign(old, { display_name: nm, pin, status: "pending", note: null, followUrl, liveUrl, created_at: new Date().toISOString() });
        else db.players.push({ id: uid(), joypop_id: id, display_name: nm, pin, status: "pending", note: null, created_at: new Date().toISOString(), followUrl, liveUrl });
        save();
        return { pin };
      },
      async me(joypopId, pin) {
        await wait(120);
        const p = auth(joypopId, pin);
        return { joypop_id: p.joypop_id, display_name: p.display_name, status: p.status, note: p.note,
          cards: db.cards.filter((c) => c.player_id === p.id).sort((a, b) => b.created_at.localeCompare(a.created_at)) };
      },
      async addCard({ joypopId, pin, blob, hash, cardName, rarity, caption }) {
        await wait();
        const p = auth(joypopId, pin);
        if (p.status === "rejected") throw new AppError("REJECTED");
        if (db.cards.some((c) => c.image_hash === hash)) throw new AppError("DUPLICATE");
        const today = db.cards.filter((c) => c.player_id === p.id && Date.now() - new Date(c.created_at) < 864e5).length;
        if (today >= CFG.MAX_CARDS_PER_DAY) throw new AppError("LIMIT");
        const card = { id: uid(), player_id: p.id, imageUrl: await blobToDataURL(blob, 600), image_hash: hash,
          card_name: (cardName || "").trim() || null, rarity: rarity || null, caption: (caption || "").trim() || null,
          likes: 0, hidden: false, created_at: new Date().toISOString() };
        db.cards.push(card);
        save();
        return { id: card.id, status: p.status };
      },
      async feed({ limit, offset, rarity }) {
        await wait(150);
        return db.cards.map(pub)
          .filter((c) => c.player_status === "approved" && !c.hidden && (!rarity || c.rarity === rarity))
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(offset, offset + limit);
      },
      async like(id) { const c = db.cards.find((x) => x.id === id); if (!c) return null; c.likes++; save(); return c.likes; },
      async stats() {
        const ok = new Set(db.players.filter((p) => p.status === "approved").map((p) => p.id));
        return { players: ok.size, pending: db.players.filter((p) => p.status === "pending").length,
          cards: db.cards.filter((c) => ok.has(c.player_id) && !c.hidden).length };
      },
      async winners() { return db.winners.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)); },

      async adminSession() { return sessionStorage.getItem("jp_demo_admin") ? { email: "demo@admin" } : null; },
      async adminLogin() { sessionStorage.setItem("jp_demo_admin", "1"); return { email: "demo@admin" }; },
      async adminSendLink() { sessionStorage.setItem("jp_demo_admin", "1"); location.reload(); },
      async adminLogout() { sessionStorage.removeItem("jp_demo_admin"); },
      async adminPlayers() { await wait(100); return db.players.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).map((p) => Object.assign({}, p)); },
      async adminSetStatus(id, status, note) { const p = db.players.find((x) => x.id === id); p.status = status; p.note = note || null; save(); },
      async adminResetPin(id) { const p = db.players.find((x) => x.id === id); p.pin = String(Math.floor(Math.random() * 1e6)).padStart(6, "0"); save(); return p.pin; },
      async adminCards() { await wait(100); return db.cards.map(pub).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
      async adminSetHidden(id, hidden) { db.cards.find((x) => x.id === id).hidden = hidden; save(); },
      async adminDeleteCard(card) { db.cards = db.cards.filter((x) => x.id !== card.id); save(); },
      async adminAddWinner(w) { db.winners.push(Object.assign({ id: uid(), created_at: new Date().toISOString() }, w)); save(); },
      async adminDeleteWinner(id) { db.winners = db.winners.filter((x) => x.id !== id); save(); },
      resetDemo() { localStorage.removeItem(KEY); }
    };
  }

  const useSupabase = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && window.supabase);
  const api = useSupabase ? supabaseBackend() : demoBackend();

  function demoBanner() {
    if (api.mode !== "demo") return;
    const b = document.createElement("div");
    b.className = "demo-banner";
    b.innerHTML = "โหมดตัวอย่าง: ข้อมูลเก็บในเครื่องนี้เท่านั้น ใส่ค่า Supabase ใน <b>config.js</b> ก่อนเปิดให้คนจริงใช้";
    document.body.prepend(b);
  }

  window.JP = { CFG, api, esc, $, $$, errMsg, AppError, rarityOf, timeAgo, toast, lightbox, bindTilt, compressImage, sha256, demoBanner };
})();
