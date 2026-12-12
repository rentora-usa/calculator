(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const CFG = window.ARCADE_CONFIG || {};
  const ET = "America/New_York";

  if (!CFG.supabaseUrl || !CFG.supabaseAnonKey) { $("#noconfig").hidden = false; return; }
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey);

  let me = null, role = null, games = [], settings = {}, editing = null;

  /* ---------- utils ---------- */
  let toastT;
  const toast = (m, bad) => {
    const t = $("#toast"); t.textContent = m; t.style.borderColor = bad ? "rgba(255,107,107,.5)" : "";
    t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600);
  };
  const guard = ({ error }, ok) => { if (error) { toast(error.message, true); return false; } if (ok) toast(ok); return true; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  // Eastern-time <-> UTC for <input type="datetime-local">
  function tzOffsetMs(date) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ET, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(date).map((x) => [x.type, x.value]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - date.getTime();
  }
  function etLocalToIso(v) {
    const [d, t] = v.split("T"); const [y, mo, da] = d.split("-").map(Number); const [h, mi] = t.split(":").map(Number);
    const guess = Date.UTC(y, mo - 1, da, h, mi);
    let utc = guess - tzOffsetMs(new Date(guess));
    utc = guess - tzOffsetMs(new Date(utc));
    return new Date(utc).toISOString();
  }
  function isoToEtLocal(iso) {
    const d = new Date(iso); const shifted = new Date(d.getTime() + tzOffsetMs(d));
    return shifted.toISOString().slice(0, 16);
  }

  // same generated art as the public site
  const PALETTES = [["#2b1f4a","#6b4bd8"],["#1d2d44","#3f8efc"],["#3a1f2b","#e0607e"],["#1f3a2f","#3fbf8a"],["#3d2a14","#d9a35b"],["#142f3a","#35c2d4"],["#2f1f3a","#b25be0"],["#3a2914","#f28c38"]];
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  function paint(node, g) {
    node.classList.remove("gen"); node.style.background = "";
    if (g.thumbnail) { node.style.background = `center/cover no-repeat url("${encodeURI(g.thumbnail)}")`; return; }
    const h = hash(g.slug || g.title || "x"), [a, b] = PALETTES[h % PALETTES.length];
    node.classList.add("gen"); node.dataset.initial = (g.title || "?").charAt(0).toUpperCase();
    node.style.setProperty("--g", `linear-gradient(${(h % 180) + 100}deg, ${a}, ${b})`);
    node.style.setProperty("--x", `${20 + (h % 60)}%`); node.style.setProperty("--y", `${15 + ((h >> 3) % 50)}%`); node.style.setProperty("--a", `${(h >> 5) % 180}deg`);
  }

  /* ---------- auth ---------- */
  async function start() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return showLogin();
    me = session.user;
    const { data } = await sb.from("staff").select("role").eq("user_id", me.id).maybeSingle();
    if (!data) { await sb.auth.signOut(); return showLogin("This account isn't on the staff list."); }
    role = data.role;
    $("#login").hidden = true; $("#app").hidden = false;
    $("#who").textContent = `${me.email} · ${role}`;
    $("#staffTab").hidden = role !== "admin";
    await Promise.all([loadGames(), loadSettings(), loadAnns()]);
    if (role === "admin") loadStaff();
  }
  function showLogin(err = "") { $("#app").hidden = true; $("#login").hidden = false; $("#loginErr").textContent = err; }

  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault(); $("#loginErr").textContent = "";
    const { error } = await sb.auth.signInWithPassword({ email: $("#email").value.trim(), password: $("#password").value });
    if (error) { $("#loginErr").textContent = error.message; return; }
    $("#password").value = ""; start();
  });
  $("#logout").addEventListener("click", async () => { await sb.auth.signOut(); location.reload(); });

  /* ---------- tabs ---------- */
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x === t));
    document.querySelectorAll(".pane").forEach((p) => (p.hidden = p.dataset.pane !== t.dataset.tab));
  }));

  /* ---------- games ---------- */
  async function loadGames() {
    const { data, error } = await sb.from("games").select("*").order("created_at", { ascending: false });
    if (error) return toast(error.message, true);
    games = data; renderGames(); fillGameSelects();
  }
  function renderGames() {
    const q = $("#gq").value.toLowerCase();
    const body = $("#gameRows"); body.replaceChildren();
    games.filter((g) => !q || (g.title + g.slug + g.category).toLowerCase().includes(q)).forEach((g) => {
      const tr = document.createElement("tr");
      const art = el("div", "mini art"); paint(art, g);
      const c0 = el("td"); c0.append(art);
      const c1 = el("td"); c1.append(el("div", "t-title", g.title), el("div", "t-slug", g.slug));
      if (settings.gotw?.slug === g.slug) c1.firstChild.append(el("span", "pill star", "Game of the week"));
      const c4 = el("td"); c4.append(el("span", "pill" + (g.published ? "" : " off"), g.published ? "Live" : "Hidden"));
      const c5 = el("td"); const tog = el("button", "ghost-btn", g.published ? "Hide" : "Publish");
      tog.onclick = async (e) => { e.stopPropagation(); if (guard(await sb.from("games").update({ published: !g.published }).eq("id", g.id), g.published ? "Hidden" : "Published")) loadGames(); };
      c5.append(tog);
      tr.append(c0, c1, el("td", "", g.category), el("td", "", (g.plays || 0).toLocaleString()), c4, c5);
      tr.onclick = () => openEditor(g);
      body.append(tr);
    });
    $("#gamesSub").textContent = `${games.length} total · ${games.filter((g) => g.published).length} live`;
    $("#cats").replaceChildren(...[...new Set(games.map((g) => g.category))].map((c) => { const o = el("option"); o.value = c; return o; }));
  }
  $("#gq").addEventListener("input", renderGames);

  /* ---------- uploads (Supabase Storage bucket "games") ---------- */
  const BUCKET = "games";
  const pending = { html: null, assets: [], thumb: null };
  const isHtml = (f) => /\.html?$/i.test(f.name) || f.type === "text/html";
  const titleFromFile = async (f) => {
    const m = (await f.text()).match(/<title[^>]*>([^<]{1,80})<\/title>/i);
    const t = m ? m[1].trim() : "";
    return t || f.name.replace(/\.html?$/i, "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  };
  function setFileStatus() {
    const s = $("#fFileStatus");
    if (pending.html) {
      const extra = pending.assets.length ? ` + ${pending.assets.length} extra file${pending.assets.length > 1 ? "s" : ""}` : "";
      s.textContent = `Ready to upload: ${pending.html.name} (${Math.ceil(pending.html.size / 1024)} KB)${extra} — uploads when you click Save.`;
      s.classList.add("ready");
    } else if (editing && isStoredUrl(editing.url)) {
      s.textContent = "Using the uploaded file. Choose a new .html to replace it."; s.classList.remove("ready");
    } else { s.textContent = "No file chosen — or paste a link below."; s.classList.remove("ready"); }
  }
  const isStoredUrl = (u) => /\/storage\/v1\/object\/public\/games\//.test(u || "");
  async function upload(path, file, contentType) {
    const { error } = await sb.storage.from(BUCKET).upload(path, file, { upsert: true, cacheControl: "60", contentType: contentType || file.type || undefined });
    if (error) throw new Error(`${file.name}: ${error.message}`);
    return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl + "?v=" + Date.now();
  }
  async function pickHtml(file) {
    if (!isHtml(file)) return toast("That isn't an .html file.", true);
    if (!editing && !$("#fTitle").value) {
      const title = await titleFromFile(file);
      $("#fTitle").value = title; if (!$("#fSlug").dataset.touched) $("#fSlug").value = slugify(title);
      updatePreview();
    }
    pending.html = file; setFileStatus();
  }

  $("#uploadGame").onclick = () => $("#quickFile").click();
  $("#quickFile").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    openEditor(null); await pickHtml(f);
  });
  $("#fFile").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) pickHtml(f); });
  $("#fAssets").addEventListener("change", (e) => { pending.assets = [...e.target.files]; e.target.value = ""; setFileStatus(); if (!pending.html) toast("Extra files upload together with a new .html file."); });
  $("#fThumbFile").addEventListener("change", (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    pending.thumb = f;
    $("#fThumb").value = ""; $("#fThumb").placeholder = `Will upload ${f.name}`;
    const art = $("#prevArt"); art.classList.remove("gen"); art.style.background = `center/cover no-repeat url("${URL.createObjectURL(f)}")`;
  });

  // Drag & drop onto the Games page (or onto the open editor)
  const dz = $("#dropzone");
  ["dragenter", "dragover"].forEach((ev) => document.addEventListener(ev, (e) => {
    if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
    e.preventDefault(); dz.classList.add("over");
  }));
  ["dragleave", "drop"].forEach((ev) => document.addEventListener(ev, (e) => { if (ev === "drop" || !e.relatedTarget) dz.classList.remove("over"); }));
  document.addEventListener("drop", async (e) => {
    const files = [...(e.dataTransfer?.files || [])]; if (!files.length) return;
    e.preventDefault();
    const html = files.find(isHtml); if (!html) return toast("Drop an .html file.", true);
    if ($("#drawer").hidden) openEditor(null);
    pending.assets = files.filter((f) => f !== html); await pickHtml(html);
  });

  function openEditor(g) {
    editing = g || null;
    pending.html = null; pending.assets = []; pending.thumb = null;
    $("#fThumb").placeholder = "https://…";
    $("#drawer").classList.remove("busy");
    $("#drawerTitle").textContent = g ? "Edit game" : "New game";
    $("#fTitle").value = g?.title || ""; $("#fSlug").value = g?.slug || "";
    $("#fCat").value = g?.category || ""; $("#fTags").value = (g?.tags || []).join(", ");
    $("#fDesc").value = g?.description || ""; $("#fUrl").value = g?.url || "";
    $("#fThumb").value = g?.thumbnail || ""; $("#fPub").checked = g ? g.published : true;
    $("#fNewTab").checked = !!g?.new_tab;
    $("#fDelete").hidden = !g; $("#fSlug").dataset.touched = g ? "1" : "";
    updatePreview(); setFileStatus();
    $("#drawer").hidden = false; $("#drawerBg").hidden = false; $("#fTitle").focus();
  }
  function closeEditor() { $("#drawer").hidden = true; $("#drawerBg").hidden = true; }
  function updatePreview() { paint($("#prevArt"), { title: $("#fTitle").value, slug: $("#fSlug").value, thumbnail: $("#fThumb").value.trim() }); }
  $("#newGame").onclick = () => openEditor(null);
  $("#drawerClose").onclick = closeEditor; $("#fCancel").onclick = closeEditor; $("#drawerBg").onclick = closeEditor;
  $("#fTitle").addEventListener("input", () => { if (!$("#fSlug").dataset.touched) $("#fSlug").value = slugify($("#fTitle").value); updatePreview(); });
  $("#fSlug").addEventListener("input", () => { $("#fSlug").dataset.touched = "1"; updatePreview(); });
  $("#fThumb").addEventListener("input", updatePreview);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#drawer").hidden) closeEditor(); });

  $("#drawer").addEventListener("submit", async (e) => {
    e.preventDefault();
    const row = {
      title: $("#fTitle").value.trim(), slug: slugify($("#fSlug").value), category: $("#fCat").value.trim(),
      tags: $("#fTags").value.split(",").map((t) => t.trim()).filter(Boolean),
      description: $("#fDesc").value.trim(), url: $("#fUrl").value.trim(), thumbnail: $("#fThumb").value.trim(),
      published: $("#fPub").checked,
      new_tab: $("#fNewTab").checked
    };
    if (!row.slug) return toast("Add a slug first.", true);
    if (pending.html || pending.thumb) {
      const drawer = $("#drawer"); drawer.classList.add("busy");
      try {
        if (pending.html) {
          toast("Uploading game…");
          for (const a of pending.assets) await upload(`${row.slug}/${a.name}`, a);
          row.url = await upload(`${row.slug}/index.html`, pending.html, "text/html");
        }
        if (pending.thumb) {
          const ext = (pending.thumb.name.split(".").pop() || "png").toLowerCase();
          row.thumbnail = await upload(`${row.slug}/thumb.${ext}`, pending.thumb);
        }
      } catch (err) { drawer.classList.remove("busy"); return toast(err.message, true); }
      drawer.classList.remove("busy");
    }
    if (!row.url) toast("Saved without a game file — it'll show “no link yet” until you upload one.");
    const res = editing ? await sb.from("games").update(row).eq("id", editing.id) : await sb.from("games").insert(row);
    if (guard(res, editing ? "Saved" : "Game added")) { closeEditor(); loadGames(); }
  });
  $("#fDelete").addEventListener("click", async () => {
    if (!editing || !confirm(`Delete "${editing.title}"? This can't be undone.`)) return;
    if (guard(await sb.from("games").delete().eq("id", editing.id), "Deleted")) {
      const { data: files } = await sb.storage.from(BUCKET).list(editing.slug, { limit: 1000 });
      if (files?.length) await sb.storage.from(BUCKET).remove(files.map((f) => `${editing.slug}/${f.name}`));
      closeEditor(); loadGames();
    }
  });

  /* ---------- featured + countdown ---------- */
  async function loadSettings() {
    const { data, error } = await sb.from("settings").select("*");
    if (error) return toast(error.message, true);
    settings = Object.fromEntries(data.map((r) => [r.key, r.value]));
    const d = { ...CFG.dropFallback, ...(settings.drop || {}) };
    $("#dropTitle").value = d.title; $("#dropAt").value = isoToEtLocal(d.at); $("#dropUrl").value = d.url || "";
    fillGameSelects(); updateDropHint(); renderGames();
  }
  function fillGameSelects() {
    const opts = (sel, withNone) => {
      const cur = sel.value; sel.replaceChildren();
      if (withNone) { const o = el("option", "", "— none —"); o.value = ""; sel.append(o); }
      games.forEach((g) => { const o = el("option", "", g.title); o.value = g.slug; sel.append(o); });
      if (cur) sel.value = cur;
    };
    opts($("#gotwSel")); opts($("#dropGame"), true);
    if (settings.gotw?.slug) $("#gotwSel").value = settings.gotw.slug;
    const d = { ...CFG.dropFallback, ...(settings.drop || {}) };
    $("#dropGame").value = d.game_slug || "";
  }
  function updateDropHint() {
    const v = $("#dropAt").value; if (!v) return;
    const iso = etLocalToIso(v), ms = new Date(iso) - Date.now();
    $("#dropHint").textContent = ms > 0
      ? `Goes live in ${Math.floor(ms / 864e5)}d ${Math.floor(ms % 864e5 / 36e5)}h ${Math.floor(ms % 36e5 / 6e4)}m (${new Date(iso).toLocaleString()} your time).`
      : "This time has passed — the site shows it as live.";
  }
  $("#dropAt").addEventListener("input", updateDropHint);
  const saveSetting = (key, value) => sb.from("settings").upsert({ key, value, updated_at: new Date().toISOString() });
  $("#gotwForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (guard(await saveSetting("gotw", { slug: $("#gotwSel").value }), "Game of the week updated")) loadSettings();
  });
  $("#dropForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = $("#dropUrl").value.trim();
    if (url && !/^https?:\/\//i.test(url)) return toast("Link must start with http:// or https://", true);
    const value = { title: $("#dropTitle").value.trim(), at: etLocalToIso($("#dropAt").value), url, game_slug: $("#dropGame").value };
    if (guard(await saveSetting("drop", value), "Countdown saved")) loadSettings();
  });

  /* ---------- announcements ---------- */
  async function loadAnns() {
    const { data, error } = await sb.from("announcements").select("*").order("created_at", { ascending: false });
    if (error) return toast(error.message, true);
    const list = $("#annList"); list.replaceChildren();
    const firstActive = data.find((a) => a.active);
    data.forEach((a) => {
      const it = el("div", "item" + (a.active ? "" : " inactive"));
      const body = el("div", "grow");
      body.append(el("div", "msg", a.message), el("div", "meta",
        `${new Date(a.created_at).toLocaleString()} · ${a.level}${a.link ? " · " + a.link : ""}${a === firstActive ? " · showing now" : ""}`));
      const tog = el("button", "ghost-btn", a.active ? "Deactivate" : "Activate");
      tog.onclick = async () => { if (guard(await sb.from("announcements").update({ active: !a.active }).eq("id", a.id))) loadAnns(); };
      const del = el("button", "ghost-btn", "Delete");
      del.onclick = async () => { if (confirm("Delete this announcement?") && guard(await sb.from("announcements").delete().eq("id", a.id), "Deleted")) loadAnns(); };
      it.append(body, tog, del); list.append(it);
    });
    if (!data.length) list.append(el("p", "hint", "No announcements yet."));
  }
  $("#annForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const link = $("#annLink").value.trim();
    if (link && !/^https?:\/\//i.test(link)) return toast("Link must start with http:// or https://", true);
    if (guard(await sb.from("announcements").insert({ message: $("#annMsg").value.trim(), link, level: $("#annLevel").value }), "Announcement published")) {
      $("#annMsg").value = ""; $("#annLink").value = ""; loadAnns();
    }
  });

  /* ---------- import from GameMonetize catalog ---------- */
  const FEED = "https://gamemonetize.com/feed.php?format=0&num=100&page=";
  // Fold the catalog's long tail of categories into a tidy set for the site.
  const CAT_MAP = { "3D": "Action", Stickman: "Action", Boys: "Action", Soccer: "Sports", Girls: "Casual", Hypercasual: "Casual", Clicker: "Casual", AI: "Casual", Cooking: "Casual", Bejeweled: "Puzzle", "Match 3": "Puzzle" };
  const imp = { items: [], page: 0, sel: new Set(), busy: false, done: false };
  const decode = (s) => { const t = document.createElement("textarea"); t.innerHTML = s || ""; return t.value.replace(/\s+/g, " ").trim(); };
  const gmSlug = (it) => "gm-" + String(it.id).replace(/[^0-9a-z]/gi, "");
  const haveSlugs = () => new Set(games.map((g) => g.slug));

  async function loadCatalogPage() {
    if (imp.busy || imp.done) return;
    imp.busy = true; $("#iMore").disabled = true; $("#iMore").textContent = "Loading…";
    try {
      const res = await fetch(FEED + (imp.page + 1), { cache: "no-store" });
      const text = await res.text();
      if (!res.ok || !text.trim().startsWith("[")) throw new Error(/1015/.test(text) ? "The catalog is rate-limiting us — wait about a minute, then try again." : `Catalog returned ${res.status}.`);
      const batch = JSON.parse(text);
      if (!batch.length) imp.done = true;
      const seen = new Set(imp.items.map((x) => x.id));
      batch.forEach((x) => { if (!seen.has(x.id) && x.url) imp.items.push(x); });
      imp.page++;
      renderImport();
    } catch (err) { toast(err.message, true); }
    imp.busy = false; $("#iMore").disabled = imp.done;
    $("#iMore").textContent = imp.done ? "That's the whole catalog" : imp.page ? "Load 100 more" : "Load newest 100 games";
  }

  function shownImports() {
    const q = $("#iq").value.trim().toLowerCase(), cat = $("#icat").value, have = haveSlugs(), hide = $("#iHideHave").checked;
    return imp.items.filter((x) => {
      if (hide && have.has(gmSlug(x))) return false;
      if (cat && x.category !== cat) return false;
      return !q || (x.title + " " + x.tags + " " + x.category).toLowerCase().includes(q);
    });
  }

  function renderImport() {
    const cats = [...new Set(imp.items.map((x) => x.category).filter(Boolean))].sort();
    const sel = $("#icat"), cur = sel.value;
    sel.replaceChildren(el("option", "", "All categories"), ...cats.map((c) => { const o = el("option", "", c); o.value = c; return o; }));
    sel.firstChild.value = ""; sel.value = cats.includes(cur) ? cur : "";

    const have = haveSlugs(), list = shownImports(), grid = $("#iGrid");
    grid.replaceChildren();
    list.forEach((x) => {
      const owned = have.has(gmSlug(x));
      const card = el("div", "icard" + (owned ? " have" : "") + (imp.sel.has(x.id) ? " sel" : ""));
      const img = el("img"); img.loading = "lazy"; img.alt = ""; img.src = x.thumb;
      const body = el("div", "ib"); body.append(el("div", "it", decode(x.title)), el("div", "ic", x.category || ""));
      card.append(img, body, owned ? el("span", "owned", "Added") : el("span", "tick", "✓"));
      card.title = decode(x.description).slice(0, 300);
      if (!owned) card.onclick = () => { imp.sel.has(x.id) ? imp.sel.delete(x.id) : imp.sel.add(x.id); card.classList.toggle("sel"); updateImportBtn(); };
      grid.append(card);
    });
    const ownedCount = imp.items.filter((x) => have.has(gmSlug(x))).length;
    $("#iInfo").textContent = imp.items.length
      ? `${imp.items.length} loaded · ${list.length} shown · ${ownedCount} already on your site`
      : "Nothing loaded yet.";
    updateImportBtn();
  }
  function updateImportBtn() {
    const n = imp.sel.size, b = $("#iImport");
    b.textContent = `Import ${n} game${n === 1 ? "" : "s"}`; b.disabled = n === 0;
  }

  $("#iMore").addEventListener("click", loadCatalogPage);
  $("#iq").addEventListener("input", renderImport);
  $("#icat").addEventListener("change", renderImport);
  $("#iHideHave").addEventListener("change", renderImport);
  $("#iSelAll").addEventListener("click", () => { const have = haveSlugs(); shownImports().forEach((x) => { if (!have.has(gmSlug(x))) imp.sel.add(x.id); }); renderImport(); });
  $("#iSelNone").addEventListener("click", () => { imp.sel.clear(); renderImport(); });
  // Load the first page the first time the tab is opened.
  document.querySelector('.tab[data-tab="import"]').addEventListener("click", () => { if (!imp.page && !imp.busy) loadCatalogPage(); });

  $("#iImport").addEventListener("click", async () => {
    const picks = imp.items.filter((x) => imp.sel.has(x.id));
    if (!picks.length) return;
    const now = Date.now();
    const rows = picks.map((x, i) => ({
      slug: gmSlug(x),
      title: decode(x.title).slice(0, 120),
      description: decode(x.description).slice(0, 600),
      category: CAT_MAP[x.category] || x.category || "Arcade",
      tags: (x.tags || "").split(",").map((t) => t.replace(/ Games$/i, "").trim()).filter(Boolean).slice(0, 8),
      url: x.url,
      thumbnail: x.thumb || "",
      published: true,
      created_at: new Date(now - i * 1000).toISOString()
    }));
    const b = $("#iImport"); b.disabled = true; b.textContent = "Importing…";
    let added = 0;
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await sb.from("games").upsert(rows.slice(i, i + 100), { onConflict: "slug", ignoreDuplicates: true });
      if (error) { toast(error.message, true); break; }
      added += Math.min(100, rows.length - i);
    }
    imp.sel.clear();
    await loadGames();
    renderImport();
    if (added) toast(`Added ${added} game${added === 1 ? "" : "s"} — they're live on the site now.`);
  });

  /* ---------- import from any GitHub repo ---------- */
  // Files are served through jsDelivr (it serves scripts/styles with the right
  // types; GitHub's raw host doesn't). The player fetches the .html and runs it.
  document.querySelectorAll(".segbtn").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".segbtn").forEach((x) => x.classList.toggle("on", x === b));
    $("#srcGm").hidden = b.dataset.src !== "gm"; $("#srcGh").hidden = b.dataset.src !== "gh";
  }));

  const gh = { owner: "", repo: "", ref: "", items: [], sel: new Set(), blocked: false, run: 0 };
  const SKIP_DIR = /(^|\/)(node_modules|\.github|\.vscode|docs?|test|tests|examples?|vendor|dist\/assets)(\/|$)/i;

  function parseRepo(s) {
    s = s.trim().replace(/\.git$/, "").replace(/\/+$/, "");
    const m = s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+)(?:\/tree\/([^/\s]+)(?:\/(.+))?)?$/i) || s.match(/^([\w.-]+)\/([\w.-]+)$/);
    return m ? { owner: m[1], repo: m[2], ref: m[3] || "", path: m[4] ? decodeURIComponent(m[4]) : "" } : null;
  }
  const cdnUrl = (p) => `https://cdn.jsdelivr.net/gh/${gh.owner}/${gh.repo}@${gh.ref}/${p.split("/").map(encodeURIComponent).join("/")}`;
  const prettify = (s) => s.replace(/\.html?$/i, "").replace(/[-_ ]?fix\d*$/i, "").replace(/[-_.]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase());
  const ghSlug = (p) => {
    let s = slugify(`gh-${gh.owner}-${gh.repo}-${p.replace(/\/index\.html?$/i, "").replace(/\.html?$/i, "")}`);
    if (s.length > 90) s = s.slice(0, 80).replace(/-+$/, "") + "-" + hash(s).toString(36);
    return s;
  };
  const JUNK_TITLE = /^(index|untitled|document|game|home|loading|html5? game|unity web ?player.*|\s*)$/i;
  function nameFromHtml(html, path) {
    const clean = (t) => decode(t).replace(/\s*[|\-–—]\s*(play|unblocked|online|free|game).*$/i, "").trim();
    const tries = [
      html.match(/<title[^>]*>([^<]{1,100})<\/title>/i)?.[1],
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{1,100})/i)?.[1],
      html.match(/document\.title\s*=\s*["'`]([^"'`]{1,80})["'`]/)?.[1],
      html.match(/<h1[^>]*>([^<]{1,80})<\/h1>/i)?.[1]
    ];
    for (const t of tries) if (t && !JUNK_TITLE.test(clean(t))) return clean(t);
    // Loader pages often point <base href> at a folder named after the game.
    const base = html.match(/<base[^>]+href=["']([^"']+)["']/i)?.[1];
    const seg = base && base.replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").pop();
    if (seg && !/^(html|games?|assets|files|src|public|main|master|[0-9a-f]{20,}|.*@.*)$/i.test(seg)) return prettify(seg);
    const parts = path.split("/"), file = parts.pop();
    return prettify(/^index\.html?$/i.test(file) && parts.length ? parts.pop() : file);
  }
  function imageFromHtml(html, fileUrl) {
    const og = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i)?.[1];
    if (!og) return "";
    try { return new URL(og, html.match(/<base[^>]+href=["']([^"']+)["']/i)?.[1] || fileUrl).href; } catch { return ""; }
  }

  async function ghApi(path) {
    const res = await fetch("https://api.github.com/" + path, { headers: { Accept: "application/vnd.github+json" } });
    if (res.status === 404) throw new Error("Repo not found — check the name, and that it's public.");
    if (res.status === 403 || res.status === 429) throw new Error("GitHub's hourly limit for this network is used up. Try again later.");
    if (!res.ok) throw new Error(`GitHub returned ${res.status}.`);
    return res.json();
  }

  $("#ghForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const p = parseRepo($("#ghRepo").value);
    if (!p) return toast("Enter it as owner/repo or paste the GitHub link.", true);
    const run = ++gh.run;
    $("#ghLoad").disabled = true; $("#ghLoad").textContent = "Loading…";
    $("#ghList").replaceChildren(); $("#ghBar").hidden = true; gh.sel.clear();
    try {
      const info = await ghApi(`repos/${p.owner}/${p.repo}`);
      Object.assign(gh, { owner: info.owner.login, repo: info.name, ref: p.ref || info.default_branch, blocked: false });
      const tree = await ghApi(`repos/${gh.owner}/${gh.repo}/git/trees/${encodeURIComponent(gh.ref)}?recursive=1`);
      const prefix = p.path ? p.path.replace(/\/+$/, "") + "/" : "";
      const html = tree.tree.filter((t) => t.type === "blob" && /\.html?$/i.test(t.path) && t.path.startsWith(prefix) && !SKIP_DIR.test(t.path.slice(prefix.length)));
      // A folder with an index.html is one game; other pages inside it are part of that game.
      const gameDirs = new Set(html.filter((t) => /(^|\/)index\.html?$/i.test(t.path) && t.path.includes("/")).map((t) => t.path.replace(/\/[^/]+$/, "")));
      const inGameDir = (path) => [...gameDirs].some((d) => path.startsWith(d + "/") && !/(^|\/)index\.html?$/i.test(path.slice(d.length + 1)));
      const files = html.filter((t) => !inGameDir(t.path)).map((t) => t.path);
      if (run !== gh.run) return;
      const have = haveSlugs();
      gh.items = files.map((path) => ({ path, slug: ghSlug(path), name: prettify(path.split("/").pop()), state: have.has(ghSlug(path)) ? "have" : "wait", thumb: "" }));
      const lic = info.license?.spdx_id && info.license.spdx_id !== "NOASSERTION" ? info.license.spdx_id : "none listed";
      $("#ghMeta").textContent = `${gh.owner}/${gh.repo} @ ${gh.ref} · ${files.length} game file${files.length === 1 ? "" : "s"} found · license: ${lic}${tree.truncated ? " · repo is very large, some files may be missing" : ""}`;
      fillGhCats(); $("#ghBar").hidden = !files.length; renderGh();
      if (!files.length) return toast("No .html files found there.", true);
      await checkGhFiles(run);
    } catch (err) { if (run === gh.run) toast(err.message, true); }
    if (run === gh.run) { $("#ghLoad").disabled = false; $("#ghLoad").textContent = "Load games"; }
  });

  // Fetch each file through jsDelivr: proves it loads and gives us its real name.
  async function checkGhFiles(run) {
    const queue = gh.items.filter((x) => x.state === "wait" || x.state === "have");
    let i = 0, done = 0, lastPaint = 0;
    const worker = async () => {
      while (i < queue.length && run === gh.run && !gh.blocked) {
        const it = queue[i++];
        try {
          const res = await fetch(cdnUrl(it.path));
          const text = await res.text();
          if (res.status === 403 && /blocked/i.test(text)) { gh.blocked = true; break; }
          if (!res.ok) { it.state = "bad"; it.why = `HTTP ${res.status}`; }
          else if (text.length < 120 || !/<(script|canvas|iframe|body|html|div)/i.test(text)) { it.state = it.state === "have" ? "have" : "bad"; it.why = "empty or not a game page"; }
          else {
            it.name = nameFromHtml(text, it.path); it.thumb = imageFromHtml(text, cdnUrl(it.path));
            if (it.state !== "have") it.state = "ok";
          }
        } catch { it.state = "bad"; it.why = "couldn't download"; }
        done++;
        if (Date.now() - lastPaint > 400) { lastPaint = Date.now(); renderGh(`Checking files… ${done}/${queue.length}`); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (run !== gh.run) return;
    if (gh.blocked) gh.items.forEach((x) => { if (x.state !== "have") { x.state = "bad"; x.why = "blocked by jsDelivr"; } });
    renderGh();
  }

  function fillGhCats() {
    const cats = [...new Set(["Arcade", "Action", "Puzzle", "Casual", "Sports", "Racing", "Shooting", ...games.map((g) => g.category).filter(Boolean)])].sort();
    $("#ghCat").replaceChildren(...cats.map((c) => { const o = el("option", "", c); o.value = c; return o; }));
    $("#ghCat").value = "Arcade";
  }
  const ghShown = () => {
    const q = $("#ghq").value.trim().toLowerCase(), hideBad = $("#ghHideBad").checked;
    return gh.items.filter((x) => (!hideBad || x.state !== "bad") && (!q || (x.name + " " + x.path).toLowerCase().includes(q)));
  };
  function renderGh(progress) {
    const list = $("#ghList"), shown = ghShown();
    list.replaceChildren();
    if (gh.blocked) list.append(el("div", "warnbox", `jsDelivr (the free CDN games from GitHub are served through) refuses to serve ${gh.owner}/${gh.repo}, so none of its games would load. This usually means the repo was reported to jsDelivr; it can't be imported.`));
    shown.slice(0, 600).forEach((x) => {
      const row = el("div", "ghrow" + (gh.sel.has(x.path) ? " sel" : "") + (x.state === "bad" ? " bad" : x.state === "have" ? " have" : ""));
      const cb = el("input"); cb.type = "checkbox"; cb.checked = gh.sel.has(x.path); cb.disabled = x.state !== "ok";
      cb.onchange = () => { cb.checked ? gh.sel.add(x.path) : gh.sel.delete(x.path); row.classList.toggle("sel", cb.checked); updGhBtn(); };
      const name = el("input", "input name"); name.value = x.name; name.oninput = () => { x.name = name.value; };
      const label = { ok: "Works", wait: "Checking…", bad: x.why || "Won't load", have: "Already added" }[x.state];
      row.append(cb, name, el("div", "path", x.path), el("span", "state " + x.state, label));
      list.append(row);
    });
    if (shown.length > 600) list.append(el("p", "hint", `Showing 600 of ${shown.length} — use the filter to find more.`));
    const c = (s) => gh.items.filter((x) => x.state === s).length;
    $("#ghInfo").textContent = progress || `${c("ok")} working · ${c("bad")} won't load · ${c("have")} already added`;
    updGhBtn();
  }
  function updGhBtn() { const n = gh.sel.size, b = $("#ghImport"); b.textContent = `Import ${n} game${n === 1 ? "" : "s"}`; b.disabled = !n; }
  $("#ghq").addEventListener("input", () => renderGh());
  $("#ghHideBad").addEventListener("change", () => renderGh());
  $("#ghSelNone").addEventListener("click", () => { gh.sel.clear(); renderGh(); });
  // Select all working files, skipping repeats of the same game name (e.g. "-fix" copies).
  $("#ghSelAll").addEventListener("click", () => {
    const names = new Set(gh.items.filter((x) => gh.sel.has(x.path)).map((x) => x.name.toLowerCase()));
    ghShown().forEach((x) => { const k = x.name.toLowerCase(); if (x.state === "ok" && !names.has(k)) { gh.sel.add(x.path); names.add(k); } });
    renderGh();
  });
  $("#ghImport").addEventListener("click", async () => {
    const picks = gh.items.filter((x) => gh.sel.has(x.path) && x.state === "ok");
    const now = Date.now(), cat = $("#ghCat").value;
    const rows = picks.map((x, i) => ({
      slug: x.slug, title: (x.name || prettify(x.path)).slice(0, 120), description: "",
      category: cat, tags: [`${gh.owner}/${gh.repo}`], url: cdnUrl(x.path), thumbnail: x.thumb || "",
      published: true, created_at: new Date(now - i * 1000).toISOString()
    }));
    const b = $("#ghImport"); b.disabled = true; b.textContent = "Importing…";
    let added = 0;
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await sb.from("games").upsert(rows.slice(i, i + 100), { onConflict: "slug", ignoreDuplicates: true });
      if (error) { toast(error.message, true); break; }
      added += Math.min(100, rows.length - i);
    }
    picks.forEach((x) => { if (added) x.state = "have"; });
    gh.sel.clear(); await loadGames(); renderGh();
    if (added) toast(`Added ${added} game${added === 1 ? "" : "s"} — they're live on the site now.`);
  });

  /* ---------- staff (admins) ---------- */
  async function loadStaff() {
    const { data, error } = await sb.from("staff").select("*").order("created_at");
    if (error) return toast(error.message, true);
    const list = $("#staffList"); list.replaceChildren();
    data.forEach((s) => {
      const it = el("div", "item"); const body = el("div", "grow");
      body.append(el("div", "msg", s.email || s.user_id), el("div", "meta", s.role));
      it.append(body);
      if (s.user_id !== me.id) {
        const del = el("button", "ghost-btn", "Remove");
        del.onclick = async () => { if (confirm(`Remove ${s.email} from staff?`) && guard(await sb.from("staff").delete().eq("user_id", s.user_id), "Removed")) loadStaff(); };
        it.append(del);
      }
      list.append(it);
    });
  }
  $("#staffForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { data, error } = await sb.rpc("add_staff", { staff_email: $("#staffEmail").value.trim(), staff_role: $("#staffRole").value });
    if (error) return toast(error.message, true);
    if (data === "no_user") return toast("No account with that email — create it in Supabase → Authentication first.", true);
    toast("Staff added"); $("#staffEmail").value = ""; loadStaff();
  });

  start();
})();
