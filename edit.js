/* The edit page. Everybody can open it, only the owner can save: saving needs a GitHub key, which is kept in this browser alone and is sent to GitHub alone.
   A lesson is one text file (src/<name>.md). It is shown here part by part as it looks on the page; every part can be changed, moved or deleted, and new ones added.
   Publish writes the text, the finished page, the search list and the first page in one step. The drawer (engine.js) is the same one that made the pages. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], { esc, plain } = SDE, SD = window.SDPAGE;
  const B = document.body.dataset, REPO = B.repo, BASE = B.base, SITE = B.title, BRANCH = new URLSearchParams(location.search).get("branch") || "main", API = `https://api.github.com/repos/${REPO}`;
  const main = $("#main"), stateBox = $("#state"), YT = "https://www.youtube.com/watch?v=";
  let D = window.SDLIST || { parts: [], lessons: [] }, key = "", T = null, busy = false;
  const store = { get: (k) => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }, set: (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); return true; } catch (e) { return false; } } };
  key = store.get("gh-key"); const DRAFT = `draft:${B.site}:`;
  const state = (t, cls = "", html = "") => { stateBox.hidden = !t && !html; stateBox.className = "state " + cls; stateBox.innerHTML = html || esc(t); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------- GitHub ---------- */
  const WHY = { 401: "GitHub does not know this key (any more). Please make a new one.", 403: "This key may not change these pages. Please make a new key and tick this page's repository.", 404: "GitHub cannot find that." };
  async function gh(path, o = {}) {
    let r; try { r = await fetch(API + path, { method: o.method || (o.body ? "POST" : "GET"), cache: "no-store", headers: { Authorization: "Bearer " + key, Accept: o.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, body: o.body ? JSON.stringify(o.body) : undefined }); }
    catch (e) { const x = new Error("There is no connection to GitHub right now. Your changes are safe in this browser. Please try again."); x.status = 0; throw x; }
    if (!r.ok) { const x = new Error(WHY[r.status] || `GitHub answered with an error (${r.status}). Your changes are safe in this browser. Please try again.`); x.status = r.status; throw x; }
    return o.raw ? r.text() : r.json();
  }
  const from64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
  const file = (p, ref) => gh(`/contents/${p}?ref=${ref || BRANCH}`).then((f) => ({ sha: f.sha, text: from64(f.content) }));
  const raw = (p, ref) => gh(`/contents/${p}?ref=${ref || BRANCH}`, { raw: true });
  const shaOf = (p, ref) => gh(`/contents/${p}?ref=${ref || BRANCH}`).then((f) => f.sha, (e) => { if (e.status === 404) return null; throw e; });

  /* ---------- the key ---------- */
  const MAKE = `https://github.com/settings/personal-access-tokens/new?name=Study+pages&description=Edit+my+study+pages&target_name=${REPO.split("/")[0]}&expires_in=366&contents=write`;
  function askKey(msg) {
    bar(false); state("");
    main.innerHTML = `<section class="keybox"><h1>Only the owner can edit</h1><p>Everybody can read these lessons. To change them, this browser needs a key from the owner's GitHub account. It is made once and works for all the study pages.</p>
<ol><li><p><b>Make the key.</b> The form is filled in already. Under <b>Repository access</b> choose <b>Only select repositories</b> and tick the study pages. Then press <b>Generate token</b> at the bottom, and copy the key.</p><p style="margin-top:12px"><a class="btn" href="${MAKE}" target="_blank" rel="noopener">Make the key on GitHub</a></p></li>
<li><label for="key"><span><b>Paste the key here.</b></span><input id="key" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_ ..."></label><p class="err" id="keyErr" style="margin-top:10px"${msg ? "" : " hidden"}>${esc(msg || "")}</p><p style="margin-top:12px"><button class="btn solid" id="keep" type="button">Open the edit page</button></p></li></ol>
<p>The key stays in this browser and goes only to GitHub. Nobody else can see it, and without it nobody can save anything.</p></section>`;
  }
  async function useKey() {
    const v = $("#key").value.trim(), er = $("#keyErr"), b = $("#keep"); er.hidden = true; if (!v) { er.textContent = "Please paste the key first."; er.hidden = false; return; }
    b.disabled = true; b.textContent = "Checking ..."; key = v;
    try { await gh("/git/blobs", { body: { content: "Is this key allowed to write?", encoding: "utf-8" } }); store.set("gh-key", v); route(); }
    catch (e) { key = ""; er.textContent = e.message; er.hidden = false; b.disabled = false; b.textContent = "Open the edit page"; }
  }

  /* ---------- the parts of a lesson ---------- */
  const typeOf = (l) => (/^::/.test(l) ? "pic" : /^!\[/.test(l) ? "photo" : /^###\s/.test(l) ? "h3" : /^##\s/.test(l) ? "h2" : /^```/.test(l) ? "code" : /^>\s*(tip|warn|note|ex)\s*:/.test(l) ? "box" : /^\?\?/.test(l) ? "ask" : /^!!/.test(l) ? "say" : /^\|/.test(l) ? "table" : /^-\s/.test(l) ? "ul" : /^\d+\.\s/.test(l) ? "ol" : "text");
  const lines = () => T.text.split("\n"), metaEnd = (L) => { const i = L.findIndex((l) => l.trim() === "---"); return i < 0 ? L.length : i; };
  const metaOf = (t) => SDE.parse(t.split("\n").slice(0, metaEnd(t.split("\n")) + 1).join("\n")).meta;
  function setMeta(o) {   // o: name -> new value, or null to take the line away; video is a list of lines
    const L = lines(), e = metaEnd(L), keep = L.slice(0, e).filter((l) => { const m = l.match(/^(\w+):/); return !(m && m[1] in o); }), add = [];
    Object.entries(o).forEach(([k, v]) => { if (Array.isArray(v)) v.forEach((x) => add.push(`${k}: ${x}`)); else if (v !== null && v !== "") add.push(`${k}: ${String(v).replace(/\s*\n\s*/g, " ").trim()}`); });
    const order = ["title", "sum", "words"], all = keep.concat(add).sort((a, b) => { const r = (x) => { const i = order.indexOf(x.split(":")[0]); return i < 0 ? 9 : i; }; return r(a) - r(b); }); return all.concat("---", L.slice(e + 1)).join("\n");
  }
  /* Free text becomes parts: every new line is a paragraph of its own; list, table and box lines stay together. */
  function tidy(t) {
    const out = []; let fence = ""; const same = (a, b) => [/^-\s/, /^\d+\.\s/, /^\|/, /^>/].some((r) => r.test(a) && r.test(b));
    t.replace(/\r/g, "").split("\n").forEach((l) => {
      const s = l.trimEnd(), p = out[out.length - 1]; if (fence) { out.push(s); if (s.trim() === fence) fence = ""; return; } if (!s.trim()) return;
      if (p !== undefined && !same(p, s) && !(/^\?\?/.test(p))) out.push(""); out.push(s.trim()); if (/^::\w/.test(s)) fence = "::"; else if (/^```/.test(s)) fence = "```";
    });
    return out;
  }

  /* ---------- the forms: one per kind of part. read() gives the new lines ---------- */
  const BOX = { ex: "Everyday example (violet)", tip: "Remember (green)", warn: "Watch out (amber)", note: "Good to know (blue)" };
  const CODE = [["java", "Java"], ["python", "Python"], ["sql", "SQL"], ["json", "JSON"], ["http", "HTTP"], ["bash", "Terminal"], ["javascript", "JavaScript"], ["", "Plain"]];
  const PIC = {
    flow: ["Boxes and arrows", "First the boxes, with | between them: Name:kind@column,row. Kinds: c person or device, s server, hl main part (red), lb traffic splitter, db database, cache, q queue, st storage, w worker, ok good, bad problem, p question, t plain text. Then one arrow per line: A > B: what happens. ~> is dashed, => red, +> green, <> both ways. ^ starts a new line inside a box.", "Person:c@0,0 | Server:s@1,0 | Database:db@2,0\nPerson > Server: asks\nServer > Database: looks it up\nDatabase ~> Server: answer"],
    seq: ["Who says what to whom", "First line: who talks, with | between them. They are counted from 0. Then one message per line: 0>1: message || what it means in plain words. ~> is dashed, => red, +> green, x> gets lost. 0: text is a step that somebody does alone. --- text is a band across the picture.", "Browser | Server\n0>1: GET /page || The browser asks for a page\n1: finds the page\n1>0: 200 OK || Here it is"],
    steps: ["Numbered steps", "One step per line: title | what happens | small label. The last two may be left out.", "Ask | The browser asks for the page | 1 ms\nLook | The server looks in its memory\nAnswer | The page comes back"],
    cells: ["A row of small boxes", "row Name: a, b:ok, c:hot. Every comma starts a new box. Colours: ok green, hot red, warm amber, cool blue, new violet, dim grey. brace 0-1: text puts a bracket above, ptr 2: text a pointer, note: text a sentence below.", "row Queue: a, b:ok, c:hot\nnote: The red one is next"],
    bars: ["Bars that compare numbers", "One bar per line: name | text of the value | number | colour. Colours: good, warm, hot (or nothing).", "Memory | 100 ns | 1 | good\nDisk | 16,000 ns | 160 | hot"],
    tables: ["Small database tables", "[name] column, column. Then one row per line, with commas. !hot, !ok or !new at the end colours a row. op text stands between two tables.", "[users] id, name\n1, Anna\n2, Ben !hot"],
    stack: ["Compare side by side", "cols: a | b | c is the head. Then one row per line, with | between the cells. {good}, {hot}, {warm} or {plain} at the start gives a colour.", "cols: What | Before | After\n{plain} Speed | slow | quick\n{good} Cost | high | low"],
    lanes: ["What happens when", "x: 0 ms, 50 ms, 100 ms are the marks at the top (counted from 0). lane Name :: 0-1 text:ok; 1-2 text:dim is one row. mark 1: text is a line from top to bottom.", "x: 0 ms, 50 ms, 100 ms\nlane Server :: 0-1 works:ok; 1-2 waits:dim"],
    plot: ["A curve", "x: and y: name the sides. xt: 0=0, 50=50 are marks. line Name [hot]: 0 1, 1 2, 2 5 gives the points. mark 2 5 a: text writes at a point.", "x: users\ny: time\nline Before [hot]: 0 1, 1 2, 2 6\nline After [good]: 0 1, 1 1.4, 2 2"],
    note: ["A line and its meaning", "left || meaning, one per line.", "GET /page || please give me this page\nHost: example.com || the name of the website"],
    ring: ["Hash ring", "nodes: A@0, B@120 (places in degrees). keys: k@70>B. new: D. gone: B.", "nodes: A@0, B@120, C@240\nkeys: anna@70>B"],
    tree: ["A tree", "Two spaces per level. A * at the end marks the path, ~ makes it pale.", "10, 20*\n  5, 8\n  12, 15*"],
  };
  const F = (tag, o, v) => `<${tag} ${Object.entries(o).map(([a, b]) => (b === true ? a : `${a}="${esc(b)}"`)).join(" ")}>` + (tag === "textarea" ? esc(v || "") + "</textarea>" : "");
  const area = (n, v, o = {}) => F("textarea", Object.assign({ "data-f": n, rows: 2 }, o), v), inp = (n, v, o = {}) => F("input", Object.assign({ "data-f": n, value: v || "", autocomplete: "off" }, o));
  const FMT = '<div class="row fmt"><button class="btn" type="button" data-w="b"><b>Bold</b></button><button class="btn" type="button" data-w="c"><code>Code</code></button><button class="btn" type="button" data-w="l">Link</button></div><div class="row lnk" hidden><input data-l aria-label="Lesson or web address" placeholder="Name of a lesson, or a web address" list="lessons"><button class="btn" type="button" data-w="ok">Set the link</button></div>';
  const pick = (n, L, v) => `<select data-f="${n}">${L.map(([a, b]) => `<option value="${esc(a)}"${a === v ? " selected" : ""}>${esc(b)}</option>`).join("")}</select>`;
  function form(type, L) {   // -> { html, read(el) }
    const g = (el, n) => $(`[data-f="${n}"]`, el).value, one = (t) => t.replace(/\s*\n\s*/g, " ").trim(), need = (v, what) => { if (!v) throw new Error(`Please write ${what} first.`); return v; };
    if (type === "h2" || type === "h3") return { html: `<label>${type === "h2" ? "Heading" : "Small heading"}${inp("t", (L[0] || "").replace(/^#+\s*/, ""))}</label>`, read: (e) => [`${type === "h2" ? "##" : "###"} ${need(one(g(e, "t")), "the heading")}`] };
    if (type === "text") return { html: `<label>Text <small>A new line starts a new paragraph.</small>${area("t", L.join(" "), { rows: 4 })}</label>${FMT}`, read: (e) => { const o = tidy(g(e, "t")); need(o.length, "some text"); return o; } };
    if (type === "ul" || type === "ol") { const it = []; L.forEach((l) => { if (/^(-|\d+\.)\s/.test(l)) it.push(l.replace(/^(-|\d+\.)\s+/, "")); else if (it.length) it[it.length - 1] += " " + l.trim(); }); return { html: `<label>${type === "ul" ? "List" : "Numbered list"} <small>One line for each point.</small>${area("t", it.join("\n"), { rows: 4 })}</label>${FMT}`, read: (e) => { const o = g(e, "t").split("\n").map((x) => x.trim().replace(/^(-|\d+\.)\s+/, "")).filter(Boolean); need(o.length, "one point"); return o.map((x, i) => (type === "ul" ? "- " : `${i + 1}. `) + x); } }; }
    if (type === "say") return { html: `<label>A sentence to say in the interview${area("t", (L[0] || "").replace(/^!!\s*/, ""))}</label>`, read: (e) => ["!! " + need(one(g(e, "t")), "the sentence")] };
    if (type === "ask") return { html: `<label>Question${area("q", (L[0] || "").replace(/^\?\?\s*/, ""))}</label><label>Answer${area("a", L.slice(1).join(" "), { rows: 3 })}</label>`, read: (e) => ["?? " + need(one(g(e, "q")), "the question"), need(one(g(e, "a")), "the answer")] };
    if (type === "box") { const m = (L[0] || "> ex: ").match(/^>\s*(tip|warn|note|ex)\s*:\s*(.*)$/), i = m[2].indexOf("|"), t = i < 0 ? "" : m[2].slice(0, i), x = [i < 0 ? m[2] : m[2].slice(i + 1)].concat(L.slice(1).map((l) => l.replace(/^>\s?/, ""))); return { html: `<label>Kind of box${pick("k", Object.entries(BOX), m[1])}</label><label>Title${inp("h", t.trim())}</label><label>Text${area("t", x.join("\n").trim(), { rows: 3 })}</label>${FMT}`, read: (e) => { const o = g(e, "t").split("\n").map((s) => s.trim()).filter(Boolean), h = one(g(e, "h")).replace(/\|/g, "/"); need(o.length, "the text of the box"); return [`> ${g(e, "k")}: ${h ? h + "|" : o[0].includes("|") ? "Good to know|" : ""}${o[0]}`].concat(o.slice(1).map((s) => "> " + s)); } }; }
    if (type === "table") {
      const R = (L.length ? L : ["| First | Second |", "| a | b |"]).map((l) => l.replace(/^\||\|\s*$/g, "").split("|").map((s) => s.trim())).filter((r) => !r.every((c) => /^:?-+:?$/.test(c))), c = R[0].length;
      const row = (r) => `<div class="gr">${Array.from({ length: c }, (_, i) => `<textarea rows="1" aria-label="Cell">${esc(r[i] || "")}</textarea>`).join("")}<button class="btn x danger" type="button" data-g="x" aria-label="Delete this row">×</button></div>`;
      return { html: `<div class="lab">Table <small>The first row is the head.</small><div class="grid" style="--c:${c}">${R.map(row).join("")}</div></div><div class="row"><button class="btn" type="button" data-g="r">Add a row</button><button class="btn" type="button" data-g="c">Add a column</button><button class="btn" type="button" data-g="d">Delete the last column</button></div>`, read: (e) => { const o = $$(".gr", e).map((r) => $$("textarea", r).map((t) => one(t.value).replace(/\|/g, "/"))).filter((r) => r.some(Boolean)); need(o.length > 1, "a head and one row"); const f = (r) => `| ${r.join(" | ")} |`; return [f(o[0]), "|" + o[0].map(() => "---|").join("")].concat(o.slice(1).map(f)); } };
    }
    if (type === "code") {
      const S = []; let cur = null; L.forEach((l) => { if (/^```/.test(l)) { if (cur) cur = null; else S.push((cur = { g: l.slice(3).trim(), t: [] })); } else if (cur) cur.t.push(l); }); if (!S.length) S.push({ g: "java", t: [] });
      const sheet = (s) => `<div class="cs"><label>Language${pick("g", CODE.some(([a]) => a === s.g) ? CODE : CODE.concat([[s.g, s.g]]), s.g)}</label><label style="margin-top:12px">Code<textarea class="raw" data-f="t" rows="8" spellcheck="false">${esc(s.t.join("\n"))}</textarea></label></div>`;
      return { html: S.map(sheet).join("") + '<div class="row"><button class="btn" type="button" data-g="both">Add the same in the other language (Java and Python get a switch)</button></div>', read: (e) => { const o = []; $$(".cs", e).forEach((c) => { const t = $("textarea", c).value.replace(/\s+$/, ""); if (!t.trim()) return; if (/^```/m.test(t)) throw new Error("Three ` in a row are not possible inside code."); if (o.length) o.push(""); o.push("```" + $("select", c).value, ...t.split("\n"), "```"); }); need(o.length, "the code"); return o; }, sheet };
    }
    if (type === "photo") { const m = (L[0] || "").match(/^!\[(.*?)\]\((.*?)\)/) || ["", "", ""]; return { html: `<label>What does it show?${inp("c", m[1])}</label><label>${m[2] ? "Another photo or screenshot instead" : "Photo or screenshot"}<input type="file" accept="image/*" data-file></label><input type="hidden" data-f="p" value="${esc(m[2])}">`, read: (e) => { const p = need(g(e, "p"), "the picture's place: choose a photo"); return [`![${need(one(g(e, "c")), "what the picture shows").replace(/[[\]]/g, "")}](${p})`]; } }; }
    if (type === "pic" || type.startsWith("pic:")) {
      const m = (L[0] || "").match(/^::(\w+)\s+(.*)$/) || ["", type.slice(4), ""], k = m[1], how = PIC[k], body = L.length ? L.slice(1, L[L.length - 1].trim() === "::" ? -1 : undefined) : (how ? how[2] : "").split("\n");
      const wish = `<details><summary>Let ChatGPT change this picture</summary><div><label>What should be different?${area("w", "")}</label><p><a class="btn" data-wish href="https://chatgpt.com/" target="_blank" rel="noopener">Ask ChatGPT</a></p><p>Copy its answer into the lines above. The picture changes at once.</p></div></details>`;
      return { html: `<label>What does it show?${inp("c", m[2])}</label><label>The picture in words <small>Change a word or a line: the picture above follows.</small><textarea class="raw" data-f="t" rows="7" spellcheck="false">${esc(body.join("\n"))}</textarea></label>${how ? `<details><summary>How this picture is written</summary><div><p>${esc(how[1])}</p><pre>${esc(how[2])}</pre></div></details>` : ""}${wish}`, read: (e) => [`::${k} ${need(one(g(e, "c")), "what the picture shows")}`].concat(g(e, "t").split("\n").map((s) => s.trimEnd()).filter((s) => s.trim() && s.trim() !== "::" && !/^```/.test(s)), "::"), kind: k };
    }
    throw new Error("unknown part " + type);
  }
  const NEW = [["text", "Text"], ["h2", "Heading"], ["h3", "Small heading"], ["ul", "List"], ["ol", "Numbered list"], ["box:ex", "Everyday example"], ["box:tip", "Box to remember"], ["box:warn", "Warning box"], ["photo", "Photo or screenshot"], ["table", "Table"], ["code", "Code"], ["ask", "Question and answer"], ["say", "Interview sentence"]];

  /* ---------- drawing the edit view ---------- */
  const show = (h) => h.replace(/src="(img\/[^"]+)"/g, (x, p) => (T.urls[p] ? `src="${T.urls[p]}"` : x)).replace(/(<figure[^>]*?) id="[^"]*"/g, "$1").replace(/<h2 id="[^"]*"/g, "<h2");
  function look(p) {
    if (p.quiz) return `<p class="kind">Question and answer (shown at the end of the page)</p><p><b>${esc(p.quiz[0])}</b></p><p>${esc(p.quiz[1])}</p>`;
    if (p.say) return `<p class="kind">Interview sentence (shown at the end of the page)</p><p>${esc(p.say)}</p>`;
    return (p.html ? show(p.html) : "") + (p.errors.length ? `<p class="err">This part cannot be shown yet: ${esc(p.errors.join("; "))}</p>` : "");
  }
  const bars = '<div class="ebar"><button class="btn" type="button" data-a="change">Change</button><button class="btn" type="button" data-a="add">Add below</button><button class="btn quiet" type="button" data-a="more" aria-expanded="false">Move or delete</button><div class="moved" hidden><button class="btn quiet" type="button" data-a="up">Move up</button><button class="btn quiet" type="button" data-a="down">Move down</button><button class="btn quiet danger" type="button" data-a="del">Delete</button></div></div>';
  function vids(meta) { const own = meta.video.map((x) => ({ id: x[0], name: x[1] || "Video", by: x[2] || "YouTube", own: 1 })), gone = (meta.novideo || "").split(/\s+/); return T.videos.filter((v) => !gone.includes(v.id) && !own.some((o) => o.id === v.id)).concat(own); }
  function draw(fresh = -1) {
    const P = SDE.parse(T.text), m = P.meta, V = vids(m); T.parts = P.parts; document.title = `Edit: ${m.title || "new lesson"} | ${SITE}`;
    main.innerHTML = `<div class="intro"><h1>Edit this lesson</h1><p>Press <b>Change</b> to change a part, or <b>Add below</b> to put something new after it. Nothing goes online until you press <b>Publish</b>.</p></div>
<section class="eb" data-i="title"><div class="lhead"><h1>${esc(m.title || "")}</h1><p class="sum">${esc(m.sum || "")}</p></div><div class="ebar"><button class="btn" type="button" data-a="change">Change</button><button class="btn" type="button" data-a="add">Add below</button></div></section>
<section class="eb" data-i="videos"><div class="vids"><h2>Videos</h2>${V.length ? `<ul>${V.map((v) => `<li><a href="${YT}${esc(v.id)}" target="_blank" rel="noopener"><div>${esc(v.name)}<span>${esc(v.by)}</span></div></a></li>`).join("")}</ul>` : "<p>No video yet.</p>"}</div><div class="ebar"><button class="btn" type="button" data-a="change">Change</button></div></section>
${P.parts.map((p, i) => `<section class="eb${i === fresh ? " fresh" : ""}" data-i="${i}"><div class="lesson">${look(p)}</div>${bars}</section>`).join("\n")}
<section class="foot2"><h2>More</h2><div class="row"><button class="btn" type="button" data-m="old">Older versions of this lesson</button>${T.text !== T.was && !T.isNew ? '<button class="btn" type="button" data-m="drop">Throw my changes away</button>' : ""}<button class="btn danger" type="button" data-m="kill">Delete this lesson</button><a class="btn" href="edit.html">Choose another lesson</a><button class="btn" type="button" data-m="lock">Remove the key from this browser</button></div><div id="extra"></div></section>
<datalist id="lessons">${D.lessons.map((l) => `<option value="${esc(l[1])}">`).join("")}</datalist>`;
    bar(true); return P;
  }
  function bar(on) {
    const ch = on && T && T.text !== T.was; $("#undo").hidden = !(on && T.undo.length); $("#publish").hidden = !on; $("#publish").disabled = !ch; $("#see").hidden = !on || T.isNew; if (on) $("#see").href = `${T.key}.html`;
  }
  const hint = () => { if (T.text !== T.was) state("Your changes are kept in this browser. They are not online yet: press Publish when you are ready.", "wait"); else state(""); };
  function set(text, fresh = -1) {
    if (text === T.text) { draw(fresh); return; } T.undo.push(T.text); if (T.undo.length > 200) T.undo.shift(); T.text = text; keep(); const y = scrollY; draw(fresh); scrollTo(0, y); hint();
  }
  const keep = () => store.set(DRAFT + T.key, T.text === T.was && !T.isNew ? "" : JSON.stringify({ base: T.base, text: T.text, images: T.images, isNew: T.isNew || undefined, at: Date.now() }));
  const cut = (L, a, b, put) => L.slice(0, a).concat(put, L.slice(b));
  /* New lines after line n, with one empty line on both sides. */
  const glue = (L, n, put) => { const x = L.slice(0, n), y = L.slice(n); while (x.length && !x[x.length - 1].trim()) x.pop(); while (y.length && !y[0].trim()) y.shift(); return x.concat(put.length ? [""].concat(put) : [], y.length ? [""].concat(y) : [""]).join("\n"); };

  /* ---------- opening a form ---------- */
  function openForm(box, f, done) {
    $$(".eform, .choose").forEach((x) => x.remove()); $$(".eb.open").forEach((x) => x !== box && x.classList.remove("open")); box.classList.add("open");
    const el = document.createElement("div"); el.className = "eform"; el.innerHTML = f.html + '<p class="err" hidden></p><div class="row"><button class="btn solid" type="button" data-e="done">Done</button><button class="btn" type="button" data-e="cancel">Cancel</button></div>'; box.append(el);
    const view = $(".lesson", box), before = view ? view.innerHTML : "", er = $(":scope > .err", el), fail = (t) => { er.textContent = t; er.hidden = !t; }; let timer = 0;
    const peek = () => { if (!view || !f.read) return; try { const p = SDE.parse("title: x\n---\n" + f.read(el).join("\n")); const bad = p.errors.join("; "); fail(bad ? "The picture cannot be drawn yet: " + bad : ""); if (!bad) view.innerHTML = p.parts.map(look).join("") || before; } catch (e) { fail(""); } };
    el.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(peek, 220); });
    el.addEventListener("change", async (e) => {
      if (!e.target.matches("[data-file]") || !e.target.files[0]) return; fail("One moment, the photo is being made smaller and sent ...");
      try { $('[data-f="p"]', el).value = await photo(e.target.files[0]); fail(""); if (!$('[data-f="c"]', el).value) fail("Please write what the picture shows."); peek(); } catch (x) { fail(x.message || "This photo could not be read."); }
    });
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $('[data-e="done"]', el).click(); } if (e.key === "Escape") { e.stopPropagation(); $('[data-e="cancel"]', el).click(); } });
    let field = null; el.addEventListener("focusin", (e) => { if (e.target.matches("textarea:not(.raw), input[data-f]")) field = e.target; });
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button, a"); if (!b) return; const w = b.dataset.w, g = b.dataset.g;
      if (b.dataset.e === "cancel") { if (box.dataset.i === "new") box.remove(); else { if (view) view.innerHTML = before; el.remove(); box.classList.remove("open"); } return; }
      if (b.dataset.e === "done") { try { const L = f.read(el), bad = view ? SDE.parse("title: x\n---\n" + L.join("\n")).errors : []; if (bad.length) { fail("The picture cannot be drawn yet: " + bad.join("; ")); return; } done(L); } catch (x) { fail(x.message); er.scrollIntoView({ block: "nearest" }); } return; }
      if (w) {
        const t = field && el.contains(field) ? field : $("textarea[data-f]", el), a = t.selectionStart, z = t.selectionEnd, sel = t.value.slice(a, z), put = (s) => { t.setRangeText(s, a, z, "select"); t.focus(); t.dispatchEvent(new Event("input", { bubbles: true })); }, box2 = $(".lnk", el);
        if (w === "b") put(`**${sel || "bold words"}**`); if (w === "c") put(`\`${sel || "code"}\``); if (w === "l") { box2.hidden = !box2.hidden; if (!box2.hidden) { box2.dataset.a = a; box2.dataset.z = z; $("input", box2).focus(); } }
        if (w === "ok") { const v = $("input", box2).value.trim(), l = D.lessons.find((x) => x[1] === v) || D.lessons.find((x) => x[1].toLowerCase().includes(v.toLowerCase())), to = /^https?:\/\//.test(v) ? v : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(v) && !l ? "https://" + v : l && v ? l[0] + ".html" : ""; if (!to) { fail("Please choose a lesson from the list, or write a web address."); return; } fail(""); const x = +box2.dataset.a, y = +box2.dataset.z; t.setRangeText(`[${t.value.slice(x, y) || (l ? l[1] : v)}](${to})`, x, y, "end"); box2.hidden = true; $("input", box2).value = ""; t.focus(); t.dispatchEvent(new Event("input", { bubbles: true })); }
      }
      if (g) {
        const G = $(".grid", el), rows = $$(".gr", el), blank = (r) => { const n = r.cloneNode(true); $$("textarea", n).forEach((t) => { t.value = ""; t.textContent = ""; }); return n; };
        if (g === "r") { const n = blank(rows[rows.length - 1]); G.append(n); $("textarea", n).focus(); } if (g === "x" && rows.length > 2) b.closest(".gr").remove();
        if (g === "c" && rows[0].children.length < 7) { rows.forEach((r) => { const t = $("textarea", r).cloneNode(); t.value = ""; r.lastElementChild.before(t); }); G.style.setProperty("--c", rows[0].children.length - 1); } if (g === "d" && rows[0].children.length > 3) { rows.forEach((r) => r.lastElementChild.previousElementSibling.remove()); G.style.setProperty("--c", rows[0].children.length - 1); }
        if (g === "both") { const S = $$(".cs", el), have = S.map((s) => $("select", s).value), nx = have.includes("java") ? "python" : have.includes("python") ? "java" : "text"; if (S.length < 2) S[S.length - 1].insertAdjacentHTML("afterend", f.sheet({ g: nx, t: [] })); } peek();
      }
    });
    el.addEventListener("pointerdown", (e) => { const a = e.target.closest("[data-wish]"); if (a) a.href = wish(el, f); }, true); el.addEventListener("focusin", (e) => { const a = e.target.closest("[data-wish]"); if (a) a.href = wish(el, f); });
    const first = $("textarea[data-f], input[data-f]:not([type=hidden])", el); if (first) first.focus({ preventScroll: true }); const r = el.getBoundingClientRect(); if (r.bottom > innerHeight || r.top < 90) el.scrollIntoView({ block: r.height > innerHeight - 120 ? "start" : "center" });
  }
  function wish(el, f) {
    const v = (n) => ($(`[data-f="${n}"]`, el) || {}).value || "", how = PIC[f.kind];
    return "https://chatgpt.com/?q=" + encodeURIComponent(`I draw pictures for my study page with a small text language. This picture is of the kind "${f.kind}".${how ? ` ${how[1]}\n\nAn example:\n${how[2]}` : ""}\n\nMy picture is called "${v("c")}" and looks like this:\n\n${v("t")}\n\nPlease change it like this: ${v("w") || "make it clearer for a beginner"}\n\nGive me only the finished lines in one code block, in the same language, without the kind and without explanations.`.slice(0, 13900));
  }
  async function photo(f) {
    const bmp = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    let blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.88)); if (!blob || blob.type !== "image/webp") blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
    const p = `img/${T.key}-${Date.now().toString(36)}.${blob.type === "image/webp" ? "webp" : "jpg"}`, b = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    const r = await gh("/git/blobs", { body: { content: btoa(s), encoding: "base64" } }); T.images[p] = r.sha; T.urls[p] = URL.createObjectURL(blob); return p;
  }
  function titleForm(box) {
    const m = metaOf(T.text);
    openForm(box, { html: `<label>Title${inp("t", m.title)}</label><label>What will the reader understand after it?${area("s", m.sum)}</label><label>More words for the search <small>Other names of the topic, with commas. Nobody sees them.</small>${area("w", m.words)}</label>`, read: (e) => { const v = (n) => $(`[data-f="${n}"]`, e).value.replace(/\s*\n\s*/g, " ").trim(); if (!v("t")) throw new Error("Please write a title."); return setMeta({ title: v("t"), sum: v("s"), words: v("w") }).split("\n"); } }, (L) => set(L.join("\n")));
  }
  function videoForm(box) {
    const m = metaOf(T.text), V = vids(m), gone = new Set((m.novideo || "").split(/\s+/).filter(Boolean)), own = m.video.map((x) => x.join(" | "));
    const li = (v) => `<li data-id="${esc(v.id)}"><div><b>${esc(v.name)}</b><span>${esc(v.by)}</span></div><button class="btn danger" type="button" data-v="x">Remove</button></li>`;
    openForm(box, { html: `<ul class="vlist">${V.map(li).join("")}</ul><label>Add a video: its YouTube link${inp("u", "", { placeholder: "https://www.youtube.com/watch?v=..." })}</label><label>Short name of the video${inp("n", "")}</label><label>Channel${inp("b", "")}</label>`, read: (e) => {
      const v = (n) => $(`[data-f="${n}"]`, e).value.replace(/[|\n]/g, " ").trim(), left = $$(".vlist li", e).map((x) => x.dataset.id); let mine = own.filter((x) => left.includes(x.split(" | ")[0])); T.videos.forEach((x) => { if (!left.includes(x.id)) gone.add(x.id); });
      if (v("u")) { const id = (v("u").match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/) || v("u").match(/^([\w-]{11})$/) || [])[1]; if (!id) throw new Error("This does not look like a YouTube link."); if (!v("n")) throw new Error("Please write a short name for the video."); mine = mine.filter((x) => !x.startsWith(id)).concat([id, v("n"), v("b") || "YouTube"].join(" | ")); gone.delete(id); }
      return setMeta({ video: mine, novideo: [...gone].join(" ") || null }).split("\n");
    } }, (L) => set(L.join("\n")));
    $(".vlist", box).addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (b) b.closest("li").remove(); });
  }
  function chooser(box, at) {   // at: the line after which the new part goes
    $$(".eform, .choose").forEach((x) => x.remove()); $$(".eb.open").forEach((x) => x.classList.remove("open"));
    const el = document.createElement("div"); el.className = "choose"; el.innerHTML = `<h3>What do you want to add?</h3><div class="row">${NEW.map(([k, n]) => `<button class="btn" type="button" data-n="${k}">${n}</button>`).join("")}</div><h3>Or a drawn picture</h3><div class="row">${Object.entries(PIC).map(([k, v]) => `<button class="btn" type="button" data-n="pic:${k}">${v[0]}</button>`).join("")}</div><div class="row"><button class="btn quiet" type="button" data-n="">Cancel</button></div>`; box.append(el);
    $("button", el).focus({ preventScroll: true }); if (el.getBoundingClientRect().bottom > innerHeight) el.scrollIntoView({ block: "center" });
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-n]"); if (!b) return; const n = b.dataset.n; el.remove(); if (!n) return; const nb = document.createElement("section"); nb.className = "eb"; nb.dataset.i = "new"; nb.innerHTML = '<div class="lesson"></div>'; box.after(nb);
      const f = n.startsWith("box:") ? form("box", [`> ${n.slice(4)}: `]) : form(n, []); openForm(nb, f, (L) => { const t = glue(lines(), at, L), i = SDE.parse(t).parts.findIndex((p) => p.a >= at); set(t, i); }); const v = $("[data-f]", nb); if (v && n.startsWith("pic:")) v.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  /* ---------- the buttons next to a part ---------- */
  let sure = null;
  main.addEventListener("click", (e) => {
    if (e.target.closest("#keep")) return useKey(); const M = e.target.closest("[data-m]"); if (M) return extra(M);
    const b = e.target.closest("[data-a]"); if (!b || busy) return; const box = b.closest(".eb"), id = box.dataset.i, a = b.dataset.a, L = lines();
    if (id === "title") { if (a === "change") titleForm(box); else chooser($('.eb[data-i="videos"]'), metaEnd(L) + 1); return; } if (id === "videos") return videoForm(box);
    const i = +id, p = T.parts[i];
    if (a === "change") return openForm(box, form(typeOf(L[p.a]), L.slice(p.a, p.b)), (N) => set(cut(L, p.a, p.b, N).join("\n"), i));
    if (a === "add") return chooser(box, p.b);
    if (a === "more") { const m = $(".moved", box); m.hidden = !m.hidden; b.setAttribute("aria-expanded", String(!m.hidden)); return; }
    if (a === "del") { if (L.slice(p.b).every((l) => !l.trim())) set(cut(L, p.a, L.length, []).join("\n").replace(/\s+$/, "") + "\n"); else set(glue(cut(L, p.a, p.b, []), p.a, [])); state("Deleted. Press Undo to bring it back.", "wait"); return; }
    const j = a === "up" ? i - 1 : i + 1, q = T.parts[j]; if (!q) return; const [x, y] = i < j ? [p, q] : [q, p], X = L.slice(x.a, x.b), Y = L.slice(y.a, y.b), gap = L.slice(x.b, y.a); const seam = gap.length ? gap : [""];
    set(L.slice(0, x.a).concat(Y, seam, X, L.slice(y.b)).join("\n"), j); const n = $(`.eb[data-i="${j}"]`); if (n) { $(".moved", n).hidden = false; n.scrollIntoView({ block: "center" }); $(`[data-a="${a}"]`, n).focus({ preventScroll: true }); }
  });
  $("#undo").addEventListener("click", () => { if (!T.undo.length || busy) return; T.text = T.undo.pop(); keep(); const y = scrollY; draw(); scrollTo(0, y); hint(); });
  document.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key === "z" && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && T && T.undo.length) { e.preventDefault(); $("#undo").click(); } });
  async function extra(b) {
    const m = b.dataset.m, X = $("#extra"); if (busy) return;
    if (m === "lock") { store.set("gh-key", ""); key = ""; T = null; askKey(); return; }
    if ((m === "drop" || m === "kill") && sure !== b) { sure = b; b.textContent = m === "drop" ? "Really throw them away? Press again" : "Really delete the whole lesson? Press again"; setTimeout(() => { if (sure === b) { sure = null; if (b.isConnected) draw(); } }, 6000); return; }
    if (m === "drop") { set(T.was); return; } if (m === "kill") return T.isNew ? (store.set(DRAFT + T.key, ""), (location.hash = "")) : publish(true);
    if (m === "old") { X.innerHTML = "<p>One moment ...</p>"; try { const C = await gh(`/commits?path=src/${T.key}.md&sha=${BRANCH}&per_page=30`); X.innerHTML = C.length ? `<ul class="vlist">${C.map((c) => `<li><div><b>${esc(new Date(c.commit.committer.date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))}</b><span>${esc(c.commit.message.split("\n")[0])}</span></div><button class="btn" type="button" data-m="take" data-c="${esc(c.sha)}">Bring this version here</button></li>`).join("")}</ul>` : "<p>There is no older version.</p>"; } catch (e) { X.innerHTML = `<p class="err">${esc(e.message)}</p>`; } return; }
    if (m === "take") { b.disabled = true; try { const f = await file(`src/${T.key}.md`, b.dataset.c); set(f.text.replace(/\r/g, "")); state("This is the older version. Press Publish to put it online, or Undo to go back.", "wait"); scrollTo(0, 0); } catch (e) { b.disabled = false; X.insertAdjacentHTML("afterbegin", `<p class="err">${esc(e.message)}</p>`); } }
  }

  /* ---------- publishing: all files in one step ---------- */
  const parseList = (t) => JSON.parse(t.slice(t.indexOf("=") + 1).trim().replace(/;$/, "")), writeList = (d) => `window.SDLIST={"parts":${JSON.stringify(d.parts)},"lessons":[\n${d.lessons.map((l) => JSON.stringify(l)).join(",\n")}\n]};\n`;
  const finish = (d) => "<!doctype html>\n" + d.documentElement.outerHTML + "\n", dom = (t) => new DOMParser().parseFromString(t, "text/html");
  const minutes = (P) => Math.max(3, Math.round(P.wc / 190) + Math.floor(P.figs / 2));
  const where = (d, i) => { const l = d.lessons[i], p = d.parts[l[4]], day = p[0].match(/^([A-Za-z]+) (\d+): /), sib = d.lessons.filter((x) => x[4] === l[4]); return day ? `${day[1]} ${day[2]} of ${d.parts.length}, lesson ${sib.indexOf(l) + 1} of ${sib.length}. ${p[1]}.` : `Lesson ${i + 1} of ${d.lessons.length}. ${p[1]}.`; };
  function pageOf(P, shell, d, i, stamp, wasOwn) {
    const h = dom(shell), q = (s) => h.querySelector(s), l = d.lessons[i], sib = d.lessons.map((x, n) => [x, n]).filter(([x]) => x[4] === l[4]), a = (x, cls, t) => (x ? `<a${cls} href="${esc(x[0])}.html"><span>${t}</span>${esc(x[1])}</a>` : ""), have = new Set(d.lessons.map((x) => x[0]));
    h.title = `${l[1]} | ${SITE}`; q('meta[name="description"]').setAttribute("content", l[2]); q('link[rel="canonical"]').setAttribute("href", `${BASE}${l[0]}.html`); h.body.dataset.key = l[0]; h.body.dataset.v = stamp;
    q(".where").textContent = `${where(d, i)} About ${minutes(P)} minutes, ${P.figs} pictures.`; q(".lhead h1").textContent = l[1]; q(".lhead .sum").textContent = l[2]; if (T.isNew) h.querySelectorAll(".lhead .am, .lhead .vids").forEach((x) => x.remove());
    const page = videosIn(h).filter((v) => !wasOwn.includes(v.id)), V = (() => { const keepV = T.videos; T.videos = T.isNew ? [] : page; const r = vids(P.meta); T.videos = keepV; return r; })(); let box = q(".vids");
    if (!V.length) { if (box) box.remove(); } else { if (!box) { box = h.createElement("section"); box.className = "vids"; box.setAttribute("aria-label", "Videos"); q(".lhead .sum").after(box); } box.innerHTML = `<h2>Watch it (free on YouTube)</h2><ul>${V.map((v) => `<li><a href="${YT}${esc(v.id)}" target="_blank" rel="noopener"><div>${esc(v.name)}<span>${esc(v.by)}</span></div></a></li>`).join("")}</ul>`; }
    q("#lesson").innerHTML = P.article.replace(/<a href="([\w-]+)\.html">([\s\S]*?)<\/a>/g, (x, k, t) => (have.has(k) ? x : t)); q(".toc ul").innerHTML = P.toc.map(([k, t]) => `<li><a href="#${esc(k)}">${esc(t)}</a></li>`).join("");
    q(".side h2").textContent = d.parts[l[4]][0].replace(/^\d+\. /, ""); q(".side ol").innerHTML = sib.map(([x, n]) => `<li><a href="${esc(x[0])}.html" data-k="${esc(x[0])}" data-n="${n + 1}"${x === l ? ' aria-current="page"' : ""}><span class="n">${n + 1}</span><span>${esc(x[1])}</span></a></li>`).join("");
    q(".pn").innerHTML = a(d.lessons[i - 1], "", "Previous") + a(d.lessons[i + 1], ' class="nx"', "Next"); const ed = q("#edit"); if (ed) ed.setAttribute("href", `edit.html#${l[0]}`); return finish(h);
  }
  const videosIn = (h) => [...h.querySelectorAll(".vids li a")].map((a) => { const s = a.querySelector("span"), by = s ? s.textContent : ""; return { id: (a.getAttribute("href").match(/v=([\w-]+)/) || [])[1], name: a.querySelector("div").firstChild.textContent, by }; });
  function homeOf(t, d, old) {   // the first page: titles, numbers and counts follow the list
    const h = dom(t), row = (k) => { const c = h.querySelector(`.rows input[data-k="${k}"]`); return c && c.closest("li"); };
    const have = new Set(d.lessons.map((l) => l[0])); h.querySelectorAll(".rows li").forEach((li) => { if (!have.has(li.querySelector("input").dataset.k)) li.remove(); });
    d.lessons.forEach((l, i) => {
      let li = row(l[0]); if (!li) { const before = d.lessons[i - 1] && d.lessons[i - 1][4] === l[4] ? row(d.lessons[i - 1][0]) : null, next = d.lessons.slice(i + 1).find((x) => x[4] === l[4] && row(x[0])), near = before || row(next[0]); li = near.cloneNode(true); if (before) near.after(li); else near.before(li); }
      const c = li.querySelector("input"), a = li.querySelector("a"); c.dataset.k = l[0]; c.dataset.t = l[1]; c.setAttribute("aria-label", "Done: " + l[1]); a.setAttribute("href", l[0] + ".html"); a.innerHTML = `${i + 1}. ${esc(l[1])}<span>${esc(l[2])}</span>`;
    });
    h.querySelectorAll(".part").forEach((p) => { p.querySelector(".pc").textContent = `${p.querySelectorAll(".rows li").length} lessons`; });
    const s = h.querySelector(".hero .sum"), pics = d.lessons.reduce((n, l) => n + l[6].length, 0); if (s) s.textContent = s.textContent.replace(/\d+ lessons, \d+ pictures/, `${d.lessons.length} lessons, ${pics} pictures`); return finish(h);
  }
  async function publish(kill = false) {
    if (busy || !T || (!kill && T.text === T.was)) return; if ($(".eform")) { state("One part is still open. Press Done or Cancel there first.", "bad"); $(".eform").scrollIntoView({ block: "center" }); return; }
    const P = SDE.parse(T.text); if (!kill && P.errors.length) { const i = P.parts.findIndex((p) => p.errors.length); state("One part cannot be shown yet. Please repair or delete it first.", "bad"); const x = $(`.eb[data-i="${i}"]`); if (x) x.scrollIntoView({ block: "center" }); return; } if (!kill && !P.meta.title) { state("The lesson needs a title first.", "bad"); return; }
    busy = true; $("#publish").disabled = true; state(kill ? "Deleting ..." : "Publishing ...", "wait"); const k = T.key, stamp = Date.now().toString(36);
    try {
      for (let turn = 0; ; turn++) {
        const head = (await gh(`/git/ref/heads/${BRANCH}`)).object.sha, base = (await gh(`/git/commits/${head}`)).tree.sha, now = await shaOf(`src/${k}.md`, head);
        if (now !== T.base && !T.force) { busy = false; state("", "bad", 'This lesson was changed online after you began. Which one do you want to keep?<br><button class="btn" id="mine" type="button">Mine</button><button class="btn" id="theirs" type="button">The one that is online</button>'); $("#mine").onclick = () => { T.force = true; publish(kill); }; $("#theirs").onclick = async () => { const f = await file(`src/${k}.md`); T.base = f.sha; T.was = f.text; set(f.text); state("This is the version that is online now.", "good"); }; $("#publish").disabled = false; return; }
        const [listT, homeT, oldT] = await Promise.all([raw("lessons.js", head), raw("index.html", head), now ? raw(`src/${k}.md`, head) : ""]), d = parseList(listT); let i = d.lessons.findIndex((l) => l[0] === k); const tree = [];
        if (kill) { if (i >= 0) d.lessons.splice(i, 1); tree.push({ path: `src/${k}.md`, mode: "100644", type: "blob", sha: null }, { path: `${k}.html`, mode: "100644", type: "blob", sha: null }); }
        else {
          const m = P.meta, rec = [k, m.title, m.sum || "", m.words || "", 0, P.toc, P.caps];
          if (i < 0) { const c = d.parts.findIndex((p) => p[1] === m.chapter), pi = c < 0 ? d.parts.length - 1 : c, after = d.lessons.findIndex((l) => l[0] === m.after && l[4] === pi), last = d.lessons.reduce((n, l, j) => (l[4] <= pi ? j : n), -1); rec[4] = pi; i = (after < 0 ? last : after) + 1; d.lessons.splice(i, 0, rec); } else { rec[4] = d.lessons[i][4]; d.lessons[i] = rec; }
          const near = d.lessons[i - 1] || d.lessons[i + 1], shell = await raw(`${now ? k : near[0]}.html`, head), put = (path, content) => tree.push({ path, mode: "100644", type: "blob", content });
          put(`src/${k}.md`, T.text.replace(/\s*$/, "\n")); put(`${k}.html`, pageOf(P, shell, d, i, stamp, oldT ? metaOf(oldT).video.map((x) => x[0]) : [])); Object.entries(T.images).forEach(([path, sha]) => { if (T.text.includes(path)) tree.push({ path, mode: "100644", type: "blob", sha }); });
        }
        tree.push({ path: "lessons.js", mode: "100644", type: "blob", content: writeList(d) }, { path: "index.html", mode: "100644", type: "blob", content: homeOf(homeT, d) });
        const t = await gh("/git/trees", { body: { base_tree: base, tree } }), c = await gh("/git/commits", { body: { message: `${kill ? "Delete" : T.isNew ? "New lesson" : "Edit"}: ${P.meta.title || k}`, tree: t.sha, parents: [head] } });
        try { await gh(`/git/refs/heads/${BRANCH}`, { method: "PATCH", body: { sha: c.sha } }); } catch (e) { if ((e.status === 422 || e.status === 409) && turn < 4) { await sleep(700); continue; } throw e; }
        D = window.SDLIST = d; if (SD.search) SD.search.reset(d); break;
      }
      store.set(DRAFT + k, ""); if (kill) { busy = false; T = null; history.replaceState(null, "", location.pathname + location.search); list(); state("Deleted. It disappears from the pages in about a minute.", "good"); return; }
      T.base = await shaOf(`src/${k}.md`); T.text = T.text.replace(/\s*$/, "\n"); T.was = T.text; T.isNew = false; T.force = false; T.images = {}; busy = false; draw(); const link = `<a href="${esc(k)}.html">See the page</a>`;
      if (BRANCH !== "main") { state("", "good", "Saved on the test branch."); return; } state("", "wait", "Saved. The page changes in about a minute ..."); scrollTo(0, 0);
      for (let n = 0; n < 60; n++) { await sleep(5000); let t = ""; try { const r = await fetch(`${k}.html`, { cache: "reload" }); if (r.ok) t = await r.text(); } catch (e) {} if (t.includes(`data-v="${stamp}"`)) { ["lessons.js", "./", "index.html"].forEach((u) => fetch(u, { cache: "reload" }).catch(() => {})); if (T && T.key === k && T.text === T.was) state("", "good", `It is online now. ${link}`); return; } }
      if (T && T.key === k) state("", "wait", `Your change is saved. GitHub is slow right now, so it can take some minutes more until everybody sees it. ${link}`);
    } catch (e) { busy = false; $("#publish").disabled = false; if (e.status === 401 || e.status === 403) { state("", "bad", `${esc(e.message)} Your changes are kept in this browser.<br><button class="btn" id="newKey" type="button">Use a new key</button>`); $("#newKey").onclick = () => askKey(); } else state(e.message, "bad"); }
  }
  $("#publish").addEventListener("click", () => publish());

  /* ---------- which lesson ---------- */
  function list() {
    T = null; bar(false); document.title = `Edit | ${SITE}`; const open = Object.keys((() => { try { return localStorage; } catch (e) { return {}; } })()).filter((k) => k.startsWith(DRAFT)).map((k) => k.slice(DRAFT.length)), name = (k) => { const l = D.lessons.find((x) => x[0] === k); if (l) return l[1]; try { return metaOf(JSON.parse(store.get(DRAFT + k)).text).title || k; } catch (e) { return k; } };
    main.innerHTML = `<div class="intro"><h1>What do you want to change?</h1><p>Search a lesson above, or open a chapter and press the lesson.</p><p><a class="btn solid" href="#new">New lesson</a></p></div>${open.length ? `<section class="foot2" style="border-top:0"><h2>Not online yet</h2><div class="row">${open.map((k) => `<a class="btn" href="#${esc(k)}">${esc(name(k))}</a>`).join("")}</div></section>` : ""}
${D.parts.map((p, i) => `<details class="part"><summary><span class="pt">${esc(p[0])}</span><span class="pc">${D.lessons.filter((l) => l[4] === i).length} lessons</span></summary><ul class="rows">${D.lessons.filter((l) => l[4] === i).map((l) => `<li style="grid-template-columns:minmax(0,1fr)"><a href="#${esc(l[0])}">${esc(l[1])}<span>${esc(l[2])}</span></a></li>`).join("")}</ul></details>`).join("")}`;
  }
  function fresh() {
    T = null; bar(false); state(""); main.innerHTML = `<section class="keybox"><h1>A new lesson</h1><div class="eform"><label for="nt">Title<input id="nt" autocomplete="off"></label><label for="nc">Chapter<select id="nc">${D.parts.map((p, i) => `<option value="${i}">${esc(p[0])}</option>`).join("")}</select></label><label for="na">After which lesson?<select id="na"></select></label><p class="err" id="ne" hidden></p><div class="row"><button class="btn solid" id="ng" type="button">Start writing</button><a class="btn" href="edit.html">Cancel</a></div></div></section>`;
    const fill = () => { const L = D.lessons.filter((l) => l[4] === +$("#nc").value); $("#na").innerHTML = L.map((l, i) => `<option value="${esc(l[0])}"${i === L.length - 1 ? " selected" : ""}>${esc(l[1])}</option>`).join(""); }; fill(); $("#nc").onchange = fill; $("#nt").focus();
    $("#ng").onclick = () => {
      const t = $("#nt").value.trim(), er = $("#ne"); if (!t) { er.textContent = "Please write a title."; er.hidden = false; return; } let k = plain(t).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "lesson"; while (D.lessons.some((l) => l[0] === k) || ["index", "edit", "404", "new"].includes(k) || store.get(DRAFT + k)) k += "-2";
      store.set(DRAFT + k, JSON.stringify({ base: null, isNew: true, images: {}, at: Date.now(), text: `title: ${t}\nsum: \nwords: \nchapter: ${D.parts[+$("#nc").value][1]}\nafter: ${$("#na").value}\n---\nWrite the first sentences here.\n` })); location.hash = k;
    };
  }
  async function openLesson(k, section) {
    T = null; bar(false); state(""); main.innerHTML = '<p class="load">One moment, the newest version is coming ...</p>'; let d = null; try { d = JSON.parse(store.get(DRAFT + k) || "null"); } catch (e) {}
    try {
      if (d && d.isNew) T = { key: k, base: null, was: "", text: d.text, undo: [], images: d.images || {}, urls: {}, videos: [], isNew: true };
      else { const [f, page] = await Promise.all([file(`src/${k}.md`), raw(`${k}.html`)]), t = f.text.replace(/\r/g, ""), own = metaOf(t).video.map((x) => x[0]); T = { key: k, base: f.sha, was: t, text: t, undo: [], images: {}, urls: {}, videos: videosIn(dom(page)).filter((v) => !own.includes(v.id)) }; if (d && d.text !== t) { T.text = d.text; T.base = d.base; T.images = d.images || {}; T.undo = [t]; } }
    } catch (e) { if (e.status === 401 || e.status === 403) return askKey(e.message); main.innerHTML = `<div class="intro"><h1>${e.status === 404 ? "This lesson does not exist" : "That did not work"}</h1><p>${esc(e.message)}</p><p><a class="btn" href="edit.html">Choose a lesson</a></p></div>`; return; }
    const P = draw(); hint(); if (section) { const h = P.heads.findIndex((x) => x[0] === section), i = h < 0 ? -1 : P.parts.map((p, n) => [p, n]).filter(([p]) => /^<h2/.test(p.html))[h][1]; const b = $(`.eb[data-i="${i}"]`); if (b) { b.classList.add("fresh"); b.scrollIntoView({ block: "start" }); scrollBy(0, -20); } } else scrollTo(0, 0);
  }
  function route() { if (busy) return; const h = decodeURIComponent(location.hash.slice(1)); if (!key) return askKey(); if (h === "new") return fresh(); if (!h) { list(); state(""); return; } const [k, s] = h.split("/"); if (!/^[\w-]+$/.test(k)) return list(); openLesson(k, s); }
  SD.link = (k, id) => `edit.html${location.search}#${k}${id && !/^picture-/.test(id) ? "/" + id : ""}`; addEventListener("hashchange", route);
  Promise.all(["500 15px Inter", "500 13px Inter", "400 13px Inter", "600 13px Inter"].map((f) => document.fonts.load(f))).then(() => document.fonts.ready).then(route);
})();
