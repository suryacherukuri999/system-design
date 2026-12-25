/* Runs on every page: Ask Claude (the whole page goes along: text and every picture in words), Listen, Done ticks, search.
   mount() sets up the page that is showing. The website calls it once; the Claude artifact (artifact.js) calls it for every lesson. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const KEY = "sd-guide-done"; let done = {};
  try { done = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(done)); } catch (e) {} if (SD.onkeep) SD.onkeep(); };
  const toast = (t) => { let e = $(".toast"); if (!e) { e = document.createElement("div"); e.className = "toast"; e.setAttribute("role", "status"); document.body.append(e); } e.textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => e.remove(), 3200); };
  const squash = (s) => String(s || "").replace(/\s+/g, " ").trim();

  /* The page as plain text: headings, text, lists, tables, and each picture's full description in its place. */
  function pageText() {
    const out = [], L = $("#lesson"); if (!L) return "";
    out.push("# " + squash($("h1").textContent), squash($(".sum") && $(".sum").textContent), "");
    const walk = (el) => {
      if (el.classList.contains("sech")) { out.push("", "## " + squash($("h2", el).textContent)); return; }
      if (el.tagName === "H3") { out.push("### " + squash(el.textContent)); return; }
      if (el.tagName === "FIGURE") { const w = $(".vh", el); out.push(`[PICTURE: ${squash($("figcaption", el).textContent)} ${w ? squash(w.textContent) : ""}]`); return; }
      if (el.tagName === "UL" || el.tagName === "OL") { $$(":scope > li", el).forEach((li, i) => out.push((el.tagName === "OL" ? i + 1 + ". " : "- ") + squash(li.textContent))); return; }
      if (el.tagName === "PRE") { out.push(el.textContent.trimEnd()); return; }
      if (el.classList.contains("tbl")) { $$("tr", el).forEach((r) => out.push($$("th, td", r).map((c) => squash(c.textContent)).join(" | "))); return; }
      if (el.classList.contains("box")) { out.push(`(${squash($("h4", el).textContent)}) ` + $$("p", el).map((p) => squash(p.textContent)).join(" ")); return; }
      if (el.classList.contains("quiz")) { $$("details", el).forEach((d) => out.push("Q: " + squash($("summary", d).textContent), "A: " + squash($("p", d).textContent))); return; }
      if (el.classList.contains("say")) { $$("li", el).forEach((li) => out.push("- " + squash(li.textContent))); return; }
      out.push(squash(el.textContent));
    };
    [...L.children].forEach(walk);
    return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  const url = () => { const c = $('link[rel="canonical"]'); return c ? c.href : location.href.split("#")[0]; };
  function prompt(ask) {
    return `${ask}\n\nI am a beginner learning system design. Below is the whole page I am reading: all of its text, and every picture on it written out in words. The page is also here: ${url()}\n\n===== THE PAGE =====\n${pageText()}\n===== END OF THE PAGE =====`;
  }
  /* A claude.ai link takes about 55,000 characters once encoded; every lesson fits, and this keeps it so. */
  function claude(ask) {
    let t = prompt(ask), u = "https://claude.ai/new?q=" + encodeURIComponent(t);
    while (u.length > 54000) { t = t.slice(0, Math.floor(t.length * 0.95)); u = "https://claude.ai/new?q=" + encodeURIComponent(t); }
    return u;
  }
  const askOf = (a) => {
    if (a.id === "askGo") { const q = squash($("#askText").value); return q || "Please explain the main idea of this page in simpler words, step by step, with one everyday example."; }
    const part = a.dataset.part, pic = a.dataset.pic;
    if (part) return `Please explain the part "${part}" of this page in simpler words, step by step, with an everyday example. Then ask me one question to check that I understood.`;
    if (pic) return `Please explain this picture from the page to me step by step, in simple words: "${pic}".`;
    return a.dataset.ask;
  };
  ["pointerdown", "touchstart", "focusin", "contextmenu", "click"].forEach((ev) => document.addEventListener(ev, (e) => { const a = e.target.closest && e.target.closest("a.toclaude"); if (a) a.href = claude(askOf(a)); }, { capture: true, passive: true }));
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("#copyPage"); if (!b) return;
    try { await navigator.clipboard.writeText(prompt("Please help me understand this page.")); toast("Copied. Paste it into any chat."); } catch (x) { toast("Your browser did not allow copying."); }
  });
  const SD = window.SDPAGE = { pageText, claude, prompt, mount, onkeep: null, get done() { return done; }, set done(d) { done = d || {}; try { localStorage.setItem(KEY, JSON.stringify(done)); } catch (e) {} paint(); } };

  /* Done ticks: kept in this browser. */
  function paint() {
    const me = document.body.dataset.key, bd = $("#done");
    if (bd) { bd.classList.toggle("on", !!done[me]); bd.setAttribute("aria-pressed", String(!!done[me])); $("span", bd).textContent = done[me] ? "Done ✓" : "Mark done"; }
    $$(".side a[data-k]").forEach((a) => { a.classList.toggle("done", !!done[a.dataset.k]); $(".n", a).textContent = done[a.dataset.k] ? "✓" : a.dataset.n; });
    const all = $$(".rows input[data-k]");
    if (all.length) {
      all.forEach((c) => { c.checked = !!done[c.dataset.k]; });
      const n = all.filter((c) => c.checked).length, next = all.find((c) => !c.checked), go = $("#go");
      $("#meter i").style.width = (100 * n) / all.length + "%"; $("#count").textContent = `${n} of ${all.length} lessons done`;
      const parts = $$(".part"), rows = (p) => $$(".rows input[data-k]", p);
      parts.forEach((p) => { const r = rows(p), k = r.filter((c) => c.checked).length; p.classList.toggle("full", k === r.length); $(".pc", p).textContent = k ? `${k} of ${r.length} done` : `${r.length} lessons`; });
      if (!parts.some((p) => p.open)) { const p = parts.find((x) => rows(x).some((c) => !c.checked)); if (p) p.open = true; }
      if (go && next) { go.href = SD.link(next.dataset.k); go.textContent = n ? `Continue: ${next.dataset.t}` : `Start with lesson 1: ${next.dataset.t}`; }
    }
  }
  SD.link = (k) => k + ".html";
  document.addEventListener("click", (e) => { if (!e.target.closest("#done")) return; const me = document.body.dataset.key; if (done[me]) delete done[me]; else done[me] = 1; keep(); paint(); });
  document.addEventListener("change", (e) => { const c = e.target.closest(".rows input[data-k]"); if (!c) return; if (c.checked) done[c.dataset.k] = 1; else delete done[c.dataset.k]; keep(); paint(); });

  /* Search on the contents page. */
  document.addEventListener("input", (e) => {
    const find = e.target.closest("#find"); if (!find) return;
    const q = find.value.toLowerCase().split(/\s+/).filter(Boolean); let any = false;
    $$(".part").forEach((p) => { let n = 0; $$(".rows li", p).forEach((li) => { const ok = q.every((w) => li.dataset.w.includes(w)); li.hidden = !ok; if (ok) n++; }); p.hidden = !n; p.open = !!(q.length && n); any = any || n; });
    $$(".phase").forEach((h) => { let e = h.nextElementSibling, n = 0; while (e && e.classList.contains("part")) { if (!e.hidden) n++; e = e.nextElementSibling; } h.hidden = !n; });
    $("#none").hidden = !!any; if (!q.length) paint();
  });
  document.addEventListener("click", (e) => { const b = e.target.closest("#openAll"); if (!b) return; const open = b.textContent.startsWith("Open"); $$(".part").forEach((p) => { p.open = open; }); b.textContent = open ? "Close all chapters" : "Open all chapters"; });

  /* Wide pictures on small screens: say that they swipe. */
  const swipe = () => $$("figure.dia .scroll").forEach((s) => s.parentElement.classList.toggle("swipe", s.scrollWidth > s.clientWidth + 6));
  addEventListener("resize", swipe);

  /* Listen: the browser's own voice reads the page and marks the part it is on. */
  const syn = window.speechSynthesis; let quiet = () => {}, ear = () => {};
  if (syn && window.SpeechSynthesisUtterance) {
    let q = [], at = 0, on = false, rate = 1, held = false, gen = 0; const RATES = [1, 1.2, 1.4, 0.85];
    try { rate = Number(localStorage.getItem("sd-guide-rate")) || 1; } catch (e) {}
    const voice = () => { const v = syn.getVoices().filter((x) => /^en/i.test(x.lang)); return v.find((x) => /Samantha|Ava|Allison|Google US English|Microsoft (Aria|Jenny)/i.test(x.name)) || v.find((x) => x.default) || v[0] || null; };
    const collect = () => {
      const o = [[$("h1"), squash($("h1").textContent)], [$(".sum"), squash($(".sum").textContent)]];
      [...$("#lesson").children].forEach((el) => {
        if (el.tagName === "FIGURE") o.push([el, "Picture. " + squash($("figcaption", el).textContent)]);
        else if (el.classList.contains("sech")) o.push([el, squash($("h2", el).textContent)]);
        else if (el.tagName === "PRE") return;
        else if (el.classList.contains("quiz")) $$("details", el).forEach((d) => o.push([d, `Question. ${squash($("summary", d).textContent)} Answer. ${squash($("p", d).textContent)}`]));
        else if (el.classList.contains("tbl")) $$("tbody tr", el).forEach((r) => o.push([r, $$("td", r).map((c) => squash(c.textContent)).join(". ")]));
        else if (/^(UL|OL)$/.test(el.tagName)) $$(":scope > li", el).forEach((li) => o.push([li, squash(li.textContent)]));
        else o.push([el, squash(el.textContent)]);
      });
      return o.filter((x) => x[1]);
    };
    const clear = () => $$(".reading").forEach((e) => e.classList.remove("reading"));
    const bar = document.createElement("div"); bar.className = "player"; bar.hidden = true;
    bar.innerHTML = '<button data-a="back">Back</button><button data-a="hold">Pause</button><button data-a="next">Next</button><button data-a="rate">Speed</button><button data-a="stop">Stop</button>'; document.body.append(bar);
    const say = () => {
      const g = ++gen; syn.cancel(); clear(); if (!on) return; if (at >= q.length) return stop();
      const [el, t] = q[at]; el.classList.add("reading"); el.scrollIntoView({ block: "center" });
      const parts = t.match(/[^.!?]+[.!?]*\s*/g) || [t]; let i = 0;
      const go = () => { if (g !== gen || !on) return; if (i >= parts.length) { at++; say(); return; } const u = new SpeechSynthesisUtterance(parts[i++]); u.rate = rate; u.lang = "en-US"; const v = voice(); if (v) u.voice = v; u.onend = go; u.onerror = () => { if (g === gen) go(); }; syn.speak(u); };
      go();
    };
    const stop = () => { on = false; held = false; gen++; syn.cancel(); clear(); bar.hidden = true; const lb = $("#listen"); if (lb) $("span", lb).textContent = "Listen"; };
    const lab = () => { $('[data-a="rate"]', bar).textContent = `Speed ${rate}×`; $('[data-a="hold"]', bar).textContent = held ? "Play" : "Pause"; }; lab();
    quiet = () => { if (on) stop(); }; ear = () => { const lb = $("#listen"); if (lb) lb.hidden = false; };
    document.addEventListener("click", (e) => { const lb = e.target.closest("#listen"); if (!lb) return; if (on) return stop(); q = collect(); const y = scrollY; at = Math.max(0, y < 300 ? 0 : q.findIndex(([el]) => el.getBoundingClientRect().bottom > 90)); on = true; held = false; bar.hidden = false; $("span", lb).textContent = "Stop"; lab(); say(); });
    bar.addEventListener("click", (e) => { const a = e.target.dataset.a; if (a === "stop") stop(); if (a === "next") { at++; held = false; say(); } if (a === "back") { at = Math.max(0, at - 1); held = false; say(); } if (a === "hold") { held = !held; if (held) { gen++; syn.cancel(); } else say(); } if (a === "rate") { rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length]; try { localStorage.setItem("sd-guide-rate", String(rate)); } catch (x) {} if (!held) say(); } lab(); });
    addEventListener("pagehide", () => syn.cancel());
  }

  function mount() { quiet(); ear(); paint(); swipe(); if (document.fonts) document.fonts.ready.then(swipe); }
  if (!document.body.hasAttribute("data-artifact")) mount();
})();
