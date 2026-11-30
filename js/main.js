/* หน้าผู้ชม */
(function () {
  "use strict";
  const { CFG, api, esc, $, $$, errMsg, rarityOf, timeAgo, toast, lightbox, bindTilt, compressImage, sha256, demoBanner } = window.JP;
  const ME_KEY = "jp_me", LIKED_KEY = "jp_liked";
  const PAGE = 24;
  let me = null;               // { joypopId, pin }
  let feedOffset = 0, feedRarity = "", feedBusy = false;
  let pickedRarity = "";

  // ---------- ข้อความจาก config ----------
  function applyConfig() {
    document.title = CFG.EVENT_TITLE;
    $("#brandName").textContent = CFG.STREAMER_NAME || "JOYPOP Giveaway";
    $("#heroStreamer").textContent = CFG.STREAMER_NAME ? "กิจกรรมไลฟ์ของ " + CFG.STREAMER_NAME : "กิจกรรมไลฟ์";
    $("#prizeText").textContent = CFG.PRIZE_TEXT;
    $$(".jp-id").forEach((el) => (el.textContent = CFG.STREAMER_JOYPOP_ID ? "@" + CFG.STREAMER_JOYPOP_ID : "ของช่อง"));
    $$(".streamer-name").forEach((el) => (el.textContent = CFG.STREAMER_NAME || "ผู้จัดไลฟ์"));
    $$(".free-note").forEach((el) => (el.hidden = !CFG.FREE_ENTRY));
    if (CFG.LIVE_URL) { const b = $("#liveBtn"); b.href = CFG.LIVE_URL; b.hidden = false; }
    if (CFG.PRIZE_IMAGE) {
      const pc = $("#prizeCard");
      pc.innerHTML = "";
      const img = new Image(); img.src = CFG.PRIZE_IMAGE; img.alt = CFG.PRIZE_TEXT;
      pc.appendChild(img);
    }
    startCountdown();
  }

  function startCountdown() {
    const t = CFG.DRAW_DATE ? new Date(CFG.DRAW_DATE).getTime() : NaN;
    if (isNaN(t)) return;
    const box = $("#countdown");
    box.hidden = false;
    $("#cdDate").textContent = new Date(t).toLocaleString("th-TH", { dateStyle: "long", timeStyle: "short" }) + " น.";
    const pad = (n) => String(n).padStart(2, "0");
    const tick = () => {
      let s = Math.max(0, Math.floor((t - Date.now()) / 1000));
      if (s === 0) { box.querySelector(".cd-label").textContent = "ถึงเวลาจับรางวัลแล้ว เข้าไลฟ์เลย"; }
      $("#cdD").textContent = Math.floor(s / 86400); s %= 86400;
      $("#cdH").textContent = pad(Math.floor(s / 3600)); s %= 3600;
      $("#cdM").textContent = pad(Math.floor(s / 60));
      $("#cdS").textContent = pad(s % 60);
    };
    tick(); setInterval(tick, 1000);
  }

  // ---------- ช่องเลือกรูป ----------
  function bindDrop(label) {
    const input = label.querySelector("input[type=file]");
    const img = label.querySelector("img"), empty = label.querySelector(".drop-empty");
    const show = (file) => {
      if (img.src) URL.revokeObjectURL(img.src);
      if (!file) { img.hidden = true; img.removeAttribute("src"); empty.hidden = false; label.classList.remove("filled"); return; }
      img.src = URL.createObjectURL(file); img.hidden = false; empty.hidden = true; label.classList.add("filled");
    };
    input.addEventListener("change", () => show(input.files[0]));
    label.addEventListener("dragover", (e) => { e.preventDefault(); label.classList.add("over"); });
    label.addEventListener("dragleave", () => label.classList.remove("over"));
    label.addEventListener("drop", (e) => {
      e.preventDefault(); label.classList.remove("over");
      if (e.dataTransfer.files[0]) { input.files = e.dataTransfer.files; show(input.files[0]); }
    });
    label._reset = () => { input.value = ""; show(null); };
  }

  function busy(btn, on, text) {
    if (on) { btn.dataset.txt = btn.textContent; btn.textContent = text || "กำลังส่ง..."; btn.disabled = true; btn.classList.add("loading"); }
    else { btn.textContent = btn.dataset.txt || btn.textContent; btn.disabled = false; btn.classList.remove("loading"); }
  }

  // ---------- แท็บ ----------
  function setTab(name) {
    $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
    $$(".tabpane").forEach((p) => (p.hidden = p.dataset.pane !== name));
  }

  // ---------- ลงทะเบียน ----------
  async function onRegister(e) {
    e.preventDefault();
    const f = e.target, btn = f.querySelector("button[type=submit]");
    const joypopId = f.joypopId.value.trim(), name = f.name.value.trim();
    const follow = f.follow.files[0], live = f.live.files[0];
    if (joypopId.length < 2) return toast("กรอกไอดี JOYPOP ก่อน", "err");
    if (!name) return toast("กรอกชื่อเล่นก่อน", "err");
    if (!follow) return toast("แนบรูปแคปหน้าที่กดติดตามแล้ว", "err");
    if (!live) return toast("แนบรูปแคปหน้าดูไลฟ์", "err");
    if (!f.consent.checked) return toast("กรุณากดยินยอมก่อนส่ง", "err");
    busy(btn, true, "กำลังอัปโหลดรูป...");
    try {
      const [followBlob, liveBlob] = await Promise.all([compressImage(follow, 1600, 0.82), compressImage(live, 1600, 0.82)]);
      const r = await api.register({ joypopId, name, followBlob, liveBlob });
      me = { joypopId, pin: r.pin };
      localStorage.setItem(ME_KEY, JSON.stringify(me));
      f.reset(); $$(".drop", f).forEach((d) => d._reset && d._reset());
      $("#pinShow").textContent = r.pin;
      $("#pinModal").hidden = false;
      await refreshMe();
    } catch (err) { toast(errMsg(err), "err"); }
    finally { busy(btn, false); }
  }

  async function onLogin(e) {
    e.preventDefault();
    const f = e.target, btn = f.querySelector("button[type=submit]");
    const joypopId = f.joypopId.value.trim(), pin = f.pin.value.trim();
    if (!joypopId || !/^\d{6}$/.test(pin)) return toast("กรอกไอดีและ PIN 6 หลัก", "err");
    busy(btn, true, "กำลังตรวจ...");
    try {
      await api.me(joypopId, pin);
      me = { joypopId, pin };
      localStorage.setItem(ME_KEY, JSON.stringify(me));
      f.reset();
      await refreshMe();
      toast("เข้าสู่ระบบแล้ว", "ok");
    } catch (err) { toast(errMsg(err), "err"); }
    finally { busy(btn, false); }
  }

  function logout() {
    me = null; localStorage.removeItem(ME_KEY);
    $("#memberView").hidden = true; $("#guestView").hidden = false;
  }

  // ---------- ข้อมูลของฉัน ----------
  async function refreshMe() {
    if (!me) return;
    let info;
    try { info = await api.me(me.joypopId, me.pin); }
    catch (err) {
      if (/BAD_PIN|NOT_FOUND/.test(err.message)) { logout(); toast("กรุณาเข้าสู่ระบบใหม่", "err"); }
      else toast(errMsg(err), "err");
      return;
    }
    $("#guestView").hidden = true; $("#memberView").hidden = false;
    $("#meName").textContent = info.display_name;
    $("#meId").textContent = "@" + info.joypop_id;
    $("#meAvatar").textContent = (info.display_name || "?").trim().charAt(0).toUpperCase();

    const sb = $("#statusBox");
    const visible = info.cards.filter((c) => !c.hidden).length;
    if (info.status === "approved") {
      sb.className = "status-box ok";
      sb.innerHTML = `<b>ยืนยันตัวตนผ่านแล้ว</b><span>การ์ดของคุณขึ้นฟีดและนับสิทธิ์แล้ว</span>`;
    } else if (info.status === "pending") {
      sb.className = "status-box wait";
      sb.innerHTML = `<b>รอแอดมินตรวจรูปแคป</b><span>อัปโหลดการ์ดไว้ก่อนได้ การ์ดจะขึ้นฟีดเมื่อผ่านการตรวจ</span>`;
    } else {
      sb.className = "status-box bad";
      sb.innerHTML = `<b>ไม่ผ่านการตรวจ</b><span>${esc(info.note || "รูปแคปไม่ชัดหรือไม่ตรงเงื่อนไข")}</span>
        <button class="btn btn-sm btn-primary" id="reRegister">ลงทะเบียนใหม่</button>`;
      $("#reRegister").onclick = () => { logout(); setTab("register"); $("#registerForm").joypopId.value = info.joypop_id; };
    }
    $("#cardForm").hidden = info.status === "rejected";

    const tickets = info.status === "approved" ? visible + (CFG.FREE_ENTRY ? 1 : 0) : 0;
    $("#ticketBar").innerHTML = info.status === "approved"
      ? `<span>สิทธิ์ลุ้นรางวัลของคุณ</span><b>${tickets}</b><small>${CFG.FREE_ENTRY ? "ฟรี 1 + การ์ด " + visible + " ใบ" : "การ์ด " + visible + " ใบ"}</small>`
      : `<span>สิทธิ์ลุ้นรางวัล</span><b>–</b><small>นับเมื่อยืนยันตัวตนผ่าน</small>`;

    const wrap = $("#myCardsWrap"), grid = $("#myCards");
    wrap.hidden = info.cards.length === 0;
    grid.innerHTML = info.cards.map((c) => {
      const r = rarityOf(c.rarity);
      return `<figure class="mini ${c.hidden ? "is-hidden" : ""}"><img src="${esc(c.imageUrl)}" alt="" loading="lazy">
        ${c.rarity ? `<span class="rbadge" style="--rc:${r.color}">${esc(r.label)}</span>` : ""}
        ${c.hidden ? `<span class="mini-flag">ถูกซ่อน</span>` : ""}
        <figcaption>${esc(c.card_name || "ไม่ระบุชื่อ")}</figcaption></figure>`;
    }).join("");
  }

  // ---------- อัปโหลดการ์ด ----------
  function renderRarityPick() {
    $("#rarityPick").innerHTML = CFG.RARITIES.map((r) =>
      `<button type="button" class="rchip" data-r="${esc(r.id)}" style="--rc:${r.color}">${esc(r.label)}</button>`).join("");
    $("#rarityPick").addEventListener("click", (e) => {
      const b = e.target.closest(".rchip"); if (!b) return;
      pickedRarity = pickedRarity === b.dataset.r ? "" : b.dataset.r;
      $$(".rchip", $("#rarityPick")).forEach((x) => x.classList.toggle("on", x.dataset.r === pickedRarity));
    });
  }

  async function onCard(e) {
    e.preventDefault();
    if (!me) return;
    const f = e.target, btn = f.querySelector("button[type=submit]");
    const file = f.card.files[0];
    if (!file) return toast("เลือกรูปการ์ดก่อน", "err");
    busy(btn, true, "กำลังอัปโหลด...");
    try {
      const [hash, blob] = await Promise.all([sha256(file), compressImage(file, 1280, 0.86)]);
      const r = await api.addCard({ joypopId: me.joypopId, pin: me.pin, blob, hash,
        cardName: f.cardName.value, rarity: pickedRarity, caption: f.caption.value });
      f.reset(); pickedRarity = "";
      $$(".rchip").forEach((x) => x.classList.remove("on"));
      $$(".drop", f).forEach((d) => d._reset && d._reset());
      toast(r.status === "approved" ? "อัปโหลดแล้ว การ์ดขึ้นฟีดแล้ว" : "อัปโหลดแล้ว จะขึ้นฟีดเมื่อแอดมินตรวจผ่าน", "ok");
      await refreshMe();
      if (r.status === "approved") { await loadFeed(true); loadStats(); }
    } catch (err) { toast(errMsg(err), "err"); }
    finally { busy(btn, false); }
  }

  // ---------- ฟีด ----------
  const liked = new Set(JSON.parse(localStorage.getItem(LIKED_KEY) || "[]"));

  function cardTile(c) {
    const r = rarityOf(c.rarity);
    const holo = ["SR", "SSR", "UR", "SP"].includes(c.rarity) ? " holo" : "";
    return `<article class="post" data-id="${esc(c.id)}">
      <div class="tcard${holo}" style="--rc:${r.color}">
        <img src="${esc(c.imageUrl)}" alt="${esc(c.card_name || "การ์ด")}" loading="lazy">
        ${c.rarity ? `<span class="rbadge" style="--rc:${r.color}">${esc(r.label)}</span>` : ""}
      </div>
      <div class="post-body">
        <div class="post-title">${esc(c.card_name || "การ์ดปริศนา")}</div>
        <div class="post-meta"><span class="who">${esc(c.display_name)} <small>@${esc(c.joypop_id)}</small></span></div>
        ${c.caption ? `<p class="post-cap">${esc(c.caption)}</p>` : ""}
        <div class="post-foot"><span class="ago">${timeAgo(c.created_at)}</span>
          <button class="fire ${liked.has(c.id) ? "on" : ""}" data-like="${esc(c.id)}" aria-label="ถูกใจ"><i class="ico-fire"></i><span>${c.likes || 0}</span></button></div>
      </div></article>`;
  }

  async function loadFeed(reset) {
    if (feedBusy) return;
    feedBusy = true;
    const grid = $("#feedGrid");
    if (reset) { feedOffset = 0; grid.innerHTML = '<div class="skeleton"></div>'.repeat(6); }
    try {
      const rows = await api.feed({ limit: PAGE, offset: feedOffset, rarity: feedRarity });
      if (reset) grid.innerHTML = "";
      grid.insertAdjacentHTML("beforeend", rows.map(cardTile).join(""));
      feedOffset += rows.length;
      $("#moreBtn").hidden = rows.length < PAGE;
      $("#feedEmpty").hidden = grid.children.length > 0;
    } catch (err) {
      if (reset) grid.innerHTML = "";
      toast("โหลดฟีดไม่สำเร็จ: " + errMsg(err), "err");
    } finally { feedBusy = false; }
  }

  function renderFeedFilter() {
    const all = [{ id: "", label: "ทั้งหมด", color: "#ffffff" }].concat(CFG.RARITIES);
    $("#feedFilter").innerHTML = all.map((r) =>
      `<button class="rchip ${r.id === "" ? "on" : ""}" data-r="${esc(r.id)}" style="--rc:${r.color}">${esc(r.label)}</button>`).join("");
    $("#feedFilter").addEventListener("click", (e) => {
      const b = e.target.closest(".rchip"); if (!b) return;
      feedRarity = b.dataset.r;
      $$(".rchip", $("#feedFilter")).forEach((x) => x.classList.toggle("on", x === b));
      loadFeed(true);
    });
  }

  async function onFeedClick(e) {
    const likeBtn = e.target.closest("[data-like]");
    if (likeBtn) {
      const id = likeBtn.dataset.like;
      if (liked.has(id)) return;
      liked.add(id); localStorage.setItem(LIKED_KEY, JSON.stringify(Array.from(liked)));
      likeBtn.classList.add("on", "pop");
      const span = likeBtn.querySelector("span");
      span.textContent = +span.textContent + 1;
      try { const n = await api.like(id); if (n != null) span.textContent = n; } catch (err) { /* เงียบไว้ */ }
      return;
    }
    const card = e.target.closest(".tcard");
    if (card) {
      const post = card.closest(".post");
      const img = card.querySelector("img");
      lightbox(img.src, `<b>${esc(post.querySelector(".post-title").textContent)}</b> · ${esc(post.querySelector(".who").textContent)}`);
    }
  }

  async function loadStats() {
    try {
      const s = await api.stats();
      $("#stPlayers").textContent = (s.players || 0).toLocaleString("th-TH");
      $("#stCards").textContent = (s.cards || 0).toLocaleString("th-TH");
    } catch (err) { /* ไม่แสดง */ }
  }

  async function loadWinners() {
    try {
      const ws = await api.winners();
      $("#winnersEmpty").hidden = ws.length > 0;
      $("#winnersList").innerHTML = ws.map((w) => `<div class="winner">
        <div class="trophy"><i class="ico-trophy"></i></div>
        ${w.imageUrl ? `<img src="${esc(w.imageUrl)}" alt="" loading="lazy">` : ""}
        <div><b>${esc(w.display_name)}</b> <small>@${esc(w.joypop_id)}</small>
        <div class="w-prize">${esc(w.prize)}</div><div class="ago">${new Date(w.created_at).toLocaleDateString("th-TH", { dateStyle: "medium" })}</div></div></div>`).join("");
    } catch (err) { /* ไม่แสดง */ }
  }

  // ---------- เริ่มต้น ----------
  function init() {
    demoBanner();
    applyConfig();
    $$(".drop").forEach(bindDrop);
    renderRarityPick();
    renderFeedFilter();
    $$(".tab").forEach((t) => t.addEventListener("click", () => setTab(t.dataset.tab)));
    $("#registerForm").addEventListener("submit", onRegister);
    $("#loginForm").addEventListener("submit", onLogin);
    $("#cardForm").addEventListener("submit", onCard);
    $("#logoutBtn").addEventListener("click", logout);
    $("#pinOk").addEventListener("click", () => { $("#pinModal").hidden = true; $("#cardForm").scrollIntoView({ behavior: "smooth", block: "center" }); });
    $("#moreBtn").addEventListener("click", () => loadFeed(false));
    $("#feedGrid").addEventListener("click", onFeedClick);
    bindTilt($("#feedGrid"));
    bindTilt($(".hero-art"));

    try { me = JSON.parse(localStorage.getItem(ME_KEY)); } catch (e) { me = null; }
    if (me) refreshMe();
    loadFeed(true);
    loadStats();
    loadWinners();
  }
  init();
})();
