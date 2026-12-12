(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const CFG = window.ARCADE_CONFIG || {};
  const SEED = window.ARCADE_SEED;

  /* =========================================================
     CALCULATOR
     ========================================================= */
  const valueEl = $("#value"), exprEl = $("#expr"), acKey = $("#acKey"), eqKey = $("#eqKey");
  const SYM = { "+": "+", "-": "−", "*": "×", "/": "÷" };
  let cur = "0", acc = null, op = null, fresh = true, lastOp = null, lastArg = null;
  let eqCount = 0, eqTimer = null;

  const fmt = (n) => {
    if (!isFinite(n)) return "Error";
    const abs = Math.abs(n);
    if (abs !== 0 && (abs >= 1e15 || abs < 1e-9)) return n.toExponential(6).replace(/\.?0+e/, "e");
    const r = parseFloat(n.toPrecision(12));
    const [i, d] = String(r).split(".");
    return Number(i).toLocaleString("en-US") + (d ? "." + d : "");
  };
  const showCur = () => {
    let t = cur;
    if (!/e|Error/.test(t)) {
      const [i, d] = t.split(".");
      t = (i === "-0" ? "-0" : Number(i).toLocaleString("en-US")) + (d !== undefined ? "." + d : "");
    }
    valueEl.textContent = t;
    valueEl.classList.toggle("shrink", t.length > 9 && t.length <= 12);
    valueEl.classList.toggle("shrink-2", t.length > 12);
    acKey.textContent = cur !== "0" && !fresh ? "C" : "AC";
    document.querySelectorAll(".k.op").forEach((b) => b.classList.toggle("active", fresh && op === b.dataset.k && acc !== null));
  };
  const compute = (a, b, o) => ({ "+": a + b, "-": a - b, "*": a * b, "/": b === 0 ? NaN : a / b })[o];

  function press(k) {
    if (k !== "=") resetEq();
    if (cur === "Error" && k !== "AC") { cur = "0"; acc = null; op = null; }
    if (/^\d$/.test(k)) {
      if (fresh || cur === "0") { cur = k; fresh = false; }
      else if (cur.replace(/[-.,]/g, "").length < 15) cur += k;
    } else if (k === ".") {
      if (fresh) { cur = "0."; fresh = false; }
      else if (!cur.includes(".")) cur += ".";
    } else if (k === "AC") {
      if (acKey.textContent === "C") { cur = "0"; fresh = true; }
      else { cur = "0"; acc = null; op = null; lastOp = null; exprEl.innerHTML = "&nbsp;"; }
    } else if (k === "neg") {
      cur = cur.startsWith("-") ? cur.slice(1) : cur === "0" ? "0" : "-" + cur;
    } else if (k === "%") {
      const v = parseFloat(cur);
      cur = String(acc !== null && (op === "+" || op === "-") ? acc * v / 100 : v / 100);
    } else if (k in SYM) {
      const v = parseFloat(cur);
      if (acc !== null && op && !fresh) {
        const r = compute(acc, v, op);
        acc = r; cur = isFinite(r) ? String(parseFloat(r.toPrecision(12))) : "Error";
      } else acc = v;
      op = k; fresh = true; lastOp = null;
      exprEl.textContent = fmt(acc) + " " + SYM[k];
    } else if (k === "=") {
      handleEq();
      const v = parseFloat(cur);
      if (op && acc !== null) {
        const b = fresh ? acc : v;
        const r = compute(acc, b, op);
        exprEl.textContent = `${fmt(acc)} ${SYM[op]} ${fmt(b)} =`;
        lastOp = op; lastArg = b;
        cur = isFinite(r) ? String(parseFloat(r.toPrecision(12))) : "Error";
        acc = null; op = null;
      } else if (lastOp) {
        const r = compute(v, lastArg, lastOp);
        exprEl.textContent = `${fmt(v)} ${SYM[lastOp]} ${fmt(lastArg)} =`;
        cur = isFinite(r) ? String(parseFloat(r.toPrecision(12))) : "Error";
      }
      fresh = true;
    }
    showCur();
  }

  // ---- The secret: press "=" three times in a row ----
  function handleEq() {
    clearTimeout(eqTimer);
    eqCount++;
    eqKey.classList.remove("charge-1", "charge-2");
    if (eqCount === 1) eqKey.classList.add("charge-1");
    if (eqCount === 2) eqKey.classList.add("charge-2");
    if (eqCount >= 3) { resetEq(); setTimeout(unlock, 120); return; }
    eqTimer = setTimeout(resetEq, 1600);
  }
  function resetEq() {
    eqCount = 0; clearTimeout(eqTimer);
    eqKey.classList.remove("charge-1", "charge-2");
  }

  document.querySelector(".keys").addEventListener("click", (e) => {
    const b = e.target.closest(".k"); if (b) press(b.dataset.k);
  });
  const KEYMAP = { Enter: "=", "=": "=", Escape: "AC", Backspace: "back", Delete: "AC", "%": "%", "+": "+", "-": "-", "*": "*", "x": "*", "/": "/", ".": ".", ",": "." };
  document.addEventListener("keydown", (e) => {
    if (!$("#calc").hidden) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      let k = /^\d$/.test(e.key) ? e.key : KEYMAP[e.key];
      if (!k) return;
      e.preventDefault();
      if (k === "back") {
        if (!fresh && cur.length > 1) cur = cur.slice(0, -1); else { cur = "0"; fresh = true; }
        showCur(); return;
      }
      press(k);
      const btn = document.querySelector(`.k[data-k="${CSS.escape(k)}"]`);
      if (btn) { btn.classList.add("pressed"); setTimeout(() => btn.classList.remove("pressed"), 110); }
    } else if (e.key === "Escape") {
      e.preventDefault(); hide();
    } else if (e.key === "/" && document.activeElement !== searchEl && $("#player").hidden) {
      e.preventDefault(); searchEl.focus();
    }
  });

  /* =========================================================
     SHOW / HIDE LIBRARY
     ========================================================= */
  let booted = false;
  function unlock() {
    const calc = $("#calc");
    calc.classList.add("leaving");
    setTimeout(() => {
      calc.hidden = true; calc.classList.remove("leaving");
      $("#lib").hidden = false;
      document.title = "Arcade";
      window.scrollTo(0, 0);
      if (!booted) { booted = true; boot(); }
    }, 420);
  }
  function hide() {
    closePlayer();
    $("#lib").hidden = true;
    $("#calc").hidden = false;
    document.title = "Calculator";
    cur = "0"; acc = null; op = null; fresh = true; exprEl.innerHTML = "&nbsp;"; showCur();
  }
  $("#hideBtn").addEventListener("click", hide);

  /* =========================================================
     DATA
     ========================================================= */
  const state = {
    games: [], gotwSlug: null, drop: null, announcement: null,
    q: "", cat: "All", sort: "new", onlyFavs: false, source: "offline"
  };
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem("arc:" + k)) ?? d; } catch { return d; } },
    set: (k, v) => localStorage.setItem("arc:" + k, JSON.stringify(v))
  };
  let favs = new Set(store.get("favs", []));
  let recent = store.get("recent", []);

  const sb = CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase
    ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey)
    : null;

  async function loadData() {
    if (sb) {
      try {
        const [g, s, a] = await Promise.all([
          sb.from("games").select("*").eq("published", true),
          sb.from("settings").select("*"),
          sb.from("announcements").select("*").eq("active", true).order("created_at", { ascending: false }).limit(1)
        ]);
        if (g.error) throw g.error;
        const settings = Object.fromEntries((s.data || []).map((r) => [r.key, r.value]));
        state.games = g.data;
        state.gotwSlug = settings.gotw?.slug || null;
        state.drop = settings.drop || null;
        state.announcement = a.data?.[0] || null;
        state.source = "live";
        return;
      } catch (err) { console.warn("Backend unavailable, using offline data.", err); }
    }
    state.games = SEED.games.map((g) => ({ ...g, published: true }));
    state.gotwSlug = SEED.settings.gotw.slug;
    state.drop = SEED.settings.drop;
    state.announcement = SEED.announcement;
    state.source = "offline";
  }

  function subscribeLive() {
    if (!sb || state.source !== "live") return;
    let t;
    const refresh = () => { clearTimeout(t); t = setTimeout(async () => { await loadData(); renderAll(); }, 300); };
    sb.channel("arcade-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "games" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "settings" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "announcements" }, refresh)
      .subscribe();
  }

  /* =========================================================
     GENERATED ART
     ========================================================= */
  const PALETTES = [
    ["#2b1f4a", "#6b4bd8"], ["#1d2d44", "#3f8efc"], ["#3a1f2b", "#e0607e"], ["#1f3a2f", "#3fbf8a"],
    ["#3d2a14", "#d9a35b"], ["#142f3a", "#35c2d4"], ["#2f1f3a", "#b25be0"], ["#3a2914", "#f28c38"]
  ];
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  function paint(el, game) {
    el.className = el.className.replace(/\bgen\b/, "").trim();
    if (game.thumbnail) {
      el.style.background = `center/cover no-repeat url("${encodeURI(game.thumbnail)}")`;
      el.removeAttribute("data-initial");
      return;
    }
    const h = hash(game.slug || game.title);
    const [a, b] = PALETTES[h % PALETTES.length];
    el.classList.add("gen");
    el.dataset.initial = (game.title || "?").trim().charAt(0).toUpperCase();
    el.style.setProperty("--g", `linear-gradient(${(h % 180) + 100}deg, ${a}, ${b})`);
    el.style.setProperty("--x", `${20 + (h % 60)}%`);
    el.style.setProperty("--y", `${15 + ((h >> 3) % 50)}%`);
    el.style.setProperty("--a", `${(h >> 5) % 180}deg`);
  }

  /* =========================================================
     RENDER
     ========================================================= */
  const searchEl = $("#search");
  const HEART = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20.5s-7.5-4.4-9.3-9.1C1.5 8.2 3.6 4.5 7.2 4.5c2 0 3.4 1.1 4.8 2.8 1.4-1.7 2.8-2.8 4.8-2.8 3.6 0 5.7 3.7 4.5 6.9-1.8 4.7-9.3 9.1-9.3 9.1Z"/></svg>';
  const PLAY = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';

  const dropInfo = () => ({ ...CFG.dropFallback, ...(state.drop || {}) });
  const isDropped = () => Date.now() >= new Date(dropInfo().at).getTime();
  const isComingSoon = (g) => g.slug === dropInfo().game_slug && !isDropped();

  function renderAll() {
    renderBanner(); renderGotw(); renderChips(); renderGrid(); renderRecent(); tick();
    $("#dataSource").textContent = state.source === "live" ? "● Live" : "Offline mode";
  }

  function renderBanner() {
    const a = state.announcement, el = $("#banner");
    const dismissed = store.get("dismissed", []);
    if (!a || !a.message || dismissed.includes(String(a.id))) { el.hidden = true; return; }
    el.hidden = false;
    el.classList.toggle("warn", a.level === "warning");
    $("#bannerText").textContent = a.message;
    const link = $("#bannerLink");
    if (a.link && /^https?:\/\//i.test(a.link)) { link.href = a.link; link.hidden = false; } else link.hidden = true;
  }
  $("#bannerClose").addEventListener("click", () => {
    const d = store.get("dismissed", []); d.push(String(state.announcement.id)); store.set("dismissed", d.slice(-30));
    $("#banner").hidden = true;
  });

  function renderGotw() {
    const g = state.games.find((x) => x.slug === state.gotwSlug) || [...state.games].sort((a, b) => (b.plays || 0) - (a.plays || 0))[0];
    const wrap = $("#gotw");
    if (!g) { wrap.hidden = true; return; }
    wrap.hidden = false;
    paint($("#gotwArt"), g);
    $("#gotwTitle").textContent = g.title;
    $("#gotwDesc").textContent = g.description || "";
    $("#gotwPlay").onclick = () => play(g);
    const fav = $("#gotwFav");
    fav.classList.toggle("on", favs.has(g.slug));
    fav.onclick = () => { toggleFav(g.slug); fav.classList.toggle("on", favs.has(g.slug)); };
  }

  function renderChips() {
    const cats = ["All", ...new Set(state.games.map((g) => g.category).filter(Boolean))];
    if (!cats.includes(state.cat)) state.cat = "All";
    const box = $("#chips"); box.replaceChildren();
    cats.forEach((c) => {
      const b = document.createElement("button");
      b.className = "chip" + (c === state.cat ? " on" : "");
      b.textContent = c;
      b.onclick = () => { state.cat = c; renderChips(); renderGrid(); };
      box.append(b);
    });
    $("#favCount").textContent = favs.size;
  }

  function filtered() {
    const q = state.q.trim().toLowerCase();
    let list = state.games.filter((g) => {
      if (state.onlyFavs && !favs.has(g.slug)) return false;
      if (state.cat !== "All" && g.category !== state.cat) return false;
      if (!q) return true;
      const hay = [g.title, g.description, g.category, ...(g.tags || [])].join(" ").toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
    const by = {
      popular: (a, b) => (b.plays || 0) - (a.plays || 0),
      new: (a, b) => (new Date(b.created_at) - new Date(a.created_at)) || a.title.localeCompare(b.title),
      az: (a, b) => a.title.localeCompare(b.title)
    }[state.sort];
    return list.sort(by);
  }

  function renderGrid() {
    const list = filtered(), grid = $("#grid");
    grid.replaceChildren();
    list.forEach((g, i) => {
      const card = document.createElement("article");
      card.className = "card";
      card.style.animationDelay = Math.min(i * 30, 400) + "ms";
      card.tabIndex = 0;
      const soon = isComingSoon(g);
      const isNew = Date.now() - new Date(g.created_at).getTime() < 7 * 864e5 && !soon;
      card.innerHTML = `
        <div class="thumb"><div class="art"></div><div class="play"><span>${PLAY}</span></div></div>
        <button class="fav fav-toggle" aria-label="Favorite">${HEART}</button>
        <div class="card-body"><h4 class="card-title"></h4><div class="card-meta"><span class="cat"></span></div></div>`;
      paint($(".art", card), g);
      $(".card-title", card).textContent = g.title;
      $(".cat", card).textContent = g.category || "Game";
      if (g.slug === state.gotwSlug || soon || isNew) {
        const badge = document.createElement("span");
        badge.className = "badge" + (soon ? " soon" : "");
        badge.textContent = soon ? "Soon" : g.slug === state.gotwSlug ? "Pick" : "New";
        card.append(badge);
      }
      const fav = $(".fav", card);
      fav.classList.toggle("on", favs.has(g.slug));
      fav.onclick = (e) => { e.stopPropagation(); toggleFav(g.slug); fav.classList.toggle("on", favs.has(g.slug)); if (state.onlyFavs) renderGrid(); };
      card.onclick = () => play(g);
      card.onkeydown = (e) => { if (e.key === "Enter") play(g); };
      grid.append(card);
    });
    $("#resultCount").textContent = list.length ? `· ${list.length}` : "";
    $("#gridTitle").textContent = state.onlyFavs ? "Your favorites" : state.cat === "All" ? "All games" : state.cat;
    $("#empty").hidden = list.length > 0;
    $("#emptyText").textContent = state.onlyFavs && !favs.size
      ? "No favorites yet. Tap the heart on any game to save it here."
      : "No games match that search.";
  }

  function renderRecent() {
    const items = recent.map((s) => state.games.find((g) => g.slug === s)).filter(Boolean).slice(0, 8);
    $("#recentWrap").hidden = items.length === 0;
    const row = $("#recent"); row.replaceChildren();
    items.forEach((g) => {
      const b = document.createElement("button");
      b.className = "recent-item";
      b.innerHTML = `<div class="mini art"></div><span></span>`;
      paint($(".art", b), g);
      $(".art", b).style.position = "relative";
      $(".art", b).style.overflow = "hidden";
      $("span", b).textContent = g.title;
      b.onclick = () => play(g);
      row.append(b);
    });
  }

  function toggleFav(slug) {
    favs.has(slug) ? favs.delete(slug) : favs.add(slug);
    store.set("favs", [...favs]);
    $("#favCount").textContent = favs.size;
    toast(favs.has(slug) ? "Added to favorites" : "Removed from favorites");
  }

  searchEl.addEventListener("input", () => { state.q = searchEl.value; renderGrid(); });
  $("#sort").addEventListener("change", (e) => { state.sort = e.target.value; renderGrid(); });
  $("#favFilter").addEventListener("click", (e) => {
    state.onlyFavs = !state.onlyFavs;
    e.currentTarget.setAttribute("aria-pressed", state.onlyFavs);
    renderGrid();
  });

  /* =========================================================
     PLAYER
     ========================================================= */
  let playing = null;
  // Files uploaded through the staff panel live in Supabase Storage, which serves
  // .html as plain text. So fetch the HTML and run it via srcdoc. If the file
  // doesn't set its own <base href> (many loader pages point theirs at a CDN),
  // add one so extra files uploaded next to it still resolve. Only the FIRST
  // <base> on a page counts, so never put ours in front of the game's own.
  // Same for .html pages imported from GitHub repos (jsDelivr and raw GitHub both
  // serve .html as plain text).
  const isStored = (u) => /\/storage\/v1\/object\/public\//.test(u || "")
    || /^https:\/\/(cdn\.jsdelivr\.net\/gh\/|raw\.githubusercontent\.com\/)[^?#]+\.html?([?#]|$)/i.test(u || "");
  // Relative files must come from a host that serves scripts with the right type:
  // map raw.githubusercontent.com folders onto the equivalent jsDelivr folder.
  const baseFor = (url) => {
    const dir = url.split(/[?#]/)[0].replace(/[^/]*$/, "");
    const m = dir.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.*)$/);
    return m ? `https://cdn.jsdelivr.net/gh/${m[1]}/${m[2]}@${m[3]}/${m[4]}` : dir;
  };
  let frameLoad = 0, lastHtml = null;
  async function loadIntoFrame(url) {
    const frame = $("#frame"), id = ++frameLoad;
    frame.removeAttribute("srcdoc"); lastHtml = null;
    if (!isStored(url)) { frame.src = url; return; }
    frame.src = "about:blank";
    try {
      const res = await fetch(url, { cache: "no-cache" });
      if (!res.ok) throw new Error(res.status);
      let html = await res.text();
      if (!/<base\s[^>]*href/i.test(html)) {
        const base = `<base href="${baseFor(url)}">`;
        html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + base) : base + html;
      }
      if (id === frameLoad) { lastHtml = html; frame.srcdoc = html; }
    } catch {
      if (id === frameLoad) toast("Couldn't load this game. Try again in a moment.");
    }
  }
  // Open the current game outside the player (for sites that refuse to be embedded).
  function openInNewTab(g) {
    if (isStored(g.url)) {
      const go = (html) => window.open(URL.createObjectURL(new Blob([html], { type: "text/html" })), "_blank");
      if (lastHtml && playing === g) return go(lastHtml);
      return fetch(g.url, { cache: "no-cache" }).then((r) => r.text()).then(go, () => toast("Couldn't open this game."));
    }
    window.open(g.url, "_blank", "noopener");
  }
  function trackPlay(g) {
    recent = [g.slug, ...recent.filter((s) => s !== g.slug)].slice(0, 12);
    store.set("recent", recent);
    if (sb && state.source === "live") sb.rpc("increment_plays", { game_slug: g.slug }).then(() => {}, () => {});
  }
  function play(g) {
    if (isComingSoon(g)) { toast(`${g.title} isn't out yet — check the countdown.`); return; }
    if (!g.url) { toast("This game doesn't have a link yet."); return; }
    trackPlay(g);
    if (g.new_tab) { openInNewTab(g); renderRecent(); return; }
    playing = g;
    $("#playerTitle").textContent = g.title;
    loadIntoFrame(g.url);
    $("#player").hidden = false;
    $("#playerFav").classList.toggle("on", favs.has(g.slug));
    document.body.style.overflow = "hidden";
  }
  function closePlayer() {
    if ($("#player").hidden) return;
    $("#player").hidden = true;
    frameLoad++;
    $("#frame").removeAttribute("srcdoc");
    $("#frame").src = "about:blank";
    document.body.style.overflow = "";
    playing = null;
    renderRecent();
  }
  $("#playerBack").addEventListener("click", closePlayer);
  $("#playerFav").addEventListener("click", (e) => { if (playing) { toggleFav(playing.slug); e.currentTarget.classList.toggle("on", favs.has(playing.slug)); renderGrid(); renderGotw(); } });
  $("#playerFull").addEventListener("click", () => $("#frame").requestFullscreen?.());
  $("#playerTab").addEventListener("click", () => { if (playing) openInNewTab(playing); });

  /* =========================================================
     COUNTDOWN — "Krillion" drop
     ========================================================= */
  const pad = (n) => String(n).padStart(2, "0");
  function dropTarget() {
    const d = dropInfo();
    if (d.url) return { href: d.url, external: true };
    const g = state.games.find((x) => x.slug === d.game_slug);
    return { game: g, href: "#" };
  }
  function tick() {
    const d = dropInfo();
    const ms = new Date(d.at).getTime() - Date.now();
    const drop = $("#drop"), chip = $("#dropChip");
    $("#dropTitle").textContent = d.title;
    if (ms > 0) {
      const s = Math.floor(ms / 1000);
      $("#cd-d").textContent = pad(Math.floor(s / 86400));
      $("#cd-h").textContent = pad(Math.floor((s % 86400) / 3600));
      $("#cd-m").textContent = pad(Math.floor((s % 3600) / 60));
      $("#cd-s").textContent = pad(s % 60);
      const when = new Date(d.at).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
      $("#dropEyebrow").textContent = `Dropping ${when.replace(" at", " ·")} ET`;
      $("#dropCta").textContent = "Counting down…";
      $("#dropChipText").textContent = `${d.title} · ${s >= 86400 ? Math.floor(s / 86400) + "d " : ""}${pad(Math.floor((s % 86400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
      drop.classList.remove("live"); chip.classList.remove("live");
      drop.removeAttribute("target");
    } else {
      $("#dropEyebrow").textContent = "Out now";
      $("#dropCta").textContent = `Play ${d.title} →`;
      $("#dropChipText").textContent = `${d.title} is live`;
      drop.classList.add("live"); chip.classList.add("live");
    }
  }
  function onDropClick(e) {
    if (!isDropped()) { e.preventDefault(); toast(`${dropInfo().title} unlocks when the timer hits zero.`); return; }
    const t = dropTarget();
    if (t.external) { e.currentTarget.href = t.href; e.currentTarget.target = "_blank"; e.currentTarget.rel = "noopener"; return; }
    e.preventDefault();
    if (t.game) play(t.game); else toast("Link coming any second — refresh in a moment.");
  }
  $("#drop").addEventListener("click", onDropClick);
  $("#dropChip").addEventListener("click", onDropClick);

  /* =========================================================
     TOAST + BOOT
     ========================================================= */
  let toastT;
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2200);
  }

  async function boot() {
    await loadData();
    renderAll();
    subscribeLive();
    setInterval(() => { const was = $("#drop").classList.contains("live"); tick(); if (was !== isDropped()) renderGrid(); }, 1000);
  }

  showCur();
})();
