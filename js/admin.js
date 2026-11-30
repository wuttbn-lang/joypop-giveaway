/* หน้าแอดมิน */
(function () {
  "use strict";
  const { CFG, api, esc, $, $$, errMsg, rarityOf, timeAgo, toast, lightbox } = window.JP;
  let players = [], cards = [], winners = [];
  const STATUS_TH = { approved: "ผ่านแล้ว", pending: "รอตรวจ", rejected: "ไม่ผ่าน" };

  // ---------- เข้าสู่ระบบ ----------
  async function boot() {
    window.JP.demoBanner();
    if (api.mode === "demo") $$(".demo-only").forEach((e) => (e.hidden = false));
    $$(".free-note").forEach((el) => (el.hidden = !CFG.FREE_ENTRY));
    $("#drawPrize").value = CFG.PRIZE_TEXT;
    let s = null;
    try { s = await api.adminSession(); } catch (e) { /* ignore */ }
    if (s && !s.notAdmin) return enter(s);
    if (s && s.notAdmin) { toast(`อีเมล ${s.email} ยังไม่ได้เป็นแอดมิน`, "err"); await api.adminLogout(); }
    $("#loginView").hidden = false;
  }
  async function onLogin(e) {
    e.preventDefault();
    const f = e.target, btn = f.querySelector("button");
    btn.disabled = true;
    const email = f.email.value.trim();
    try {
      if (!f.password.value && api.mode === "supabase") {
        if (!email) throw new Error("กรอกอีเมลก่อน");
        await api.adminSendLink(email);
        $("#linkSent").hidden = false;
        toast("ส่งลิงก์เข้าสู่ระบบไปที่อีเมลแล้ว", "ok");
        return;
      }
      enter(await api.adminLogin(email, f.password.value));
    }
    catch (err) { toast(errMsg(err), "err"); }
    finally { btn.disabled = false; }
  }
  async function enter(s) {
    $("#loginView").hidden = true; $("#appView").hidden = false;
    $("#adminEmail").textContent = s.email; $("#logoutBtn").hidden = false;
    await reload();
  }

  async function reload() {
    try {
      [players, cards, winners] = await Promise.all([api.adminPlayers(), api.adminCards(), api.winners()]);
    } catch (err) { toast("โหลดข้อมูลไม่สำเร็จ: " + errMsg(err), "err"); return; }
    renderAll();
  }
  function renderAll() { renderKpis(); renderVerify(); renderPlayers(); renderCards(); renderWinners(); renderPool(); }

  const cardCount = (pid) => cards.filter((c) => c.player_id === pid && !c.hidden).length;

  function renderKpis() {
    const by = (s) => players.filter((p) => p.status === s).length;
    const pending = by("pending");
    $("#pendingBadge").textContent = pending || "";
    $("#kpis").innerHTML = [
      ["รอตรวจ", pending, "var(--yellow)"], ["ผ่านแล้ว", by("approved"), "var(--green)"],
      ["ไม่ผ่าน", by("rejected"), "var(--red)"], ["การ์ดทั้งหมด", cards.length, "var(--cyan)"]
    ].map(([l, n, c]) => `<div class="kpi" style="--kc:${c}"><b>${n}</b><span>${l}</span></div>`).join("");
  }

  // ---------- ตรวจตัวตน ----------
  function renderVerify() {
    const list = players.filter((p) => p.status === "pending").reverse(); // เก่าสุดก่อน
    $("#verifyList").innerHTML = list.length ? list.map((p) => `
      <div class="vcard" data-id="${esc(p.id)}">
        <div class="vhead"><div><b>${esc(p.display_name)}</b> <span class="mono">@${esc(p.joypop_id)}</span></div>
          <span class="ago">${timeAgo(p.created_at)} · การ์ด ${cards.filter((c) => c.player_id === p.id).length} ใบ</span></div>
        <div class="vproofs">
          <figure><img src="${esc(p.followUrl)}" alt="" data-zoom><figcaption>แคปกดติดตาม</figcaption></figure>
          <figure><img src="${esc(p.liveUrl)}" alt="" data-zoom><figcaption>แคปดูไลฟ์</figcaption></figure>
        </div>
        <div class="vactions">
          <button class="btn btn-primary" data-act="approve">ผ่าน</button>
          <button class="btn btn-ghost" data-act="reject">ไม่ผ่าน</button>
        </div>
      </div>`).join("") : `<div class="feed-empty">ไม่มีคนรอตรวจ</div>`;
  }

  async function setStatus(id, status) {
    let note = null;
    if (status === "rejected") {
      note = prompt("เหตุผลที่ไม่ผ่าน (ผู้ใช้จะเห็นข้อความนี้)", "รูปแคปไม่ชัด หรือไอดีไม่ตรงกับที่กรอก");
      if (note === null) return;
    }
    try {
      await api.adminSetStatus(id, status, note);
      const p = players.find((x) => x.id === id); p.status = status; p.note = note;
      toast(status === "approved" ? "อนุมัติแล้ว" : status === "rejected" ? "ปฏิเสธแล้ว" : "อัปเดตแล้ว", "ok");
      renderAll();
    } catch (err) { toast(errMsg(err), "err"); }
  }

  // ---------- ผู้เข้าร่วม ----------
  function renderPlayers() {
    const q = $("#playerSearch").value.trim().toLowerCase(), f = $("#playerFilter").value;
    const rows = players.filter((p) => (!f || p.status === f) &&
      (!q || p.joypop_id.toLowerCase().includes(q) || p.display_name.toLowerCase().includes(q)));
    $("#playerTable").innerHTML = `<thead><tr><th>ชื่อ</th><th>ไอดี JOYPOP</th><th>สถานะ</th><th>การ์ด</th><th>ลงทะเบียน</th><th></th></tr></thead><tbody>` +
      rows.map((p) => `<tr data-id="${esc(p.id)}">
        <td>${esc(p.display_name)}</td><td class="mono">@${esc(p.joypop_id)}</td>
        <td><span class="st st-${p.status}">${STATUS_TH[p.status]}</span>${p.note ? `<div class="ago">${esc(p.note)}</div>` : ""}</td>
        <td>${cardCount(p.id)}</td><td class="ago">${new Date(p.created_at).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}</td>
        <td class="row-acts">
          <button class="btn btn-ghost btn-sm" data-act="proof">ดูแคป</button>
          ${p.status !== "approved" ? `<button class="btn btn-ghost btn-sm" data-act="approve">ผ่าน</button>` : ""}
          ${p.status !== "rejected" ? `<button class="btn btn-ghost btn-sm" data-act="reject">ไม่ผ่าน</button>` : ""}
          <button class="btn btn-ghost btn-sm" data-act="pin">รีเซ็ต PIN</button>
        </td></tr>`).join("") + `</tbody>`;
  }

  async function resetPin(id) {
    const p = players.find((x) => x.id === id);
    if (!confirm(`รีเซ็ต PIN ของ @${p.joypop_id}?\nPIN เดิมจะใช้ไม่ได้ทันที`)) return;
    try {
      const pin = await api.adminResetPin(id);
      alert(`PIN ใหม่ของ @${p.joypop_id} คือ ${pin}\nส่งให้เจ้าของไอดีทางแชทส่วนตัวเท่านั้น`);
    } catch (err) { toast(errMsg(err), "err"); }
  }

  function exportCsv() {
    const rows = [["joypop_id", "display_name", "status", "visible_cards", "registered_at", "note"]].concat(
      players.map((p) => [p.joypop_id, p.display_name, p.status, cardCount(p.id), p.created_at, p.note || ""]));
    const csv = "﻿" + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "joypop-players-" + new Date().toISOString().slice(0, 10) + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------- การ์ด ----------
  function renderCards() {
    const q = $("#cardSearch").value.trim().toLowerCase(), f = $("#cardFilter").value;
    const rows = cards.filter((c) => (!f || (f === "hidden") === !!c.hidden) &&
      (!q || (c.joypop_id || "").toLowerCase().includes(q) || (c.card_name || "").toLowerCase().includes(q)));
    $("#cardGrid").innerHTML = rows.map((c) => {
      const r = rarityOf(c.rarity);
      return `<div class="acard ${c.hidden ? "is-hidden" : ""}" data-id="${esc(c.id)}">
        <div class="acard-img"><img src="${esc(c.imageUrl)}" alt="" loading="lazy" data-zoom>
          ${c.rarity ? `<span class="rbadge" style="--rc:${r.color}">${esc(r.label)}</span>` : ""}</div>
        <div class="acard-body"><b>${esc(c.card_name || "ไม่ระบุชื่อ")}</b>
          <span class="mono">@${esc(c.joypop_id)}</span>
          <span class="ago">${timeAgo(c.created_at)} · <span class="st st-${c.player_status}">${STATUS_TH[c.player_status] || ""}</span></span>
          <div class="row-acts"><button class="btn btn-ghost btn-sm" data-act="toggle">${c.hidden ? "แสดง" : "ซ่อน"}</button>
          <button class="btn btn-ghost btn-sm danger" data-act="delete">ลบ</button></div></div></div>`;
    }).join("") || `<div class="feed-empty">ไม่มีการ์ด</div>`;
  }

  async function cardAction(id, act) {
    const c = cards.find((x) => x.id === id);
    try {
      if (act === "toggle") { await api.adminSetHidden(id, !c.hidden); c.hidden = !c.hidden; }
      if (act === "delete") {
        if (!confirm(`ลบการ์ด "${c.card_name || "ไม่ระบุชื่อ"}" ของ @${c.joypop_id} ถาวร?\nลบแล้วกู้คืนไม่ได้ (ถ้าแค่ไม่อยากให้ขึ้นฟีด ใช้ "ซ่อน" แทน)`)) return;
        await api.adminDeleteCard(c); cards = cards.filter((x) => x.id !== id);
      }
      renderAll();
    } catch (err) { toast(errMsg(err), "err"); }
  }

  // ---------- ผู้ชนะ ----------
  function renderWinners() {
    $("#winnerAdminEmpty").hidden = winners.length > 0;
    $("#winnerAdminList").innerHTML = winners.map((w) => `<div class="winner" data-id="${esc(w.id)}">
      <div class="trophy"><i class="ico-trophy"></i></div>
      ${w.imageUrl ? `<img src="${esc(w.imageUrl)}" alt="">` : ""}
      <div style="flex:1"><b>${esc(w.display_name)}</b> <small>@${esc(w.joypop_id)}</small>
      <div class="w-prize">${esc(w.prize)}</div><div class="ago">${new Date(w.created_at).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })}</div></div>
      <button class="btn btn-ghost btn-sm danger" data-act="delwinner">ลบ</button></div>`).join("");
  }

  // ---------- จับรางวัล ----------
  function buildPool() {
    const mode = $("input[name=drawMode]:checked").value;
    const exclude = $("#excludeWinners").checked;
    const won = new Set(winners.map((w) => w.player_id).filter(Boolean));
    const tickets = [];
    const eligible = players.filter((p) => p.status === "approved" && !(exclude && won.has(p.id)));
    for (const p of eligible) {
      const own = cards.filter((c) => c.player_id === p.id && !c.hidden);
      if (mode === "person") {
        tickets.push({ player: p, card: own.length ? own[randInt(own.length)] : null });
      } else {
        own.forEach((c) => tickets.push({ player: p, card: c }));
        if (CFG.FREE_ENTRY) tickets.push({ player: p, card: null });
      }
    }
    return { tickets, people: eligible.length };
  }
  function renderPool() {
    const { tickets, people } = buildPool();
    $("#poolInfo").innerHTML = `<div><b>${people}</b><span>คนมีสิทธิ์</span></div><div><b>${tickets.length}</b><span>สิทธิ์ทั้งหมด</span></div>`;
    $("#startDraw").disabled = tickets.length === 0;
  }
  function randInt(n) {
    const max = Math.floor(0x100000000 / n) * n, buf = new Uint32Array(1);
    do { crypto.getRandomValues(buf); } while (buf[0] >= max);
    return buf[0] % n;
  }
  const placeholder = (name) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff3d8b"/><stop offset="1" stop-color="#7b2cff"/></linearGradient></defs><rect width="300" height="400" rx="20" fill="url(#g)"/><text x="150" y="190" text-anchor="middle" font-family="Kanit,Arial" font-weight="700" font-size="34" fill="#fff">สิทธิ์ฟรี</text><text x="150" y="235" text-anchor="middle" font-family="Kanit,Arial" font-size="22" fill="#fff" opacity=".85">${esc(name).slice(0, 18)}</text></svg>`);
  const imgOf = (t) => (t.card ? t.card.imageUrl : placeholder(t.player.display_name));

  let current = null, drawing = false;
  async function runDraw() {
    const { tickets } = buildPool();
    if (!tickets.length || drawing) return;
    drawing = true;
    const prize = $("#drawPrize").value.trim() || CFG.PRIZE_TEXT;
    const stage = $("#stage");
    stage.hidden = false; stage.classList.remove("revealed");
    $("#stagePrize").textContent = prize;
    $("#stageActions").hidden = true;
    stopConfetti();
    if (stage.requestFullscreen && !document.fullscreenElement) stage.requestFullscreen().catch(() => {});

    const winner = tickets[randInt(tickets.length)];
    tickets.slice(0, 40).forEach((t) => { const i = new Image(); i.src = imgOf(t); }); // preload
    const img = $("#slotImg"), name = $("#stageName"), idEl = $("#stageId"), slot = $("#slotCard");
    const total = 7000, start = performance.now();
    let delay = 55;
    while (performance.now() - start < total) {
      const t = tickets[randInt(tickets.length)];
      img.src = imgOf(t); name.textContent = t.player.display_name; idEl.textContent = "@" + t.player.joypop_id;
      slot.classList.remove("flick"); void slot.offsetWidth; slot.classList.add("flick");
      const k = (performance.now() - start) / total;
      delay = 55 + Math.pow(k, 2.6) * 520;
      await new Promise((r) => setTimeout(r, delay));
    }
    img.src = imgOf(winner); name.textContent = winner.player.display_name; idEl.textContent = "@" + winner.player.joypop_id;
    stage.classList.add("revealed");
    startConfetti();
    current = { winner, prize };
    $("#stageActions").hidden = false;
    $("#saveWinner").disabled = false;
    drawing = false;
  }
  async function saveWinner() {
    if (!current) return;
    const { winner: w, prize } = current;
    $("#saveWinner").disabled = true;
    try {
      await api.adminAddWinner({ player_id: w.player.id, card_id: w.card ? w.card.id : null, joypop_id: w.player.joypop_id,
        display_name: w.player.display_name, prize, image_path: w.card ? w.card.image_path : null, imageUrl: w.card ? w.card.imageUrl : "" });
      toast("บันทึกผู้ชนะแล้ว ขึ้นหน้าเว็บแล้ว", "ok");
      current = null;
      winners = await api.winners();
      renderAll();
    } catch (err) { toast(errMsg(err), "err"); $("#saveWinner").disabled = false; }
  }
  function closeStage() {
    $("#stage").hidden = true; stopConfetti(); current = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  // ---------- confetti ----------
  let confettiRaf = 0;
  function startConfetti() {
    const cv = $("#confetti"), ctx = cv.getContext("2d");
    const resize = () => { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; };
    resize();
    const colors = ["#ff3d8b", "#ffd23f", "#38e1ff", "#3ddc97", "#b06bff", "#ffffff"];
    const parts = Array.from({ length: 260 }, () => ({
      x: Math.random() * cv.width, y: -Math.random() * cv.height * .6, w: 6 + Math.random() * 8, h: 10 + Math.random() * 10,
      vx: (Math.random() - .5) * 3, vy: 2 + Math.random() * 4, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: colors[(Math.random() * colors.length) | 0]
    }));
    const s = devicePixelRatio;
    const frame = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      for (const p of parts) {
        p.x += p.vx * s; p.y += p.vy * s; p.r += p.vr; p.vy += .03;
        if (p.y > cv.height + 20) { p.y = -20; p.x = Math.random() * cv.width; p.vy = 2 + Math.random() * 3; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
        ctx.fillRect(-p.w * s / 2, -p.h * s / 2, p.w * s, p.h * s * Math.abs(Math.cos(p.r * 2))); ctx.restore();
      }
      confettiRaf = requestAnimationFrame(frame);
    };
    cancelAnimationFrame(confettiRaf); frame();
  }
  function stopConfetti() { cancelAnimationFrame(confettiRaf); const cv = $("#confetti"); cv.getContext("2d").clearRect(0, 0, cv.width, cv.height); }

  // ---------- events ----------
  function setTab(name) {
    $$(".admin-tabs .tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
    $$(".tabpane").forEach((p) => (p.hidden = p.dataset.pane !== name));
    if (name === "draw") renderPool();
  }
  function init() {
    $("#loginForm").addEventListener("submit", onLogin);
    $("#logoutBtn").addEventListener("click", async () => { await api.adminLogout(); location.reload(); });
    $$(".admin-tabs .tab").forEach((t) => t.addEventListener("click", () => setTab(t.dataset.tab)));
    $("#playerSearch").addEventListener("input", renderPlayers);
    $("#playerFilter").addEventListener("change", renderPlayers);
    $("#cardSearch").addEventListener("input", renderCards);
    $("#cardFilter").addEventListener("change", renderCards);
    $("#exportBtn").addEventListener("click", exportCsv);
    $$("input[name=drawMode]").forEach((r) => r.addEventListener("change", renderPool));
    $("#excludeWinners").addEventListener("change", renderPool);
    $("#startDraw").addEventListener("click", runDraw);
    $("#redraw").addEventListener("click", runDraw);
    $("#saveWinner").addEventListener("click", saveWinner);
    $("#closeStage").addEventListener("click", closeStage);
    const rd = $("#resetDemo");
    if (rd) rd.addEventListener("click", () => { if (confirm("ล้างข้อมูลตัวอย่างทั้งหมด?")) { api.resetDemo(); location.reload(); } });

    document.addEventListener("click", (e) => {
      const z = e.target.closest("[data-zoom]");
      if (z) return lightbox(z.src, "");
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const holder = b.closest("[data-id]"), id = holder && holder.dataset.id, act = b.dataset.act;
      if (act === "approve") setStatus(id, "approved");
      else if (act === "reject") setStatus(id, "rejected");
      else if (act === "pin") resetPin(id);
      else if (act === "proof") {
        const p = players.find((x) => x.id === id);
        lightbox(p.followUrl, `แคปกดติดตาม · @${esc(p.joypop_id)} <a href="${esc(p.liveUrl)}" target="_blank" rel="noopener" style="color:var(--cyan)">เปิดแคปดูไลฟ์</a>`);
      }
      else if (act === "toggle" || act === "delete") cardAction(id, act);
      else if (act === "delwinner") {
        if (!confirm("ลบผู้ชนะรายการนี้ออกจากหน้าเว็บ?")) return;
        api.adminDeleteWinner(id).then(async () => { winners = await api.winners(); renderAll(); }).catch((err) => toast(errMsg(err), "err"));
      }
    });
    boot();
  }
  init();
})();
