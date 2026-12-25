/* Runs on every page: Ask ChatGPT (the whole page goes along: text and every picture in words), Listen, Done ticks, the Edit button of the owner. The search is in search.js.
   mount() sets up the page that is showing. The website calls it once; the one-page version (artifact.js) calls it for every lesson. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const KEY = (document.body.dataset.site || "sd-guide") + "-done"; let done = {};
  try { done = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(done)); } catch (e) {} if (SD.onkeep) SD.onkeep(); };
  const toast = (t) => { let e = $(".toast"); if (!e) { e = document.createElement("div"); e.className = "toast"; e.setAttribute("role", "status"); document.body.append(e); } e.textContent = t; clearTimeout(toast.t); toast.t = setTimeout(() => e.remove(), 3200); };
  const squash = (s) => String(s || "").replace(/\s+/g, " ").trim();

  /* The page as plain text: headings, text, lists, tables, and each picture's full description in its place. less 1: without the questions at the end; less 2: long code only named. */
  function pageText(less = 0) {
    const out = [], L = $("#lesson"); if (!L) return ""; const code = (t) => (less > 1 && t.length > 400 ? `[code, ${t.split("\n").length} lines: see the page]` : t); let skip = false;
    out.push("# " + squash($("h1").textContent), squash($(".sum") && $(".sum").textContent), "");
    const walk = (el) => {
      if (less && el.classList.contains("sech")) skip = $("h2", el).id === "check-yourself"; if (skip) return;
      if (el.classList.contains("sech")) { out.push("", "## " + squash($("h2", el).textContent)); return; }
      if (el.tagName === "H3") { out.push("### " + squash(el.textContent)); return; }
      if (el.tagName === "FIGURE") { const w = $(".vh", el); out.push(`[PICTURE: ${squash($("figcaption", el).textContent)} ${w ? squash(w.textContent) : ""}]`); return; }
      if (el.tagName === "UL" || el.tagName === "OL") { $$(":scope > li", el).forEach((li, i) => out.push((el.tagName === "OL" ? i + 1 + ". " : "- ") + squash(li.textContent))); return; }
      if (el.tagName === "PRE") { out.push(code(el.textContent.trimEnd())); return; }
      if (el.classList.contains("code2")) { const p = $("pre:not([hidden])", el); out.push(`(${p.dataset.lang})`, code(p.textContent.trimEnd())); return; }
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
  function prompt(ask, less, first) {
    return `${ask}\n\nI am a beginner learning ${document.body.dataset.topic || "system design"}. Below is the whole page I am reading: all of its text, and every picture on it written out in words. The page is also here: ${url()}${first ? `\n\n===== THE PART I ASK ABOUT =====\n${first}` : ""}\n\n===== THE PAGE =====\n${pageText(less)}\n===== END OF THE PAGE =====`;
  }
  /* A ChatGPT link carries about 14,000 characters (tested: 13,932 arrive, 16,000 do not). Nearly every page fits as it is; a longer one goes without its questions, then without long code, and at last cut at the end with the asked part put first. */
  const ROOM = 13900;
  function gpt(ask, a) {
    let t = prompt(ask, 0); for (let n = 1; t.length > ROOM && n < 3; n++) t = prompt(ask, n);
    if (t.length > ROOM) { t = prompt(ask, 2, about(a)); t = t.slice(0, ROOM - 60) + "\n[the rest of the page is at the address above]"; }
    return "https://chatgpt.com/?q=" + encodeURIComponent(t);
  }
  /* The words of the section or the picture that a small link belongs to. */
  function about(a) {
    if (!a) return ""; const f = a.closest("figure"); if (f) return squash(`${$("figcaption", f).textContent} ${($(".vh", f) || {}).textContent || ""}`).slice(0, 3000);
    const h = a.closest(".sech"); if (!h) return ""; const o = []; for (let e = h.nextElementSibling; e && !e.classList.contains("sech"); e = e.nextElementSibling) o.push(squash(e.textContent)); return o.join("\n").slice(0, 5000);
  }
  const askOf = (a) => {
    if (a.id === "askGo") { const q = squash($("#askText").value); return q || "Please explain the main idea of this page in simpler words, step by step, with one everyday example."; }
    const part = a.dataset.part, pic = a.dataset.pic, free = a.dataset.free;
    if (free) return `Please explain "${free}" to me in simple words, step by step, with one everyday example and one small drawing made of text. I am a beginner learning ${document.body.dataset.topic || "system design"} for job interviews.`;
    if (part) return `Please explain the part "${part}" of this page in simpler words, step by step, with an everyday example. Then ask me one question to check that I understood.`;
    if (pic) return `Please explain this picture from the page to me step by step, in simple words: "${pic}".`;
    return a.dataset.ask;
  };
  ["pointerdown", "touchstart", "focusin", "contextmenu", "click"].forEach((ev) => document.addEventListener(ev, (e) => { const a = e.target.closest && e.target.closest("a.togpt"); if (a) a.href = a.dataset.free ? "https://chatgpt.com/?q=" + encodeURIComponent(askOf(a)) : gpt(askOf(a), a); }, { capture: true, passive: true }));
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("#copyPage"); if (!b) return;
    try { await navigator.clipboard.writeText(prompt("Please help me understand this page.")); toast("Copied. Paste it into any chat."); } catch (x) { toast("Your browser did not allow copying."); }
  });
  const SD = window.SDPAGE = { pageText, gpt, prompt, mount, paint, onkeep: null, onmount: null, get done() { return done; }, set done(d) { done = d || {}; try { localStorage.setItem(KEY, JSON.stringify(done)); } catch (e) {} paint(); } };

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
  SD.link = (k, id) => k + ".html" + (id ? "#" + id : "");
  document.addEventListener("click", (e) => { if (!e.target.closest("#done")) return; const me = document.body.dataset.key; if (done[me]) delete done[me]; else done[me] = 1; keep(); paint(); });
  document.addEventListener("change", (e) => { const c = e.target.closest(".rows input[data-k]"); if (!c) return; if (c.checked) done[c.dataset.k] = 1; else delete done[c.dataset.k]; keep(); paint(); });

  /* The Edit and New lesson buttons: only in the browser that keeps the owner's key (see edit.js). Edit opens the place that is on the screen. */
  const owner = () => { let k = ""; try { k = localStorage.getItem("gh-key") || ""; } catch (e) {} $$(".owner").forEach((b) => { b.hidden = !k; }); };
  document.addEventListener("click", (e) => { const a = e.target.closest("a#edit"); if (!a) return; const h = $$("#lesson h2").filter((x) => x.getBoundingClientRect().top < 220).pop(); a.href = `edit.html#${document.body.dataset.key}${h && scrollY > 300 ? "/" + h.id : ""}`; }, true);

  document.addEventListener("click", (e) => { const b = e.target.closest("#openAll"); if (!b) return; const open = b.textContent.startsWith("Open"); $$(".part").forEach((p) => { p.open = open; }); b.textContent = open ? "Close all chapters" : "Open all chapters"; });

  /* Code in two languages: one press switches the whole page, and the choice is kept. */
  let lang = ""; try { lang = localStorage.getItem("code-language") || ""; } catch (e) {}
  const speak2 = () => { if (lang) $$(".code2").forEach((c) => { if (!$(`pre[data-lang="${lang}"]`, c)) return; $$("pre", c).forEach((p) => { p.hidden = p.dataset.lang !== lang; }); $$(".ctabs button", c).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang))); }); };
  document.addEventListener("click", (e) => { const b = e.target.closest(".ctabs button"); if (!b) return; const y = b.getBoundingClientRect().top; lang = b.dataset.lang; try { localStorage.setItem("code-language", lang); } catch (x) {} speak2(); scrollBy(0, b.getBoundingClientRect().top - y); });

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
        else if (el.tagName === "PRE" || el.classList.contains("code2")) return;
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

  function mount() { quiet(); ear(); paint(); speak2(); swipe(); owner(); if (SD.onmount) SD.onmount(); if (document.fonts) document.fonts.ready.then(swipe); }
  if (!document.body.hasAttribute("data-artifact")) mount();
})();
