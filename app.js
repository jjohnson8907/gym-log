"use strict";
/* Gym log PWA. Local-first: everything is saved on the phone immediately and synced to Supabase when signed in and online. */
const APP_VERSION = "1.0.0";
const SB_URL = "https://okhocsrqprjqgfbkcpdm.supabase.co";
const SB_KEY = "sb_publishable_KjeDm1_3abx_8bKCMoAdNQ_IdMGeOoE";
const KEY = "gymlog-pwa-v1";
const WEEK_GOAL = 3;

/* ---------- helpers ---------- */
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ymd = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const today = () => ymd(new Date());
const dShort = (s) => { const d = new Date(s + "T12:00:00"); return isNaN(d) ? s : d.toLocaleDateString(undefined, { month: "short", day: "numeric" }); };
const num = (v) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : null; };
const fmt = (n) => (n == null ? "–" : String(Math.round(n * 10) / 10));
const sign = (d) => (d > 0 ? "+" : d < 0 ? "−" : "") + fmt(Math.abs(d));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function mondayOf(dateStr) { const d = new Date(dateStr + "T12:00:00"); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ymd(d); }
function addDays(dateStr, n) { const d = new Date(dateStr + "T12:00:00"); d.setDate(d.getDate() + n); return ymd(d); }

/* ---------- state ---------- */
let S = { week: 1, unit: "lb", len: "in", mts: 0, logs: {}, body: {}, photos: {}, rem: { days: [1, 2, 3, 5, 6], min: 1050, on: false }, mode: "", dirty: [] };
let tab = "work", pg = 0;
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) { const o = JSON.parse(raw); if (o && typeof o === "object") S = Object.assign(S, o); } } catch (e) { /* storage unavailable */ }
  for (const k of ["logs", "body", "photos"]) if (!S[k] || typeof S[k] !== "object") S[k] = {};
  if (!Array.isArray(S.dirty)) S.dirty = [];
  S.week = Math.min(8, Math.max(1, parseInt(S.week) || 1));
}
let saveT = 0;
function persist() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* full or blocked */ } }, 200); }
function persistNow() { clearTimeout(saveT); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }

/* ---------- Supabase: auth + sync ---------- */
const sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "gymlog-auth", detectSessionInUrl: true } }) : null;
let user = null, syncState = "idle", flushT = 0, flushing = false;

function docFor(path) {
  const [col, k] = path.split("/");
  if (col === "logs") return S.logs[k];
  if (col === "body") return S.body[k];
  if (col === "photos") return S.photos[k];
  if (path === "meta/settings") return { week: S.week, unit: S.unit, len: S.len, ts: S.mts };
  return null;
}
function mark(path) {
  if (!S.dirty.includes(path)) S.dirty.push(path);
  persist();
  if (user) { clearTimeout(flushT); flushT = setTimeout(flush, 800); }
}
async function flush() {
  if (!user || !sb || flushing || !navigator.onLine) return;
  const paths = S.dirty.slice(); if (!paths.length) return;
  flushing = true; setSync("syncing");
  try {
    const rows = [];
    for (const p of paths) { const d = docFor(p); if (d) rows.push({ user_id: user.id, path: p, data: d, ts: d.ts || 0 }); }
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await sb.from("gym_docs").upsert(rows.slice(i, i + 200), { onConflict: "user_id,path" });
      if (error) throw error;
    }
    S.dirty = S.dirty.filter((p) => !paths.includes(p)); persistNow(); setSync("ok");
  } catch (e) { console.warn("sync failed", e); setSync("err"); }
  finally { flushing = false; if (S.dirty.length && syncState === "ok") flush(); }
}
async function pull() {
  if (!user || !sb || !navigator.onLine) return false;
  setSync("syncing");
  try {
    let from = 0, all = [];
    for (;;) {
      const { data, error } = await sb.from("gym_docs").select("path,data,ts").order("path").range(from, from + 999);
      if (error) throw error;
      all = all.concat(data || []); if (!data || data.length < 1000) break; from += 1000;
    }
    let changed = false; const seen = new Set();
    for (const r of all) {
      seen.add(r.path);
      const [col, k] = r.path.split("/");
      const loc = docFor(r.path), rts = r.ts || 0, lts = (loc && loc.ts) || 0;
      if (rts > lts) {
        changed = true;
        if (col === "logs") S.logs[k] = r.data; else if (col === "body") S.body[k] = r.data; else if (col === "photos") S.photos[k] = r.data;
        else if (r.path === "meta/settings") { S.week = Math.min(8, Math.max(1, parseInt(r.data.week) || 1)); S.unit = r.data.unit === "kg" ? "kg" : "lb"; S.len = r.data.len === "cm" ? "cm" : "in"; S.mts = rts; }
      } else if (lts > rts && !S.dirty.includes(r.path)) S.dirty.push(r.path);
    }
    for (const col of ["logs", "body", "photos"]) for (const k in S[col]) { const p = col + "/" + k; if (!seen.has(p) && !S.dirty.includes(p)) S.dirty.push(p); }
    if (S.mts && !seen.has("meta/settings") && !S.dirty.includes("meta/settings")) S.dirty.push("meta/settings");
    persistNow(); setSync("ok");
    if (changed) renderSafe();
    flush();
    return true;
  } catch (e) { console.warn("pull failed", e); setSync("err"); return false; }
}
function setSync(s) { syncState = s; renderAcct(); }

/* re-render without yanking a field the user is typing in */
let pendingRender = false;
function renderSafe() { const a = document.activeElement; if (a && /INPUT|SELECT/.test(a.tagName)) pendingRender = true; else renderAll(); }
document.addEventListener("focusout", () => { if (pendingRender) setTimeout(() => { const a = document.activeElement; if (!(a && /INPUT|SELECT/.test(a.tagName))) { pendingRender = false; renderAll(); } }, 60); });

/* ---------- plan helpers ---------- */
const wk = () => WEEKS[S.week - 1];
const lk = (w, wid) => "w" + w + "-" + wid;
const widOf = (k) => k.split("-")[1];
const weekOf = (k) => parseInt(k.slice(1));
const nameOf = (wid) => (WO[wid] ? WO[wid].name : CARDIO[wid]);
function getLog(k, create) { if (!S.logs[k] && create) S.logs[k] = { k, ts: 0, date: today(), ex: {} }; return S.logs[k]; }
function touch(k) { const l = S.logs[k]; l.ts = Date.now(); if (!l.date) l.date = today(); mark("logs/" + k); }
function hasData(l) {
  if (!l) return false;
  if (l.done || l.min || l.dist || (l.fin && (l.fin.m || l.fin.d))) return true;
  for (const id in l.ex || {}) for (const s of l.ex[id] || []) if (s && (s.r || s.w || s.d)) return true;
  return false;
}
function lastFor(wid, w) { for (let i = w - 1; i >= 1; i--) { const l = S.logs[lk(i, wid)]; if (hasData(l)) return { w: i, l }; } return null; }
const setsFor = (i, W) => (i < 3 ? W.sets : W.rest2);
const targetReps = (e, W) => (e.t === "time" ? W.hold : parseInt(e.reps || W.reps));
const topReps = (W) => { const m = String(W.reps).match(/\d+/g); return m ? parseInt(m[m.length - 1]) : 12; };
const lowReps = (W) => { const m = String(W.reps).match(/\d+/g); return m ? parseInt(m[0]) : 10; };
function findEx(id) { for (const w in WO) { const i = WO[w].ex.findIndex((x) => x.id === id); if (i >= 0) return { e: WO[w].ex[i], wid: w, i }; } return null; }
function upNextIdx() { const o = ORDER(S.week); const i = o.findIndex((w) => !(S.logs[lk(S.week, w)] || {}).done); return i; }

/* sessions for one exercise across all logs, oldest first */
function exSessions(exId, excludeKey) {
  const out = [];
  for (const k in S.logs) {
    if (k === excludeKey) continue;
    const l = S.logs[k]; const sets = (l.ex && l.ex[exId]) || [];
    const done = sets.filter((s) => s && num(s.r) != null);
    if (!done.length) continue;
    out.push({ k, date: l.date || "", week: weekOf(k), sets: done });
  }
  return out.sort((a, b) => (a.date === b.date ? a.week - b.week : a.date < b.date ? -1 : 1));
}
/* best value: weight for weighted exercises, reps/seconds otherwise */
function setVal(e, s) { return e.t === "w" ? num(s.w) : num(s.r); }
function bestOf(e, sessions) { let b = null, at = null; for (const ss of sessions) for (const s of ss.sets) { const v = setVal(e, s); if (v != null && (e.t !== "w" || num(s.r) > 0) && (b == null || v > b)) { b = v; at = ss; } } return { b, at }; }

/* add-weight tip from the last two sessions */
function weightTip(e, i, k) {
  if (e.t !== "w") return "";
  const W = wk(), top = topReps(W), low = lowReps(W);
  const ss = exSessions(e.id, k); if (!ss.length) return "";
  const last = ss[ss.length - 1], prev = ss[ss.length - 2];
  const wts = last.sets.map((s) => num(s.w)).filter((v) => v != null); if (!wts.length) return "";
  const lw = Math.max(...wts), u = S.unit + (e.unit ? " " + e.unit : "");
  if (last.sets.some((s) => num(s.r) < low)) return `<p class="tip down">Last time some sets fell short of ${low} reps. Consider one step lighter than ${fmt(lw)} ${esc(u)}.</p>`;
  const hit = (sess) => { const planned = setsFor(i, WEEKS[sess.week - 1] || W); return sess.sets.length >= planned && sess.sets.every((s) => num(s.r) >= top && num(s.w) != null); };
  if (prev && hit(last) && hit(prev)) return `<p class="tip">Ready to go up: you hit ${top} reps on every set twice in a row. Try one step above ${fmt(lw)} ${esc(u)}.</p>`;
  return "";
}

/* ---------- streaks ---------- */
function doneDates() { const out = []; for (const k in S.logs) { const l = S.logs[k]; if (l.done && l.date) out.push(l.date); } return out; }
function weekCounts() { const m = {}; for (const d of doneDates()) { const w = mondayOf(d); m[w] = (m[w] || 0) + 1; } return m; }
function streak() {
  const m = weekCounts(); let cur = mondayOf(today()), n = 0;
  if ((m[cur] || 0) >= WEEK_GOAL) n++;
  cur = addDays(cur, -7);
  while ((m[cur] || 0) >= WEEK_GOAL) { n++; cur = addDays(cur, -7); }
  return n;
}

/* ---------- workouts view ---------- */
function setTxt(e, s) {
  if (!s || !(s.r || s.w)) return null;
  if (e.t === "time") return s.r + " s";
  if (e.t === "bw") return s.r + " reps";
  return (s.r || "–") + " × " + (s.w === "" || s.w == null ? "–" : s.w) + " " + S.unit;
}
function isPR(e, k, s) {
  const v = setVal(e, s); if (v == null || (e.t === "w" && !(num(s.r) > 0))) return false;
  const { b } = bestOf(e, exSessions(e.id, k)); return b != null && v > b;
}
function checklist(list, arr, kind, k) {
  return `<div class="chk">${list.map((x, j) => `<button type="button" class="ck${arr && arr[j] ? " on" : ""}" data-ck="${kind}" data-k="${k}" data-j="${j}" aria-pressed="${arr && arr[j] ? "true" : "false"}"><i>✓</i><span><b>${esc(x.n)}</b><small>${esc(x.d)}</small></span></button>`).join("")}</div>`;
}
function exHTML(e, i, W, k, log, last) {
  const n = setsFor(i, W), isT = e.t === "time", one = e.t !== "w";
  const tgt = isT ? n + " × " + W.hold + " s" : n + " × " + (e.reps || W.reps);
  const cur = (log && log.ex && log.ex[e.id]) || [], prev = (last && last.l.ex && last.l.ex[e.id]) || [];
  const lastTxt = prev.map((s) => setTxt(e, s)).filter(Boolean).join(" · ");
  let rows = "";
  for (let j = 0; j < n; j++) {
    const s = cur[j] || {}, p = prev[j] || {};
    rows += `<div class="set${one ? " one" : ""}${s.d ? " d" : ""}" data-k="${k}" data-ex="${e.id}" data-i="${j}">
      <span class="sn">${j + 1}</span>
      <label class="f"><input data-f="r" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-label="${esc(e.n)} set ${j + 1} ${isT ? "seconds" : "reps"}" value="${esc(s.r ?? "")}" placeholder="${esc(p.r || targetReps(e, W))}"><span>${isT ? "sec" : "reps"}</span></label>
      ${one ? "" : `<label class="f"><input data-f="w" inputmode="decimal" autocomplete="off" aria-label="${esc(e.n)} set ${j + 1} weight" value="${esc(s.w ?? "")}" placeholder="${esc(p.w ?? "")}"><span>${e.unit ? S.unit + " " + e.unit : S.unit}</span></label>`}
      <button class="ok" type="button" aria-pressed="${s.d ? "true" : "false"}" aria-label="Set ${j + 1} done">✓</button>
      ${isPR(e, k, s) ? '<span class="prchip">PR</span>' : ""}
    </div>`;
  }
  return `<article class="ex" data-exid="${e.id}">
    <div class="ex-h"><span class="num">${i + 1}</span><div><h3>${esc(e.n)}</h3><p class="eq">${esc(e.eq)}</p></div><span class="tgt">${tgt}<small>rest ${W.rest} s</small></span></div>
    <p class="cue">${esc(e.cue)}</p>
    <button class="info" type="button" data-info="${e.id}">ⓘ How to do it + video</button>
    ${lastTxt ? `<p class="last">Last time (week ${last.w}): ${esc(lastTxt)}</p>` : ""}
    ${weightTip(e, i, k)}
    ${rows}
    <details><summary>Too hard? Easier option</summary><p>${esc(e.easy)}</p></details>
  </article>`;
}
function doneBtn(k, log) { return `<button class="big${log && log.done ? " done" : ""}" type="button" data-done="${k}">${log && log.done ? "Completed " + esc(dShort(log.date)) + " · tap to undo" : "Mark workout complete"}</button>`; }
function strengthHTML(wid) {
  const W = wk(), wo = WO[wid], k = lk(S.week, wid), log = S.logs[k] || {}, last = lastFor(wid, S.week);
  const fin = log.fin || {}, pf = (last && last.l.fin) || {};
  const wuDone = (log.wu || []).filter(Boolean).length, cdDone = (log.cd || []).filter(Boolean).length;
  return `<div class="pg-h"><h2>${wo.name}</h2><p>${wo.sub}. ${esc(W.eff)}</p></div>
    <article class="ex"><details${wuDone < WARMUP.length && !log.done ? " open" : ""}><summary>Warm-up, about 5 minutes (${wuDone}/${WARMUP.length})</summary>${checklist(WARMUP, log.wu, "wu", k)}</details></article>
    ${wo.ex.map((e, i) => exHTML(e, i, W, k, S.logs[k], last)).join("")}
    <article class="ex cardio">
      <div class="ex-h"><span class="num">♥</span><div><h3>Cardio to finish</h3><p class="eq">Any cardio machine, easy pace</p></div><span class="tgt">${W.fin} min</span></div>
      <div class="set one${fin.d ? " d" : ""}" data-k="${k}" data-fin="1">
        <span class="sn"></span>
        <label class="f"><input data-f="fin" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-label="Cardio minutes" value="${esc(fin.m ?? "")}" placeholder="${esc(pf.m || W.fin)}"><span>min</span></label>
        <button class="ok" type="button" aria-pressed="${fin.d ? "true" : "false"}" aria-label="Cardio done">✓</button>
      </div>
    </article>
    <article class="ex"><details${cdDone ? " open" : ""}><summary>Cool-down stretches (${cdDone}/${STRETCH.length})</summary>${checklist(STRETCH, log.cd, "cd", k)}</details></article>
    ${doneBtn(k, S.logs[k])}
    <p class="hint">Swipe sideways for the next workout.</p>`;
}
function cardioHTML(wid) {
  const W = wk(), c = wid === "C1" ? W.c1 : W.c2, k = lk(S.week, wid), log = S.logs[k] || {}, last = lastFor(wid, S.week), p = last ? last.l : {};
  const desc = c.rounds ? `5 min easy, then ${c.rounds} rounds of ${c.on} min brisk and ${c.off} min easy, then 5 min easy.`
    : `${c.min} minutes at a steady ${c.lvl} pace.` + (c.lvl === "easy" ? " You can hold a full conversation." : " You can talk in short sentences.");
  const lastTxt = last ? [p.mach, p.min ? p.min + " min" : "", p.dist ? p.dist + " distance" : "", p.lvl ? "level " + p.lvl : ""].filter(Boolean).join(" · ") : "";
  return `<div class="pg-h"><h2>${CARDIO[wid]}</h2><p>${c.rounds ? "Intervals" : "Steady cardio"}. Pick any machine you like.</p></div>
    <article class="ex cardio" data-k="${k}" data-cardio="1">
      <div class="ex-h"><span class="num">♥</span><div><h3>${c.rounds ? "Interval session" : "Steady session"}</h3><p class="eq">Treadmill, elliptical, bike or stair climber</p></div><span class="tgt">${c.min} min</span></div>
      <p class="cue">${desc} On the treadmill, add incline before speed.</p>
      ${lastTxt ? `<p class="last">Last time (week ${last.w}): ${esc(lastTxt)}</p>` : ""}
      <label><span class="lbl">Machine</span><span class="f"><select data-f="mach">${MACHINES.map((m) => `<option${(log.mach || p.mach || "Treadmill") === m ? " selected" : ""}>${m}</option>`).join("")}</select></span></label>
      <div class="grid2">
        <label><span class="lbl">Time</span><span class="f"><input data-f="min" inputmode="numeric" pattern="[0-9]*" autocomplete="off" value="${esc(log.min ?? "")}" placeholder="${c.min}"><span>min</span></span></label>
        <label><span class="lbl">Distance (optional)</span><span class="f"><input data-f="dist" inputmode="decimal" autocomplete="off" value="${esc(log.dist ?? "")}" placeholder="${esc(p.dist ?? "")}"><span>${S.unit === "kg" ? "km" : "mi"}</span></span></label>
      </div>
      <label><span class="lbl">Incline or resistance level (optional)</span><span class="f"><input data-f="lvl" inputmode="decimal" autocomplete="off" value="${esc(log.lvl ?? "")}" placeholder="${esc(p.lvl ?? "")}"><span>level</span></span></label>
      <details><summary>Too hard? Easier option</summary><p>Slow down or shorten the session and build back up next week. If a joint complains on one machine, switch to the bike or elliptical.</p></details>
    </article>
    ${doneBtn(k, S.logs[k])}
    <p class="hint">Swipe sideways for the next workout.</p>`;
}
function renderToday() {
  const o = ORDER(S.week), ni = upNextIdx(), wd = new Date().getDay(), planned = SCHED(S.week)[wd];
  const thisWeek = weekCounts()[mondayOf(today())] || 0, st = streak();
  const next = ni >= 0 ? nameOf(o[ni]) : null;
  const dayName = new Date().toLocaleDateString(undefined, { weekday: "long" });
  $("today").innerHTML = `<div><b>${next ? "Up next: " + esc(next) : "Week " + S.week + " complete"}</b>${esc(dayName)}: ${planned ? esc(nameOf(planned)) + " on the example schedule" : "a rest day on the example schedule"} · ${thisWeek} of ${WEEK_GOAL} sessions this week</div>
    <div class="streak">${st}<small>week streak</small></div>`;
  const allDone = ni < 0;
  $("weekDone").hidden = !(allDone && S.week < 8);
  if (allDone && S.week < 8) $("weekDone").innerHTML = `<div>Every session in week ${S.week} is done. Nice work.</div><button type="button" id="nextWeek">Start week ${S.week + 1}</button>`;
}
function renderWork() {
  const wids = ORDER(S.week);
  if (pg >= wids.length) pg = 0;
  $("pills").innerHTML = wids.map((w, i) => { const l = S.logs[lk(S.week, w)]; return `<button class="pill${i === pg ? " on" : ""}${l && l.done ? " done" : ""}" type="button" role="tab" data-pg="${i}">${nameOf(w)}</button>`; }).join("");
  $("pager").innerHTML = wids.map((w) => `<div class="page" data-wid="${w}">${WO[w] ? strengthHTML(w) : cardioHTML(w)}</div>`).join("");
  const p = $("pager"); p.scrollLeft = pg * p.clientWidth;
  renderToday();
}
function renderHead() {
  const W = wk();
  $("wkLabel").textContent = "Week " + S.week + " of 8";
  $("wkPrev").disabled = S.week <= 1; $("wkNext").disabled = S.week >= 8;
  $("wkSum").textContent = (W.sets !== W.rest2 ? "3 × 12 first three, then 2 × 12" : W.sets + " × " + W.reps) + " · " + W.short + " · rest " + W.rest + " s";
}
function setPills() { [...$("pills").children].forEach((b, i) => b.classList.toggle("on", i === pg)); }
function goPage(i, smooth) { const p = $("pager"), n = p.children.length; i = Math.max(0, Math.min(n - 1, i)); pg = i; setPills(); p.scrollTo({ left: i * p.clientWidth, behavior: smooth ? "smooth" : "auto" }); const b = $("pills").children[i]; if (b && b.scrollIntoView) b.scrollIntoView({ block: "nearest", inline: "center" }); }
function setWeek(w) {
  w = Math.max(1, Math.min(8, w)); if (w === S.week) return;
  const cur = ORDER(S.week)[pg]; S.week = w; S.mts = Date.now();
  const ni = ORDER(w).indexOf(cur); pg = ni < 0 ? 0 : ni;
  mark("meta/settings"); renderHead(); renderWork(); renderPlan();
}
function refreshPR(row) {
  const k = row.dataset.k, exId = row.dataset.ex; if (!exId) return;
  const f = findEx(exId), s = (((S.logs[k] || {}).ex || {})[exId] || [])[+row.dataset.i] || {};
  const has = row.querySelector(".prchip"), now = isPR(f.e, k, s);
  if (now && !has) { row.insertAdjacentHTML("beforeend", '<span class="prchip">PR</span>'); toast("New personal record: " + f.e.n); }
  else if (!now && has) has.remove();
}

$("pager").addEventListener("input", (e) => {
  const t = e.target, f = t.dataset.f; if (!f) return;
  const row = t.closest("[data-k]"); if (!row) return;
  const k = row.dataset.k, log = getLog(k, true);
  if (row.dataset.cardio) log[f] = t.value.trim();
  else if (row.dataset.fin) { log.fin = log.fin || {}; log.fin.m = t.value.trim(); }
  else {
    const ex = row.dataset.ex, i = +row.dataset.i; log.ex = log.ex || {};
    const arr = (log.ex[ex] = log.ex[ex] || []); for (let j = 0; j <= i; j++) arr[j] = arr[j] || {};
    arr[i][f] = t.value.trim();
  }
  touch(k);
});
$("pager").addEventListener("change", (e) => { const row = e.target.closest(".set[data-ex]"); if (row) refreshPR(row); });
$("pager").addEventListener("click", (e) => {
  const inf = e.target.closest("[data-info]"); if (inf) { openInfo(inf.dataset.info); return; }
  const ck = e.target.closest("[data-ck]");
  if (ck) {
    const k = ck.dataset.k, kind = ck.dataset.ck, j = +ck.dataset.j, log = getLog(k, true);
    const arr = (log[kind] = log[kind] || []); arr[j] = !arr[j];
    ck.classList.toggle("on", arr[j]); ck.setAttribute("aria-pressed", arr[j] ? "true" : "false");
    const sum = ck.closest("details").querySelector("summary"), tot = kind === "wu" ? WARMUP.length : STRETCH.length;
    sum.textContent = sum.textContent.replace(/\(\d+\/\d+\)/, "(" + arr.filter(Boolean).length + "/" + tot + ")");
    touch(k); return;
  }
  const db_ = e.target.closest("[data-done]");
  if (db_) {
    const k = db_.dataset.done, log = getLog(k, true); log.done = !log.done; if (log.done) log.date = today(); touch(k);
    db_.outerHTML = doneBtn(k, log);
    const i = ORDER(S.week).indexOf(widOf(k)), b = $("pills").children[i]; if (b) b.classList.toggle("done", !!log.done);
    renderToday(); renderPlan();
    if (log.done) { const st = streak(); toast(st > 0 && (weekCounts()[mondayOf(today())] || 0) === WEEK_GOAL ? `Weekly goal hit. Streak: ${st} week${st > 1 ? "s" : ""}.` : "Workout saved. Nice work."); }
    return;
  }
  const ok = e.target.closest(".ok"); if (!ok) return;
  const row = ok.closest("[data-k]"), k = row.dataset.k, log = getLog(k, true), W = wk();
  let on;
  if (row.dataset.fin) {
    log.fin = log.fin || {}; on = log.fin.d = !log.fin.d;
    const inp = row.querySelector("input"); if (on && !log.fin.m) { log.fin.m = inp.placeholder || String(W.fin); inp.value = log.fin.m; }
  } else {
    const ex = row.dataset.ex, i = +row.dataset.i, e_ = findEx(ex).e;
    log.ex = log.ex || {}; const arr = (log.ex[ex] = log.ex[ex] || []); for (let j = 0; j <= i; j++) arr[j] = arr[j] || {};
    const s = arr[i]; on = s.d = !s.d;
    if (on) {
      const ri = row.querySelector('[data-f="r"]'), wi = row.querySelector('[data-f="w"]');
      if (!s.r) { s.r = ri.placeholder || String(targetReps(e_, W)); ri.value = s.r; }
      if (wi && (s.w == null || s.w === "")) { const pv = i > 0 && arr[i - 1] && arr[i - 1].w; s.w = pv || wi.placeholder || ""; wi.value = s.w; }
      startRest(W.rest);
    }
  }
  row.classList.toggle("d", on); ok.setAttribute("aria-pressed", on ? "true" : "false"); touch(k);
  if (row.dataset.ex) refreshPR(row);
});
document.addEventListener("click", (e) => { if (e.target.id === "nextWeek") { setWeek(S.week + 1); pg = 0; goPage(0); } });
let scT = 0;
$("pager").addEventListener("scroll", () => { cancelAnimationFrame(scT); scT = requestAnimationFrame(() => { const p = $("pager"); if (!p.clientWidth) return; const i = Math.round(p.scrollLeft / p.clientWidth); if (i !== pg) { pg = i; setPills(); const b = $("pills").children[i]; if (b && b.scrollIntoView) b.scrollIntoView({ block: "nearest", inline: "center" }); } }); }, { passive: true });
$("pills").addEventListener("click", (e) => { const b = e.target.closest("[data-pg]"); if (b) goPage(+b.dataset.pg, true); });
document.addEventListener("keydown", (e) => { if (tab !== "work" || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if (e.key === "ArrowRight") goPage(pg + 1, true); if (e.key === "ArrowLeft") goPage(pg - 1, true); });
$("wkPrev").onclick = () => setWeek(S.week - 1); $("wkNext").onclick = () => setWeek(S.week + 1);
addEventListener("resize", () => { const p = $("pager"); p.scrollLeft = pg * p.clientWidth; });

/* rest timer */
let restEnd = 0, restI = 0;
function startRest(sec) { restEnd = Date.now() + sec * 1000; $("rest").hidden = false; clearInterval(restI); tick(); restI = setInterval(tick, 250); }
function tick() {
  const left = Math.ceil((restEnd - Date.now()) / 1000), el = $("rest");
  el.classList.toggle("go", left <= 0);
  if (left <= 0) { el.textContent = "Go: next set"; if (left === 0 && navigator.vibrate) navigator.vibrate(200); if (left < -4) stopRest(); return; }
  el.textContent = "Rest " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + "  ✕";
}
function stopRest() { clearInterval(restI); $("rest").hidden = true; }
$("rest").onclick = stopRest;
let toastT = 0;
function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 2600); }

/* exercise info sheet */
function openSheet(title, sub, html) { $("shT").textContent = title; $("shE").textContent = sub; $("shB").innerHTML = html; $("sheetBg").hidden = false; $("shX").focus(); }
function openInfo(id) {
  const f = findEx(id), i = INFO[id]; if (!f || !i) return; const e = f.e;
  const q = "https://www.youtube.com/results?search_query=" + encodeURIComponent(e.n + " proper form");
  openSheet(e.n, e.eq, `<dl>
    <div><dt>Target muscles</dt><dd>${esc(i.m)}</dd></div>
    <div><dt>Setup</dt><dd>${esc(i.s)}</dd></div>
    <div><dt>Form cues</dt><dd>${esc(e.cue)}</dd></div>
    <div><dt>Common mistakes</dt><dd>${esc(i.x)}</dd></div>
    <div><dt>Easier option</dt><dd>${esc(e.easy)}</dd></div></dl>
    ${i.v ? `<a class="vid" href="${esc(i.v.u)}" target="_blank" rel="noopener"><span>▶ Watch the demonstration</span><small>Direct link</small></a><p class="vnote">${esc(i.v.src)}.</p>`
          : `<a class="vid" href="${q}" target="_blank" rel="noopener"><span>▶ Find a demonstration video</span><small>Search link</small></a><p class="vnote">Opens a YouTube search for "${esc(e.n)} proper form". No single video was confirmed for this one.</p>`}`);
}
function closeSheet() { $("sheetBg").hidden = true; }
$("shX").onclick = closeSheet;
$("sheetBg").addEventListener("click", (e) => { if (e.target.id === "sheetBg") closeSheet(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

/* ---------- charts ---------- */
function lineChart(pts, unit, emptyMsg) {
  if (!pts.length) return `<p style="margin:0;color:var(--mute);font-size:14px">${esc(emptyMsg)}</p>`;
  const Wd = 340, H = 180, L = 40, R = 16, T = 18, B = 26;
  const ts = pts.map((p) => new Date(p.date + "T12:00:00").getTime()), ys = pts.map((p) => p.y);
  let lo = Math.min(...ys), hi = Math.max(...ys); if (hi - lo < 1) { lo -= 1; hi += 1; } else { const pad = (hi - lo) * 0.12; lo -= pad; hi += pad; }
  const t0 = ts[0], t1 = ts[ts.length - 1];
  const x = (t) => (t1 === t0 ? (L + Wd - R) / 2 : L + ((t - t0) / (t1 - t0)) * (Wd - L - R)), y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  let g = ""; for (let i = 0; i < 3; i++) { const v = lo + ((hi - lo) * i) / 2, yy = y(v); g += `<line x1="${L}" x2="${Wd - R}" y1="${yy}" y2="${yy}" stroke="var(--line)" stroke-width="1"/><text x="${L - 6}" y="${yy + 4}" text-anchor="end">${fmt(v)}</text>`; }
  const xy = pts.map((p, i) => [x(ts[i]), y(p.y)]), line = xy.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
  const area = `${xy[0][0].toFixed(1)},${H - B} ${line} ${xy[xy.length - 1][0].toFixed(1)},${H - B}`;
  const e = xy[xy.length - 1], lab = fmt(pts[pts.length - 1].y) + " " + esc(unit);
  return `<svg viewBox="0 0 ${Wd} ${H}" role="img" aria-label="Chart from ${esc(dShort(pts[0].date))} to ${esc(dShort(pts[pts.length - 1].date))}">${g}
    ${pts.length > 1 ? `<polygon points="${area}" fill="var(--accent)" opacity=".12"/><polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` : ""}
    ${xy.slice(0, -1).map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="var(--card)" stroke="var(--accent)" stroke-width="2"/>`).join("")}
    <circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="5.5" fill="var(--accent)"/>
    <text x="${Math.min(e[0], Wd - R)}" y="${Math.max(12, e[1] - 10)}" text-anchor="end" style="font-weight:600;fill:var(--ink)">${lab}</text>
    <text x="${L}" y="${H - 7}">${esc(dShort(pts[0].date))}</text>${pts.length > 1 ? `<text x="${Wd - R}" y="${H - 7}" text-anchor="end">${esc(dShort(pts[pts.length - 1].date))}</text>` : ""}</svg>
    ${pts.length === 1 ? `<p style="margin:0;color:var(--mute);font-size:13px">One entry so far. The trend line appears after the next one.</p>` : ""}`;
}
function barChart(bars, goal) {
  const Wd = 340, H = 160, L = 26, R = 8, T = 14, B = 24, n = bars.length, max = Math.max(goal || 0, ...bars.map((b) => b.v), 1);
  const bw = (Wd - L - R) / n, y = (v) => T + (1 - v / max) * (H - T - B);
  let s = `<svg viewBox="0 0 ${Wd} ${H}" role="img" aria-label="Bar chart">`;
  for (const v of [0, Math.round(max / 2), max]) s += `<line x1="${L}" x2="${Wd - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 5}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  if (goal) s += `<line x1="${L}" x2="${Wd - R}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--done)" stroke-dasharray="4 4" stroke-width="1.5"/>`;
  bars.forEach((b, i) => {
    const x0 = L + i * bw + bw * 0.18, w = bw * 0.64, yy = y(b.v);
    s += `<rect x="${x0.toFixed(1)}" y="${yy.toFixed(1)}" width="${w.toFixed(1)}" height="${(H - B - yy).toFixed(1)}" rx="3" fill="${b.cur ? "var(--accent)" : goal && b.v >= goal ? "var(--done)" : "var(--line)"}"/>`;
    if (b.v) s += `<text x="${(x0 + w / 2).toFixed(1)}" y="${(yy - 3).toFixed(1)}" text-anchor="middle" style="fill:var(--ink);font-weight:600">${b.v}</text>`;
    s += `<text x="${(x0 + w / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle">${esc(b.l)}</text>`;
  });
  return s + "</svg>";
}

/* ---------- progress view ---------- */
function allExercises() { const out = []; for (const w of ["A", "B", "C"]) for (const e of WO[w].ex) out.push({ e, wid: w }); return out; }
function renderProg() {
  const m = weekCounts(), cur = mondayOf(today()), weeks = [];
  for (let i = 7; i >= 0; i--) { const w = addDays(cur, -7 * i); weeks.push({ l: dShort(w).replace(/\s.*/, "") + " " + new Date(w + "T12:00:00").getDate(), v: m[w] || 0, cur: i === 0 }); }
  $("pStreak").textContent = streak();
  $("pWeek").textContent = (m[cur] || 0) + "/" + WEEK_GOAL;
  $("pTotal").textContent = doneDates().length;
  $("cWeeks").innerHTML = barChart(weeks, WEEK_GOAL) + `<p style="margin:6px 0 0;color:var(--mute);font-size:13px">Dashed line: weekly goal of ${WEEK_GOAL} sessions. Weeks run Monday to Sunday.</p>`;
  // exercise picker
  const sel = $("exPick"), prevVal = sel.value;
  if (!sel.options.length) sel.innerHTML = allExercises().map(({ e, wid }) => `<option value="${e.id}">${esc(e.n)} (${WO[wid].name.slice(-1)})</option>`).join("");
  if (prevVal) sel.value = prevVal;
  renderExChart();
  // PR table
  let rows = "", prCount = 0;
  for (const { e } of allExercises()) {
    const { b, at } = bestOf(e, exSessions(e.id)); if (b == null) continue; prCount++;
    const u = e.t === "w" ? S.unit + (e.unit ? " " + e.unit : "") : e.t === "time" ? "s" : "reps";
    rows += `<tr><td>${esc(e.n)}</td><td>${fmt(b)} ${esc(u)}</td><td>${esc(dShort(at.date))}</td></tr>`;
  }
  $("pPRs").textContent = prCount;
  $("prList").innerHTML = rows ? `<table><thead><tr><th>Exercise</th><th>Best</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table>` : `<p style="margin:0;color:var(--mute);font-size:14px">Your best lift for each exercise shows here once you log sets.</p>`;
  // cardio minutes per week
  const cm = {};
  for (const k in S.logs) {
    const l = S.logs[k]; if (!l.date) continue; const w = mondayOf(l.date);
    const mins = (num(l.min) || 0) + (num(l.fin && l.fin.m) || 0);
    if (mins) cm[w] = (cm[w] || 0) + mins;
  }
  $("cCardio").innerHTML = barChart(weeks.map((b, i) => ({ l: b.l, v: Math.round(cm[addDays(cur, -7 * (7 - i))] || 0), cur: b.cur })), 0);
}
function renderExChart() {
  const id = $("exPick").value || "legpress", f = findEx(id); if (!f) return;
  const e = f.e, ss = exSessions(id);
  const pts = ss.map((s) => { let v = null; for (const x of s.sets) { const y = setVal(e, x); if (y != null && (v == null || y > v)) v = y; } return v == null ? null : { date: s.date, y: v }; }).filter(Boolean);
  const u = e.t === "w" ? S.unit : e.t === "time" ? "s" : "reps";
  $("cEx").innerHTML = lineChart(pts, u, "No sets logged for this exercise yet.") + `<p style="margin:6px 0 0;color:var(--mute);font-size:13px">${e.t === "w" ? "Heaviest weight used each session." : e.t === "time" ? "Longest hold each session." : "Most reps in a set each session."}</p>`;
}
$("exPick").addEventListener("change", renderExChart);

/* ---------- body view ---------- */
const BF = [["w", "Weight", "bW"], ["waist", "Waist", "bWaist"], ["chest", "Chest", "bChest"], ["hips", "Hips", "bHips"], ["arms", "Arm", "bArms"], ["thighs", "Thigh", "bThighs"]];
const entries = () => Object.values(S.body).filter((e) => e && !e.del && e.date).sort((a, b) => (a.date < b.date ? -1 : 1));
function renderBody() {
  const es = entries(), wp = es.filter((e) => e.w != null);
  document.querySelectorAll(".uW").forEach((n) => (n.textContent = S.unit)); document.querySelectorAll(".uL").forEach((n) => (n.textContent = S.len));
  $("chart").innerHTML = lineChart(wp.map((e) => ({ date: e.date, y: e.w })), S.unit, "No weight entries yet. Add one below and your trend appears here.");
  if (wp.length) {
    const a = wp[0], b = wp[wp.length - 1];
    $("tNow").textContent = fmt(b.w) + " " + S.unit; $("tNowL").textContent = "Latest weight, " + dShort(b.date);
    $("tChg").textContent = wp.length > 1 ? sign(b.w - a.w) + " " + S.unit : "–"; $("tChgL").textContent = "Change since " + dShort(a.date);
  } else { $("tNow").textContent = "–"; $("tChg").textContent = "–"; $("tNowL").textContent = "Latest weight"; $("tChgL").textContent = "Change since first entry"; }
  let rows = "";
  for (const [f, label] of BF) {
    const v = es.filter((e) => e[f] != null); if (!v.length) continue; const a = v[0], b = v[v.length - 1], u = f === "w" ? S.unit : S.len;
    rows += `<tr><td>${label}</td><td>${fmt(a[f])}</td><td>${fmt(b[f])}</td><td><b>${v.length > 1 ? sign(b[f] - a[f]) + " " + esc(u) : "–"}</b></td></tr>`;
  }
  $("bChg").innerHTML = rows ? `<table><thead><tr><th>Measure</th><th>First</th><th>Latest</th><th>Change</th></tr></thead><tbody>${rows}</tbody></table>` : `<p style="margin:0;color:var(--mute);font-size:14px">Your first and latest numbers will be compared here.</p>`;
  $("bHist").innerHTML = es.length ? es.slice().reverse().map((e) => {
    const parts = BF.slice(1).filter(([f]) => e[f] != null).map(([f, l]) => l.toLowerCase() + " " + fmt(e[f]));
    return `<div class="hrow"><div><b>${esc(dShort(e.date))}</b>${e.w != null ? " · " + fmt(e.w) + " " + esc(S.unit) : ""}<small>${esc(parts.join(" · "))}${parts.length ? " " + esc(S.len) : ""}</small></div><button class="del" type="button" data-del="${esc(e.date)}">Delete</button></div>`;
  }).join("") : `<p style="margin:0;color:var(--mute);font-size:14px">No entries yet.</p>`;
  renderPhotos();
}
function fillForm() { const e = S.body[$("bDate").value]; for (const [f, , id] of BF) $(id).value = e && !e.del && e[f] != null ? e[f] : ""; }
$("bDate").addEventListener("change", fillForm);
$("bform").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const date = $("bDate").value || today(), e = { date, ts: Date.now() }; let any = false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { $("bMsg").textContent = "Pick a date first."; return; }
  for (const [f, , id] of BF) { const v = num($(id).value); e[f] = v != null && v > 0 ? v : null; if (e[f] != null) any = true; }
  if (!any) { $("bMsg").textContent = "Enter at least one number, then save."; return; }
  S.body[date] = e; mark("body/" + date); renderBody();
  $("bMsg").textContent = "Saved for " + dShort(date) + "."; setTimeout(() => { $("bMsg").textContent = ""; }, 3000);
});
$("bHist").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-del]"); if (!b) return;
  if (b.dataset.arm) { const d = b.dataset.del; S.body[d] = { date: d, del: true, ts: Date.now() }; mark("body/" + d); renderBody(); fillForm(); }
  else { b.dataset.arm = "1"; b.textContent = "Tap again to delete"; setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.textContent = "Delete"; } }, 3000); }
});

/* ---------- progress photos (Supabase Storage, private bucket) ---------- */
const urlCache = {};
const photoList = () => Object.values(S.photos).filter((p) => p && !p.del && p.path).sort((a, b) => (a.date === b.date ? a.ts - b.ts : a.date < b.date ? -1 : 1));
async function signedUrls(paths) {
  const need = paths.filter((p) => !urlCache[p] || urlCache[p].exp < Date.now());
  if (need.length && user && navigator.onLine) {
    const { data } = await sb.storage.from("gym-photos").createSignedUrls(need, 3600);
    for (const d of data || []) if (d.signedUrl) urlCache[d.path] = { u: d.signedUrl, exp: Date.now() + 3300 * 1000 };
  }
  return paths.map((p) => (urlCache[p] ? urlCache[p].u : ""));
}
let photoRenderN = 0;
async function renderPhotos() {
  const n = ++photoRenderN, list = photoList();
  $("phAdd").hidden = !user;
  if (!user) { $("phGrid").innerHTML = ""; $("phCmp").innerHTML = `<p style="margin:0;color:var(--mute);font-size:14px">Sign in (Plan tab, Account) to keep progress photos. They're stored privately in your account.</p>`; return; }
  if (!list.length) { $("phGrid").innerHTML = ""; $("phCmp").innerHTML = `<p style="margin:0;color:var(--mute);font-size:14px">No photos yet. Add one now and another every few weeks to compare.</p>`; return; }
  const urls = await signedUrls(list.map((p) => p.path)); if (n !== photoRenderN) return;
  const first = list[0], last = list[list.length - 1];
  $("phCmp").innerHTML = list.length > 1 ? `<div class="cmp"><figure><img src="${esc(urls[0])}" alt="First photo, ${esc(dShort(first.date))}"><figcaption>First · ${esc(dShort(first.date))}</figcaption></figure><figure><img src="${esc(urls[urls.length - 1])}" alt="Latest photo, ${esc(dShort(last.date))}"><figcaption>Latest · ${esc(dShort(last.date))}</figcaption></figure></div>` : "";
  $("phGrid").innerHTML = list.slice().reverse().map((p, i) => `<button type="button" class="ph" data-ph="${esc(p.id)}"><img src="${esc(urls[list.length - 1 - i])}" alt="Progress photo ${esc(dShort(p.date))}" loading="lazy"><span>${esc(dShort(p.date))}</span></button>`).join("");
}
async function resizeImage(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  let src = bmp, w, h;
  if (!src) { src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); }); }
  w = src.width; h = src.height; const sc = Math.min(1, 1400 / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * sc); c.height = Math.round(h * sc);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return await new Promise((res) => c.toBlob(res, "image/jpeg", 0.82));
}
$("phFile").addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0]; e.target.value = ""; if (!file) return;
  if (!user) { $("phMsg").textContent = "Sign in first to save photos."; return; }
  if (!navigator.onLine) { $("phMsg").textContent = "You're offline. Add the photo when you have a connection."; return; }
  $("phMsg").className = "msg"; $("phMsg").textContent = "Uploading…";
  try {
    const blob = await resizeImage(file), id = uid(), path = user.id + "/" + id + ".jpg";
    const { error } = await sb.storage.from("gym-photos").upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) throw error;
    S.photos[id] = { id, path, date: today(), ts: Date.now() }; mark("photos/" + id);
    $("phMsg").textContent = "Photo saved."; setTimeout(() => { $("phMsg").textContent = ""; }, 2500);
    renderPhotos();
  } catch (err) { $("phMsg").className = "msg err"; $("phMsg").textContent = "Couldn't upload the photo. Check your connection and try again."; console.warn(err); }
});
$("phGrid").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-ph]"); if (!b) return; const p = S.photos[b.dataset.ph]; if (!p) return;
  const [u] = await signedUrls([p.path]);
  openSheet("Progress photo", dShort(p.date), `<img class="full" src="${esc(u)}" alt="Progress photo ${esc(dShort(p.date))}"><button class="big ghost" type="button" id="phDel" data-id="${esc(p.id)}" style="margin-top:12px">Delete this photo</button>`);
});
$("shB").addEventListener("click", async (e) => {
  const b = e.target.closest("#phDel"); if (!b) return;
  if (!b.dataset.arm) { b.dataset.arm = "1"; b.textContent = "Tap again to delete permanently"; return; }
  const p = S.photos[b.dataset.id]; if (!p) return;
  try { await sb.storage.from("gym-photos").remove([p.path]); } catch (err) { console.warn(err); }
  S.photos[p.id] = { id: p.id, del: true, date: p.date, ts: Date.now() }; mark("photos/" + p.id); closeSheet(); renderPhotos();
});

/* ---------- plan view ---------- */
function renderPlan() {
  const days = [["Mon", 1], ["Tue", 2], ["Wed", 3], ["Thu", 4], ["Fri", 5], ["Sat", 6], ["Sun", 0]], sc = SCHED(S.week);
  $("schedH").textContent = "Week " + S.week + " schedule";
  $("sched").innerHTML = days.map(([d, n]) => { const w = sc[n], l = w && S.logs[lk(S.week, w)]; return `<div class="day"><span>${d}</span><span>${w ? nameOf(w) + (l && l.done ? " ✓" : "") : "Rest or easy walk"}</span></div>`; }).join("")
    + `<p style="color:var(--mute);font-size:13px;margin-top:8px">Days are examples. Move them, but keep a day between strength workouts.</p>`;
  $("prog").innerHTML = `<table><thead><tr><th>Wk</th><th>Strength</th><th>Sets × reps</th><th>Rest</th><th>Cardio</th><th>After</th></tr></thead><tbody>`
    + WEEKS.map((w, i) => `<tr data-w="${i + 1}" class="${i + 1 === S.week ? "cur" : ""}"><td>${i + 1}</td><td>${w.days.join(", ")}</td><td>${w.sets !== w.rest2 ? "3/2" : w.sets} × ${w.reps}</td><td>${w.rest} s</td><td>${w.c1.min} min${w.c2.rounds ? " + " + w.c2.rounds + " intervals" : " × 2"}</td><td>${w.fin} min</td></tr>`).join("") + `</tbody></table>`;
  [...$("segW").children].forEach((b) => b.classList.toggle("on", b.dataset.v === S.unit));
  [...$("segL").children].forEach((b) => b.classList.toggle("on", b.dataset.v === S.len));
  renderRem(); renderAcct();
}
$("prog").addEventListener("click", (e) => { const r = e.target.closest("[data-w]"); if (r) setWeek(+r.dataset.w); });
$("segW").addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (!b) return; S.unit = b.dataset.v; S.mts = Date.now(); mark("meta/settings"); renderAll(); });
$("segL").addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (!b) return; S.len = b.dataset.v; S.mts = Date.now(); mark("meta/settings"); renderAll(); });

/* ---------- reminders (Web Push via Supabase) ---------- */
const DAYN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const timeLabel = (m) => { const d = new Date(2000, 0, 1, Math.floor(m / 60), m % 60); return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };
function renderRem() {
  const el = $("rem"), r = S.rem; let html = "";
  const pushOK = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!isStandalone()) html = `<p>Reminders work once the app is on your Home Screen. Add it (steps below), open it from the Home Screen icon, then come back here.</p>
    <ol><li>Open this page in Safari.</li><li>Tap Share, then Add to Home Screen.</li><li>Tap Add, then open Gym log from your Home Screen.</li></ol>`;
  else if (!pushOK) html = `<p>This device doesn't support notifications for web apps. iPhone needs iOS 16.4 or later.</p>`;
  else if (!user) html = `<p>Sign in (Account, below) to turn on reminders.</p>`;
  else {
    const perm = Notification.permission;
    html = `<p>${r.on && perm === "granted" ? `On: ${esc(r.days.map((d) => DAYN[d]).join(", "))} at ${esc(timeLabel(r.min))}. Each reminder names your next workout.` : "Pick your training days and a time, then turn reminders on."}</p>
      <div class="chips" id="remDays">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="chip${r.days.includes(d) ? " on" : ""}" data-d="${d}" aria-pressed="${r.days.includes(d)}">${DAYN[d]}</button>`).join("")}</div>
      <label><span class="lbl">Time</span><span class="f"><select id="remTime">${Array.from({ length: 72 }, (_, i) => 300 + i * 15).map((m) => `<option value="${m}"${m === r.min ? " selected" : ""}>${esc(timeLabel(m))}</option>`).join("")}</select></span></label>
      <div class="btnrow"><button class="big" type="button" id="remOn">${r.on ? "Save changes" : "Turn on reminders"}</button>${r.on ? `<button class="big ghost" type="button" id="remTest">Send a test</button><button class="big ghost" type="button" id="remOff">Turn off</button>` : ""}</div>
      ${perm === "denied" ? `<p class="msg err">Notifications are blocked. Turn them on in Settings, Notifications, Gym log.</p>` : ""}
      <p class="msg" id="remMsg" role="status"></p>`;
  }
  el.innerHTML = html;
}
function b64ToU8(b) { const p = "=".repeat((4 - (b.length % 4)) % 4), s = atob((b + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...s].map((c) => c.charCodeAt(0))); }
async function remSave() {
  const msg = (t, err) => { const m = $("remMsg"); if (m) { m.textContent = t; m.className = "msg" + (err ? " err" : ""); } };
  try {
    if (!S.rem.days.length) return msg("Pick at least one day.", true);
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return msg("Notifications weren't allowed. You can allow them in Settings, Notifications, Gym log.", true);
    msg("Setting up…");
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { data, error } = await sb.functions.invoke("gym-push", { body: { action: "key" } }); if (error) throw error;
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(data.publicKey) });
    }
    const j = sub.toJSON();
    const { error } = await sb.from("gym_push_subs").upsert({ endpoint: j.endpoint, user_id: user.id, sub: j, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Chicago", days: S.rem.days, minute_of_day: S.rem.min, enabled: true }, { onConflict: "endpoint" });
    if (error) throw error;
    S.rem.on = true; persistNow(); renderRem(); msg("Reminders are on.");
  } catch (e) { console.warn(e); msg("Couldn't turn on reminders. Check your connection and try again.", true); }
}
async function remOff() {
  try {
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    if (sub) { await sb.from("gym_push_subs").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); }
  } catch (e) { console.warn(e); }
  S.rem.on = false; persistNow(); renderRem();
}
$("rem").addEventListener("click", async (e) => {
  const d = e.target.closest("[data-d]");
  if (d) { const n = +d.dataset.d, i = S.rem.days.indexOf(n); if (i >= 0) S.rem.days.splice(i, 1); else S.rem.days.push(n); S.rem.days.sort(); d.classList.toggle("on"); d.setAttribute("aria-pressed", S.rem.days.includes(n)); persist(); return; }
  if (e.target.id === "remOn") remSave();
  if (e.target.id === "remOff") remOff();
  if (e.target.id === "remTest") {
    const m = $("remMsg"); m.className = "msg"; m.textContent = "Sending…";
    const { data, error } = await sb.functions.invoke("gym-push", { body: { action: "test" } });
    m.textContent = error ? "Couldn't send the test. Try turning reminders off and on again." : data.sent ? "Test sent. It should arrive in a few seconds." : "The test didn't go through. Try turning reminders off and on again.";
    if (error || !data.sent) m.className = "msg err";
  }
});
$("rem").addEventListener("change", (e) => { if (e.target.id === "remTime") { S.rem.min = +e.target.value; persist(); } });

/* ---------- backup and export ---------- */
async function shareOrDownload(name, text, type) {
  const file = new File([text], name, { type });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return "shared"; } } catch (e) { if (e && e.name === "AbortError") return "cancelled"; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); return "downloaded";
}
$("expJson").onclick = async () => {
  const data = { app: "gym-log", version: 1, exported_at: new Date().toISOString(), settings: { week: S.week, unit: S.unit, len: S.len, ts: S.mts }, logs: S.logs, body: S.body, photos: S.photos };
  const r = await shareOrDownload("gym-log-backup-" + today() + ".json", JSON.stringify(data, null, 1), "application/json");
  $("expMsg").textContent = r === "cancelled" ? "" : "Backup ready. Save it to Files or iCloud Drive to keep it safe.";
};
$("expCsv").onclick = async () => {
  const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const lines = [["date", "week", "workout", "exercise", "set", "reps_or_seconds", "weight", "unit"].join(",")];
  for (const k of Object.keys(S.logs).sort()) {
    const l = S.logs[k], wid = widOf(k);
    if (WO[wid]) for (const e of WO[wid].ex) ((l.ex || {})[e.id] || []).forEach((s, i) => { if (s && (s.r || s.w)) lines.push([l.date, weekOf(k), WO[wid].name, e.n, i + 1, s.r || "", s.w || "", e.t === "w" ? S.unit : ""].map(q).join(",")); });
    else if (l.min || l.dist) lines.push([l.date, weekOf(k), CARDIO[wid], l.mach || "", "", l.min || "", "", "min"].map(q).join(","));
  }
  const r = await shareOrDownload("gym-log-sets-" + today() + ".csv", lines.join("\n"), "text/csv");
  $("expMsg").textContent = r === "cancelled" ? "" : "Exported " + (lines.length - 1) + " rows.";
};
$("impFile").addEventListener("change", async (e) => {
  const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); if (!d || d.app !== "gym-log") throw new Error("not a gym log backup");
    let n = 0;
    for (const col of ["logs", "body", "photos"]) for (const k in d[col] || {}) { const v = d[col][k], cur = S[col][k]; if (v && (!cur || (v.ts || 0) > (cur.ts || 0))) { S[col][k] = v; mark(col + "/" + k); n++; } }
    if (d.settings && (d.settings.ts || 0) > (S.mts || 0)) { S.week = d.settings.week || S.week; S.unit = d.settings.unit || S.unit; S.len = d.settings.len || S.len; S.mts = d.settings.ts; mark("meta/settings"); }
    persistNow(); renderAll(); $("expMsg").textContent = "Restored " + n + " entries from the backup.";
  } catch (err) { $("expMsg").className = "msg err"; $("expMsg").textContent = "That file isn't a Gym log backup."; }
});

/* ---------- account ---------- */
function renderAcct() {
  const el = $("acct"); if (!el) return;
  const pending = S.dirty.length;
  if (!user) el.textContent = "Not signed in. Everything is saved on this phone only." + (sb ? "" : " (Sync is unavailable.)");
  else el.textContent = "Signed in as " + (user.email || "you") + ". " + (!navigator.onLine ? `Offline: ${pending} change${pending === 1 ? "" : "s"} will sync when you're back online.` : syncState === "syncing" ? "Syncing…" : syncState === "err" ? "Last sync failed; it retries automatically." : pending ? `${pending} change${pending === 1 ? "" : "s"} waiting to sync.` : "Everything is synced.");
  $("signOut").textContent = user ? "Sign out" : "Sign in";
  $("syncNow").hidden = !user;
}
$("syncNow").onclick = () => pull();
$("signOut").onclick = async () => {
  if (!user) { showAuth(); return; }
  await flush();
  await sb.auth.signOut(); user = null; S.mode = "local"; persistNow(); renderAll();
};

/* sign-in screen */
let authMode = "in";
function showAuth() { $("auth").hidden = false; setAuthMode("in"); }
function setAuthMode(m) {
  authMode = m;
  $("aGo").textContent = m === "up" ? "Create account" : m === "reset" ? "Send reset email" : m === "newpass" ? "Save new password" : "Sign in";
  $("aMode").textContent = m === "up" ? "Have an account? Sign in" : "New here? Create an account";
  $("aPassWrap").hidden = m === "reset";
  $("aEmail").closest("label").hidden = m === "newpass";
  $("aPass").autocomplete = m === "in" ? "current-password" : "new-password";
  $("aForgot").hidden = m !== "in"; $("aMode").hidden = m === "newpass";
  $("authSub").textContent = m === "newpass" ? "Choose a new password for your account." : "Sign in to keep your workouts, body log and photos synced to your account.";
  $("aMsg").textContent = "";
}
$("aMode").onclick = () => setAuthMode(authMode === "up" ? "in" : "up");
$("aForgot").onclick = () => setAuthMode("reset");
$("aLocal").onclick = () => { S.mode = "local"; persistNow(); $("auth").hidden = true; };
$("authForm").addEventListener("submit", async (e) => {
  e.preventDefault(); if (!sb) return;
  const email = $("aEmail").value.trim(), pass = $("aPass").value, m = $("aMsg"); m.className = "msg"; m.textContent = "One moment…";
  try {
    if (authMode === "reset") {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if (error) throw error;
      m.textContent = "Check your email for a reset link. Open it, then come back here."; return;
    }
    if (authMode === "newpass") { const { error } = await sb.auth.updateUser({ password: pass }); if (error) throw error; $("auth").hidden = true; toast("Password updated."); return; }
    if (!email || !pass) { m.className = "msg err"; m.textContent = "Enter your email and password."; return; }
    if (authMode === "up") {
      const { data, error } = await sb.auth.signUp({ email, password: pass, options: { emailRedirectTo: location.origin + location.pathname } }); if (error) throw error;
      if (!data.session) { m.textContent = "Check your email to confirm your account, then sign in here."; setAuthMode("in"); return; }
    } else { const { error } = await sb.auth.signInWithPassword({ email, password: pass }); if (error) throw error; }
    $("aPass").value = ""; $("auth").hidden = true;
  } catch (err) { m.className = "msg err"; m.textContent = err && err.message ? err.message : "Something went wrong. Try again."; }
});

/* ---------- tabs, network, boot ---------- */
function setTab(t) {
  tab = t;
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === "v-" + t));
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  if (t === "work") { const p = $("pager"); p.scrollLeft = pg * p.clientWidth; }
  if (t === "prog") renderProg();
}
document.querySelector(".tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) setTab(b.dataset.tab); });
function renderAll() { renderHead(); renderWork(); renderBody(); renderPlan(); if (tab === "prog") renderProg(); }
function netUI() { $("net").hidden = navigator.onLine; renderAcct(); }
addEventListener("online", () => { netUI(); pull(); });
addEventListener("offline", netUI);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { if (user) pull(); renderToday(); } else persistNow(); });
addEventListener("pagehide", persistNow);

function boot() {
  load();
  $("ver").textContent = "Gym log " + APP_VERSION;
  $("bDate").value = today();
  pg = Math.max(0, upNextIdx());
  renderAll(); fillForm(); setTab("work"); netUI();
  if (sb) {
    sb.auth.onAuthStateChange((ev, session) => {
      const was = user && user.id; user = session ? session.user : null;
      if (ev === "PASSWORD_RECOVERY") { $("auth").hidden = false; setAuthMode("newpass"); }
      if (user && user.id !== was) { S.mode = "account"; persistNow(); setTimeout(() => { pull(); renderPhotos(); renderRem(); }, 0); }
      renderAcct();
    });
    sb.auth.getSession().then(({ data }) => {
      user = data.session ? data.session.user : null;
      if (!user && S.mode !== "local") showAuth();
      renderAcct(); renderRem(); renderPhotos();
      if (user) pull();
    });
  } else if (S.mode !== "local") { S.mode = "local"; }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch((e) => console.warn("SW", e));
}
boot();
