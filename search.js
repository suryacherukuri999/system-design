/* Find a topic, on every page. It forgives typing mistakes, joined or split words ("loadbalancer", "web socket") and words that a voice keyboard mishears ("cash" for cache).
   The list of all lessons (lessons.js) is loaded when the page is idle or the field is used; it also keeps the side list right after an edit. */
(() => {
  "use strict";
  const SD = window.SDPAGE; if (!SD) return;
  const $ = (s, r = document) => r.querySelector(s), esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const K = 0, TITLE = 1, SUM = 2, WORDS = 3, PART = 4, HEADS = 5, CAPS = 6;

  /* ---------- words ---------- */
  const norm = (t) => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/c\+\+/g, "cpp").replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const LIGHT = new Set("a an the is are was be been do does did how what why when where which who whom to of in on at by for from with without and or vs versus me my mine i we us our you your it its this that these those there about explain show tell teach learn study studying want need help please topic topics lesson lessons page find search can could should would will work works working mean means meaning happen happens use used using uses make makes made get gets let lets give some any all between difference different differences into than then so if system systems design designs designing build building basics introduction overview interview question questions example examples step steps simple".split(" "));
  const SAY = [["my sequel", "mysql"], ["no sequel", "nosql"], ["new sequel", "newsql"], ["sequel", "sql"], ["cash", "cache"], ["cashes", "caches"], ["cashing", "caching"], ["cashed", "cached"], ["catch", "cache"], ["catching", "caching"], ["cue", "queue"], ["cues", "queues"], ["q", "queue"], ["kew", "queue"], ["post grass", "postgres"], ["post gress", "postgres"], ["post gray sequel", "postgres"], ["a sink", "async"], ["a sync", "async"], ["sink", "sync"], ["jot", "jwt"], ["o auth", "oauth"], ["oh auth", "oauth"], ["all auth", "oauth"], ["k8s", "kubernetes"], ["cooper netties", "kubernetes"], ["cuban eddies", "kubernetes"], ["red is", "redis"], ["load balance her", "load balancer"], ["load balances", "load balancer"], ["charting", "sharding"], ["charding", "sharding"], ["sharting", "sharding"], ["shading", "sharding"], ["bloom field her", "bloom filter"], ["bloomfield her", "bloom filter"], ["forum", "quorum"], ["core um", "quorum"], ["pack sauce", "paxos"], ["packs us", "paxos"], ["item potent", "idempotent"], ["item potency", "idempotency"], ["idem potency", "idempotency"], ["through put", "throughput"], ["throw put", "throughput"], ["late and see", "latency"], ["graph queue l", "graphql"], ["rest full", "rest"], ["cough car", "kafka"], ["coffee car", "kafka"], ["elastic", "elasticsearch"], ["laura", "lora"], ["q laura", "qlora"], ["queue laura", "qlora"], ["lama", "llama"], ["single ton", "singleton"], ["you ml", "uml"], ["you m l", "uml"], ["mute x", "mutex"], ["mute ex", "mutex"], ["new tex", "mutex"], ["db", "database"], ["dbs", "databases"], ["lb", "load balancer"], ["auth", "login"], ["ws", "websocket"], ["mq", "message queue"], ["kv", "key value"], ["es", "elasticsearch"], ["pg", "postgres"], ["tiny url", "tinyurl"], ["google drive", "file sync"], ["signing in", "login"], ["sign in", "login"], ["log in", "login"]];
  const stem = (w) => (w.length < 5 ? w.replace(/s$/, "") : w.replace(/(ies|y)$/, "i").replace(/(ings?|ers?|ors?|ed|es|e|s)$/, ""));
  /* Letters to change, add, drop or swap to turn a into b; stops above max. */
  function dist(a, b, max) {
    let p2 = null, p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const c = [i]; let low = i;
      for (let j = 1; j <= b.length; j++) { let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); c.push(v); if (v < low) low = v; }
      if (low > max) return max + 1; p2 = p; p = c;
    }
    return p[b.length];
  }
  /* How well the asked word q fits a lesson's word w: 1 is the same word, 0 has nothing to do with it. last: he may still be typing it. */
  function level(q, w, last) {
    if (q === w) return 1; const a = q.length, b = w.length; if (stem(q) === stem(w) && a > 2 && b > 2) return 0.95;
    if (b > a && w.startsWith(q)) return a > 2 ? (last ? 0.9 : 0.78) : last && a === 2 ? 0.6 : 0;
    if (b > 3 && a > b && q.startsWith(w) && b / a > 0.55) return 0.68;
    let p = 0; while (p < a && p < b && q[p] === w[p]) p++; if (p > 4 && p / Math.max(a, b) >= 0.7) return 0.7;
    if (a > 3 && b > a && w.includes(q)) return 0.55;
    if (a === 3) return b === 3 && dist(q, w, 1) === 1 && [...q].sort().join("") === [...w].sort().join("") ? 0.7 : 0;
    const max = a < 4 ? 0 : a < 6 ? 1 : a < 9 ? 2 : 3; if (!max || b < 3) return 0;
    if (Math.abs(a - b) <= max) { const d = dist(q, w, max); if (d <= max && d < Math.min(a, b) / 2) return 0.82 - 0.13 * d - (q[0] === w[0] ? 0 : 0.12); }
    if (last && a > 4 && b > a) { const d = Math.min(dist(q, w.slice(0, a), max), dist(q, w.slice(0, a + 1), max)); if (d < max || d === 1) return 0.6 - 0.1 * d; }
    return 0;
  }

  /* ---------- the list of lessons ---------- */
  let wait = null, ix = null;
  const load = () => wait || (wait = new Promise((ok) => {
    if (window.SDLIST) return ok(window.SDLIST);
    const s = document.createElement("script"); s.src = "lessons.js"; s.onload = () => ok(window.SDLIST); s.onerror = () => { wait = null; ok(null); }; document.head.append(s);
  }));
  function index(D) {
    const vocab = new Map(), put = (w, r, f) => { let m = vocab.get(w); if (!m) vocab.set(w, (m = new Map())); if ((m.get(r) || 0) < f) m.set(r, f); };
    D.lessons.forEach((l, r) => {
      const add = (t, f, pairs) => { const w = norm(t).split(" ").filter(Boolean); w.forEach((x, i) => { put(x, r, f); if (pairs && i && !LIGHT.has(x) && !LIGHT.has(w[i - 1])) put(w[i - 1] + x, r, f * 0.96); }); };
      add(l[TITLE], 10, 1); add(l[WORDS], 7, 1); add(l[K], 6, 1); l[HEADS].forEach((h) => add(h[1], 5, 1)); add(l[SUM], 3); add(D.parts[l[PART]][0], 2.5); l[CAPS].forEach((c) => add(c, 1.8));
    });
    return { D, vocab, n: D.lessons.length };
  }
  function variants(t) {
    const base = norm(t).replace(/\b(?:[a-z0-9] ){1,5}[a-z0-9]\b/g, (x) => (/^(a|i) [a-z]$/.test(x) ? x : x.replace(/ /g, ""))), out = [base]; let cur = ` ${base} `;
    SAY.forEach(([a, b]) => { if (cur.includes(` ${a} `)) cur = cur.split(` ${a} `).join(` ${b} `); });
    if (cur.trim() !== base) out.push(cur.trim()); return out.filter(Boolean).map((x) => x.split(" "));
  }
  function find(t, open) {
    const { D, vocab, n } = ix, best = new Map();
    variants(t).forEach((words, turn) => {
      const main = words.filter((w) => !LIGHT.has(w)), use = main.length ? main : words, light = main.length ? words.filter((w) => LIGHT.has(w) && w.length > 3) : [], fit = {};
      const hits = (q, last) => { const got = new Map(), seen = {}; vocab.forEach((m, w) => { const v = level(q, w, last); if (!v) return; seen[w] = v; const rare = Math.log(1 + n / m.size) / Math.log(1 + n); m.forEach((f, r) => { const s = v * f * (0.45 + 0.55 * rare); if ((got.get(r) || 0) < s) got.set(r, s); }); }); Object.keys(seen).forEach((w) => { fit[w] = Math.max(fit[w] || 0, seen[w]); }); return got; };
      const per = use.map((w, i) => hits(w, open && i === use.length - 1));
      for (let i = 0; i + 1 < use.length; i++) hits(use[i] + use[i + 1], open && i + 2 === use.length).forEach((s, r) => { [i, i + 1].forEach((j) => { if ((per[j].get(r) || 0) < s * 0.8) per[j].set(r, s * 0.8); }); });
      const soft = light.map((w) => hits(w, false)), phrase = use.join(" "), whole = words.join(" ");
      const all = new Set(); per.forEach((m) => m.forEach((s, r) => all.add(r)));
      all.forEach((r) => {
        const got = per.filter((m) => m.get(r) > 0.9).length, cover = got / use.length; let s = per.reduce((x, m) => x + (m.get(r) || 0), 0) * cover; if (!got) return;
        s += soft.reduce((x, m) => x + 0.06 * (m.get(r) || 0), 0); const T = norm(D.lessons[r][TITLE]); if (T === whole || T === phrase) s += 14; else if (` ${T} `.includes(` ${phrase} `)) s += 6; else if (T.startsWith(phrase)) s += 4; if (use.length > 1 && ` ${norm(D.lessons[r][WORDS])} `.includes(` ${phrase} `)) s += 6; const TW = T.split(" "), run = use.join(""); s -= 0.12 * TW.length;
        if (level(use[0], TW[0]) >= 0.9 || stem(run) === stem(TW[0]) || run === TW[0] + TW[1]) s += 4; let k = 0; while (k < words.length && words[k] === TW[k]) k++; if (k > 2) s += 3 * k;
        if (turn) s *= 0.97; const b = best.get(r); if (!b || b.s < s) best.set(r, { r, s, cover, fit });
      });
    });
    let L = [...best.values()].sort((a, b) => b.s - a.s); if (!L.length) return [];
    const full = Math.max(...L.map((x) => x.cover)); L = L.filter((x) => x.cover >= full - 0.34 && x.s > L[0].s * 0.34).slice(0, 8);
    return L.map(({ r, fit }) => { const l = D.lessons[r]; return Object.assign({ key: l[K], title: l[TITLE], part: l[PART], fit }, place(l, fit)); });
  }
  /* Where on the page the words stand: a section, a picture, or the page as a whole. */
  function place(l, fit) {
    const sum = (t) => { const seen = new Set(); let s = 0; norm(t).split(" ").forEach((w) => { if (fit[w] && !seen.has(w) && !LIGHT.has(w)) { seen.add(w); s += fit[w]; } }); return s; };
    const top = Math.max(sum(l[TITLE]), 0.9 * sum(l[WORDS])), pick = (L, t) => L.reduce((b, x, i) => { const s = sum(t(x)); return s > b.s + 0.01 ? { s, i } : b; }, { s: 0, i: -1 }), h = pick(l[HEADS], (x) => x[1]), c = pick(l[CAPS], (x) => x);
    if (h.i >= 0 && h.s > top + 0.2 && h.s >= c.s - 0.4) return { id: l[HEADS][h.i][0], at: "Part: " + l[HEADS][h.i][1] };
    if (c.i >= 0 && c.s > top + 0.45) return { id: "picture-" + (c.i + 1), at: "Picture: " + l[CAPS][c.i] };
    return { id: "", at: l[SUM] };
  }

  /* ---------- the field and its results ---------- */
  const mark = (t, fit) => String(t).split(/([A-Za-z0-9À-ɏ]+)/).map((x, i) => (i % 2 && fit[norm(x)] > 0.5 && !LIGHT.has(norm(x)) ? `<mark>${esc(x)}</mark>` : esc(x))).join("");
  let on = -1;
  const F = () => $("#find"), H = () => $("#hits"), opts = () => [...document.querySelectorAll("#hits [role=option]")];
  const shut = () => { const f = F(), h = H(); if (!f) return; h.hidden = true; f.setAttribute("aria-expanded", "false"); f.removeAttribute("aria-activedescendant"); on = -1; };
  const light = (i) => { const o = opts(); if (!o.length) return; on = (i + o.length) % o.length; o.forEach((x, n) => x.setAttribute("aria-selected", String(n === on))); F().setAttribute("aria-activedescendant", "hit-" + on); o[on].scrollIntoView({ block: "nearest" }); };
  async function draw() {
    const f = F(), h = H(), t = f.value; if (norm(t).length < 2) { shut(); return; }
    if (!ix) { h.innerHTML = '<p class="hnote">One moment ...</p>'; h.hidden = false; const D = await load(); if (!D) { h.innerHTML = '<p class="hnote">The list of lessons did not load. Please try again.</p>'; return; } ix = ix || index(D); if (F().value !== t) return draw(); }
    const L = find(t, !/\s$/.test(t)), ask = (cls) => `<a class="asklink togpt ${cls}" data-free="${esc(t.trim())}" href="https://chatgpt.com/" target="_blank" rel="noopener">Ask ChatGPT about “${esc(t.trim())}”</a>`; on = -1; f.removeAttribute("aria-activedescendant");
    h.innerHTML = L.length ? L.map((x, i) => `<a class="hit" role="option" aria-selected="false" id="hit-${i}" href="${esc(SD.link(x.key, x.id))}"><b>${mark(x.title, x.fit)}</b><span>${mark(x.at, x.fit)}</span><i>${esc(ix.D.parts[x.part][0])}</i></a>`).join("") + `<p class="hnote">Not what you want? ${ask("")}</p>` : `<p class="hnote">No lesson fits “${esc(t.trim())}”. Try one word, or: ${ask("")}</p>`;
    h.hidden = false; h.scrollTop = 0; f.setAttribute("aria-expanded", "true");
  }
  const seek = (yes) => { const t = $(".top"); if (!t) return; t.classList.toggle("seeking", yes); const b = $("#seek"); if (b) b.setAttribute("aria-expanded", String(yes)); if (yes) F().focus(); else shut(); };
  document.addEventListener("input", (e) => { if (e.target.id === "find") draw(); });
  document.addEventListener("focusin", (e) => { if (e.target.id === "find") { load(); if (e.target.value) draw(); } else if (!e.target.closest(".seekbox")) shut(); });
  document.addEventListener("click", (e) => { if (e.target.closest("#seek")) return seek(!$(".top").classList.contains("seeking")); const a = e.target.closest(".hit"); if (a) { shut(); seek(false); if (F()) F().value = ""; return; } if (!e.target.closest(".seekbox")) shut(); });
  document.addEventListener("keydown", (e) => {
    const f = F(); if (!f) return;
    if (e.target !== f) { if (e.key === "/" && !e.metaKey && !e.ctrlKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.target.isContentEditable) { e.preventDefault(); if (getComputedStyle($("#seek") || f).display !== "none" && $("#seek")) seek(true); f.focus(); f.select(); } return; }
    if (e.key === "ArrowDown") { e.preventDefault(); light(on + 1); } else if (e.key === "ArrowUp") { e.preventDefault(); light(on - 1); } else if (e.key === "Enter") { e.preventDefault(); const o = opts(); if (o.length) o[Math.max(on, 0)].click(); } else if (e.key === "Escape") { if (H().hidden) { f.value = ""; seek(false); f.blur(); } else shut(); }
  });

  /* ---------- the side list, "Lesson 5 of 280" and Next follow the list, so that an edited or new lesson shows up everywhere at once ---------- */
  function follow(D) {
    const me = document.body.dataset.key, i = D.lessons.findIndex((l) => l[K] === me), ol = $(".side ol"); if (i < 0 || !ol) return;
    const part = D.lessons[i][PART], sib = D.lessons.map((l, n) => [l, n]).filter(([l]) => l[PART] === part), now = [...ol.querySelectorAll("a")].map((a) => a.dataset.k + "|" + a.lastElementChild.textContent + "|" + a.dataset.n).join("\n"), want = sib.map(([l, n]) => `${l[K]}|${l[TITLE]}|${n + 1}`).join("\n");
    if (now === want) return;
    ol.innerHTML = sib.map(([l, n]) => `<li><a href="${esc(SD.link(l[K]))}" data-k="${esc(l[K])}" data-n="${n + 1}"${l[K] === me ? ' aria-current="page"' : ""}><span class="n">${n + 1}</span><span>${esc(l[TITLE])}</span></a></li>`).join("");
    const w = $(".where"), nav = $(".pn"), p = D.lessons[i - 1], x = D.lessons[i + 1]; if (w) w.textContent = w.textContent.replace(/^Lesson \d+ of \d+/, `Lesson ${i + 1} of ${D.lessons.length}`);
    if (nav) nav.innerHTML = (p ? `<a href="${esc(SD.link(p[K]))}"><span>Previous</span>${esc(p[TITLE])}</a>` : "") + (x ? `<a class="nx" href="${esc(SD.link(x[K]))}"><span>Next</span>${esc(x[TITLE])}</a>` : ""); SD.paint();
  }
  const later = window.requestIdleCallback || ((f) => setTimeout(f, 1200));
  SD.onmount = () => { shut(); if (F() || $(".side")) later(() => load().then((D) => { if (D) follow(D); })); };
  SD.search = { find: async (t) => { const D = await load(); ix = ix || index(D); return find(t, false); }, load, norm, reset: (D) => { wait = Promise.resolve(D); ix = null; } };
  if (!document.body.hasAttribute("data-artifact")) SD.onmount();
})();
