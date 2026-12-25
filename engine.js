/* The page's own writer and drawer. Runs once, at build time, in a real browser, so every word is measured with the page's own fonts.
   parse(text) -> { meta, html, words, heads, figs }: a lesson in a light markup becomes finished HTML with finished pictures. */
(function (root) {
  "use strict";
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const NF = "500 15px Inter", EF = "500 13px Inter", SF = "400 13px Inter", BF = "600 13px Inter";
  const ctx = document.createElement("canvas").getContext("2d");
  const tw = (t, f) => { ctx.font = f + ", sans-serif"; return ctx.measureText(String(t)).width; };
  let uid = 0;
  const r1 = (n) => Math.round(n * 10) / 10;
  function wrap(text, font, max) {
    const out = [];
    String(text).split("^").forEach((part) => {
      let cur = "";
      part.trim().split(/\s+/).forEach((w) => { const t = cur ? cur + " " + w : w; if (cur && tw(t, font) > max) { out.push(cur); cur = w; } else cur = t; });
      out.push(cur);
    });
    return out;
  }
  const wide = (ls, f) => Math.max(...ls.map((t) => tw(t, f)));
  function txt(x, y, ls, cls, o = {}) {
    const lh = o.lh || 18, y0 = y - ((ls.length - 1) * lh) / 2, a = o.a || "middle";
    return ls.map((t, i) => `<text class="${cls}" x="${r1(x)}" y="${r1(y0 + i * lh)}" text-anchor="${a}" dominant-baseline="central">${esc(String(t).replace(/\*\*|`/g, ""))}</text>`).join("");
  }
  const box = (x, y, w, h, cls, rx = 8) => `<rect class="${cls}" x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="${rx}"/>`;
  const marker = (id, cls) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto-start-reverse"><path class="ah ${cls}" d="M0,0 L10,5 L0,10 z"/></marker>`;
  const defs = (id) => `<defs>${marker(id + "a", "")}${marker(id + "h", "hot")}${marker(id + "g", "good")}</defs>`;
  function svg(W, H, inner, cap, id, o = {}) {
    const x0 = o.x0 || 0, y0 = o.y0 || 0;
    return `<svg viewBox="${r1(x0)} ${r1(y0)} ${r1(W)} ${r1(H)}" data-w="${Math.round(W)}" style="max-width:${Math.round(W)}px;min-width:${Math.round(Math.min(W, Math.max(300, W * 0.86)))}px" role="img" aria-label="${esc(cap)}">${defs(id)}${inner}</svg>`;
  }

  /* ---------- flow: boxes on a grid, arrows between them ---------- */
  const hit = (a, b, p = 0) => a.x < b.x + b.w + p && a.x + a.w + p > b.x && a.y < b.y + b.h + p && a.y + a.h + p > b.y;
  function segHits(x1, y1, x2, y2, b) {
    const bx0 = b.x + 2, bx1 = b.x + b.w - 2, by0 = b.y + 2, by1 = b.y + b.h - 2;
    if (y1 === y2) return y1 > by0 && y1 < by1 && Math.max(x1, x2) > bx0 && Math.min(x1, x2) < bx1;
    if (x1 === x2) return x1 > bx0 && x1 < bx1 && Math.max(y1, y2) > by0 && Math.min(y1, y2) < by1;
    return false;
  }
  function roundPath(p) {
    let d = `M${r1(p[0][0])},${r1(p[0][1])}`;
    for (let i = 1; i < p.length; i++) {
      const [x, y] = p[i];
      if (i < p.length - 1) {
        const [px, py] = p[i - 1], [nx, ny] = p[i + 1], r = Math.min(9, Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2);
        d += ` L${r1(x - Math.sign(x - px) * r)},${r1(y - Math.sign(y - py) * r)} Q${r1(x)},${r1(y)} ${r1(x + Math.sign(nx - x) * r)},${r1(y + Math.sign(ny - y) * r)}`;
      } else d += ` L${r1(x)},${r1(y)}`;
    }
    return d;
  }
  function shape(k, x, y, w, h) {
    const l = x - w / 2, t = y - h / 2;
    if (k === "db") return `<path d="M${r1(l)},${r1(t + 7)} a${r1(w / 2)},7 0 0,1 ${r1(w)},0 v${r1(h - 14)} a${r1(w / 2)},7 0 0,1 ${r1(-w)},0 Z"/><ellipse cx="${r1(x)}" cy="${r1(t + 7)}" rx="${r1(w / 2)}" ry="7"/>`;
    if (k === "q") return `<rect x="${r1(l)}" y="${r1(t)}" width="${r1(w)}" height="${r1(h)}" rx="6"/>` + [13, 23, 33].map((d) => `<line x1="${r1(l + w - d)}" y1="${r1(t + 6)}" x2="${r1(l + w - d)}" y2="${r1(t + h - 6)}"/>`).join("");
    if (k === "st") return `<path d="M${r1(l)},${r1(t)} H${r1(l + w)} L${r1(l + w - 9)},${r1(t + h)} H${r1(l + 9)} Z"/>`;
    return `<rect x="${r1(l)}" y="${r1(t)}" width="${r1(w)}" height="${r1(h)}" rx="${k === "lb" || k === "p" ? r1(h / 2) : k === "c" ? 14 : 8}"/>`;
  }
  const KN = { c: "person or device", s: "service", hl: "main part", lb: "traffic splitter", db: "database", cache: "cache", q: "queue", st: "storage", w: "worker", x: "outside system", ok: "good result", bad: "problem", p: "state", t: "note" };
  function flow(src, cap, opt = {}) {
    const id = "f" + ++uid, nodes = {}, order = [], edges = [], zoneT = []; let href = {};
    src.forEach((ln) => {
      ln = ln.trim(); if (!ln) return;
      if (/^zone\s/.test(ln)) { const m = ln.match(/^zone\s+(.*?)@(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)$/); if (!m) throw new Error("bad zone " + ln); zoneT.push([m[1].trim(), +m[2], +m[3], +m[4], +m[5]]); return; }
      if (/^href\s/.test(ln)) { ln.slice(5).split("|").forEach((t) => { const [a, b] = t.split("="); href[a.trim()] = b.trim(); }); return; }
      if (/@-?[\d.]+,-?[\d.]+\s*(\||$)/.test(ln)) {
        ln.split("|").map((s) => s.trim()).filter(Boolean).forEach((tok) => {
          const m = tok.match(/^(.*?):(\w+)@(-?[\d.]+),(-?[\d.]+)$/); if (!m || !KN[m[2]]) throw new Error("bad node " + tok);
          const k = m[1].trim(); if (nodes[k]) throw new Error("twice " + k); nodes[k] = { label: k.replace(/#\d+$/, ""), kind: m[2], c: +m[3], r: +m[4] }; order.push(k);
        });
        return;
      }
      ln.split(";").map((s) => s.trim()).filter(Boolean).forEach((tok) => {
        const q = tok.match(/^(.*?)\s*(<>|~>|=>|\+>|>|--)\s*(.*)$/); let m = null;
        if (q) { const to = order.filter((k) => q[3] === k || q[3].startsWith(k + ":") || q[3].startsWith(k + " :")).sort((a, b) => b.length - a.length)[0]; if (to) m = [tok, q[1], q[2], to, q[3].slice(to.length).replace(/^\s*:\s*/, "")]; }
        if (!m || !nodes[m[1].trim()] || !nodes[m[3].trim()]) throw new Error("bad arrow " + tok);
        edges.push({ a: m[1].trim(), op: m[2], b: m[3].trim(), label: (m[4] || "").trim() });
      });
    });
    const usedC = [...new Set(order.map((k) => nodes[k].c))].sort((a, b) => a - b), usedR = [...new Set(order.map((k) => nodes[k].r))].sort((a, b) => a - b);
    order.forEach((k) => { nodes[k].c = usedC.indexOf(nodes[k].c); nodes[k].r = usedR.indexOf(nodes[k].r); });
    const seen = {}; order.forEach((k) => { const c = nodes[k].c + "," + nodes[k].r; if (seen[c]) throw new Error(`two boxes in one place: ${k} and ${seen[c]}`); seen[c] = k; });
    const remap = (v, u) => { let b = 0; u.forEach((x, i) => { if (x <= v) b = i; }); return b; };
    const cols = usedC.length, rows = usedR.length, maxW = opt.maxW || 168;
    order.forEach((k) => {
      const n = nodes[k]; n.ls = wrap(n.label, n.kind === "t" ? EF : NF, n.kind === "t" ? 220 : maxW); n.tw = wide(n.ls, n.kind === "t" ? EF : NF);
      n.w = n.kind === "t" ? n.tw + 8 : Math.max(108, n.tw + 32 + (n.kind === "q" ? 38 : 0)); n.h = n.kind === "t" ? 18 * n.ls.length + 6 : (n.kind === "db" ? 34 : 28) + 18 * n.ls.length;
    });
    edges.forEach((e) => { e.ls = e.label ? wrap(e.label, EF, 190) : []; e.lw = e.label ? wide(e.ls, EF) + 16 : 0; e.lh = e.ls.length * 17 + 5; });
    const colW = Array.from({ length: cols }, (_, c) => Math.max(70, ...order.filter((k) => nodes[k].c === c).map((k) => nodes[k].w)));
    const rowH = Array.from({ length: rows }, (_, r) => Math.max(40, ...order.filter((k) => nodes[k].r === r).map((k) => nodes[k].h)));
    const gapX = Array(Math.max(cols - 1, 0)).fill(52), gapY = Array(Math.max(rows - 1, 0)).fill(62), pairsSeen = {};
    edges.forEach((e) => {
      const A = nodes[e.a], B = nodes[e.b];
      if (A.r === B.r && A.c !== B.c) { const lo = Math.min(A.c, B.c), hi = Math.max(A.c, B.c); for (let c = lo; c < hi; c++) gapX[c] = Math.max(gapX[c], (e.lw + 30) / (hi - lo)); }
      if (A.c === B.c && A.r !== B.r) { const lo = Math.min(A.r, B.r), hi = Math.max(A.r, B.r); for (let r = lo; r < hi; r++) gapY[r] = Math.max(gapY[r], (e.lh + 42) / (hi - lo)); }
      const key = [e.a, e.b].sort().join("\u0000"); (pairsSeen[key] = pairsSeen[key] || []).push(e);
    });
    Object.values(pairsSeen).forEach((list) => {
      if (list.length < 2) return; const A = nodes[list[0].a], B = nodes[list[0].b];
      if (A.r === B.r && Math.abs(A.c - B.c) === 1) { const r = A.r, need = list.reduce((s, e) => s + e.lh, 0) + 24; rowH[r] = Math.max(rowH[r], need); }
      if (A.c === B.c && Math.abs(A.r - B.r) === 1) { const r = Math.min(A.r, B.r); gapY[r] = Math.max(gapY[r], 58); const c = A.c, need = Math.max(...list.map((e) => e.lw)) * 2 + 60; colW[c] = Math.max(colW[c], Math.min(need, 420)); }
    });
    [...new Set(zoneT.map((z) => remap(z[2], usedR)))].forEach((r) => { if (r > 0) gapY[r - 1] = Math.max(gapY[r - 1] + 34, 92); }); [...new Set(zoneT.map((z) => remap(z[4], usedR)))].forEach((r) => { if (r < rows - 1) gapY[r] += 8; }); [...new Set(zoneT.map((z) => remap(z[1], usedC)))].forEach((c) => { if (c > 0) gapX[c - 1] += 22; });
    const PX = 26, PY = zoneT.length ? 42 : 22, xs = [], ys = []; let acc = PX;
    for (let c = 0; c < cols; c++) { xs.push(acc + colW[c] / 2); acc += colW[c] + (gapX[c] || 0); } const W = acc + PX;
    acc = PY; for (let r = 0; r < rows; r++) { ys.push(acc + rowH[r] / 2); acc += rowH[r] + (gapY[r] || 0); } const H = acc + (zoneT.length ? 26 : 20);
    order.forEach((k) => { const n = nodes[k]; n.x = xs[n.c]; n.y = ys[n.r]; n.box = { x: n.x - n.w / 2, y: n.y - n.h / 2, w: n.w, h: n.h }; });
    const boxes = order.map((k) => ({ k, b: nodes[k].box }));
    const crossings = (pts, skip) => { let n = 0; for (let i = 1; i < pts.length; i++) boxes.forEach(({ k, b }) => { if ((k === skip[0] && i === 1) || (k === skip[1] && i === pts.length - 1)) return; if (segHits(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], b)) n++; }); return n; };
    Object.values(pairsSeen).forEach((list) => list.forEach((e, i) => { const A = nodes[e.a], B = nodes[e.b], step = A.r === B.r ? 24 : 22; e.off = list.length < 2 ? 0 : (i - (list.length - 1) / 2) * step; }));
    const placed = [], zt = []; let zones = "", wires = "", labels = "";
    zoneT.forEach(([name, a, b, c, d]) => {
      const c0 = remap(a, usedC), r0 = remap(b, usedR), c1 = remap(c, usedC), r1x = remap(d, usedR);
      const x0 = xs[c0] - colW[c0] / 2 - 13, x1 = xs[c1] + colW[c1] / 2 + 13, y0 = ys[r0] - rowH[r0] / 2 - 30, y1 = ys[r1x] + rowH[r1x] / 2 + 13;
      zones += `<rect class="zone" x="${r1(x0)}" y="${r1(y0)}" width="${r1(x1 - x0)}" height="${r1(y1 - y0)}" rx="12"/>`; zt.push({ name, x0, x1, y0, y1, w: tw(name, BF) + 12 });
    });
    const laneX = [PX / 2 - 4], laneY = [PY / 2 - 4];
    for (let c = 0; c < cols - 1; c++) laneX.push(xs[c] + colW[c] / 2 + gapX[c] / 2); laneX.push(W - PX / 2 + 4);
    for (let r = 0; r < rows - 1; r++) laneY.push(ys[r] + rowH[r] / 2 + gapY[r] / 2); laneY.push(H - 8);
    function routes(A, B, off) {
      const out = [], ax = A.x + off, ay = A.y + off, bx = B.x + off, by = B.y + off;
      if (A.r === B.r) out.push([[A.x + Math.sign(B.x - A.x) * A.w / 2, ay], [B.x - Math.sign(B.x - A.x) * B.w / 2, ay]]);
      if (A.c === B.c) out.push([[ax, A.y + Math.sign(B.y - A.y) * A.h / 2], [ax, B.y - Math.sign(B.y - A.y) * B.h / 2]]);
      if (A.r !== B.r && A.c !== B.c) {
        const sx = Math.sign(B.x - A.x), sy = Math.sign(B.y - A.y);
        out.push([[A.x + sx * A.w / 2, ay], [bx, ay], [bx, B.y - sy * B.h / 2]]); out.push([[ax, A.y + sy * A.h / 2], [ax, by], [B.x - sx * B.w / 2, by]]);
      }
      laneX.forEach((lx) => { const s1 = Math.sign(lx - A.x) || 1, s2 = Math.sign(lx - B.x) || 1; out.push([[A.x + s1 * A.w / 2, ay], [lx + off, ay], [lx + off, by], [B.x + s2 * B.w / 2, by]]); });
      laneY.forEach((ly) => { const s1 = Math.sign(ly - A.y) || 1, s2 = Math.sign(ly - B.y) || 1; out.push([[ax, A.y + s1 * A.h / 2], [ax, ly + off], [bx, ly + off], [bx, B.y + s2 * B.h / 2]]); });
      return out.map((p) => p.filter((q, i) => i === 0 || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 0.5));
    }
    const used = [], ports = [];
    function score(p, skip) {
      let len = 0, over = 0, cross = 0;
      for (let i = 1; i < p.length; i++) {
        const [x1, y1] = p[i - 1], [x2, y2] = p[i]; len += Math.abs(x2 - x1) + Math.abs(y2 - y1);
        used.forEach(([u1, v1, u2, v2, ua, ub, uo]) => {
          const near = (y1 === y2 && v1 === v2 && Math.abs(y1 - v1) < 5 && Math.min(Math.max(x1, x2), Math.max(u1, u2)) - Math.max(Math.min(x1, x2), Math.min(u1, u2)) > 8) || (x1 === x2 && u1 === u2 && Math.abs(x1 - u1) < 5 && Math.min(Math.max(y1, y2), Math.max(v1, v2)) - Math.max(Math.min(y1, y2), Math.min(v1, v2)) > 8);
          if (near) over += (ua === skip[0] || ub === skip[1]) && uo === skip[2] && uo !== "<>" ? 0.03 : 1;
          const hv = y1 === y2 && u1 === u2 ? [u1, y1, x1, x2, v1, v2] : x1 === x2 && v1 === v2 ? [x1, v1, u1, u2, y1, y2] : null;
          if (hv && hv[0] > Math.min(hv[2], hv[3]) + 3 && hv[0] < Math.max(hv[2], hv[3]) - 3 && hv[1] > Math.min(hv[4], hv[5]) + 3 && hv[1] < Math.max(hv[4], hv[5]) - 3) cross++;
        });
      }
      const ends = [p[0], p[p.length - 1]].filter((q) => ports.some((z) => Math.abs(z[0] - q[0]) < 7 && Math.abs(z[1] - q[1]) < 7 && !((z[2] === skip[0] || z[3] === skip[1]) && z[4] === skip[2] && z[4] !== "<>"))).length;
      return crossings(p, skip) * 10000 + over * 400 + ends * 300 + cross * 220 + (p.length - 2) * 60 + len / 10;
    }
    const wiresGeo = [];
    edges.forEach((e) => {
      const A = nodes[e.a], B = nodes[e.b], skip = [e.a, e.b, e.op]; let pts = null, best = Infinity;
      (e.off ? [e.off] : [0, 13, -13]).forEach((off) => routes(A, B, off).forEach((c) => { if (c.length < 2) return; const s = score(c, skip) + (off && !e.off ? 24 : 0); if (s < best) { best = s; pts = c; } }));
      e.pts = pts; for (let i = 1; i < pts.length; i++) used.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], e.a, e.b, e.op]);
      ports.push([pts[0][0], pts[0][1], e.a, e.b, e.op], [pts[pts.length - 1][0], pts[pts.length - 1][1], e.a, e.b, e.op]);
    });
    edges.forEach((e) => {
      const pts = e.pts.map((p) => p.slice()), n = pts.length, [lx, ly] = pts[n - 1], [px, py] = pts[n - 2], L = Math.hypot(lx - px, ly - py) || 1;
      if (e.op !== "--") pts[n - 1] = [lx - ((lx - px) / L) * 3, ly - ((ly - py) / L) * 3];
      const cls = e.op === "=>" ? " hot" : e.op === "+>" ? " good" : e.op === "~>" ? " async" : "", mk = id + (e.op === "=>" ? "h" : e.op === "+>" ? "g" : "a");
      wires += `<path class="wire${cls}" data-a="${esc(e.a)}" data-b="${esc(e.b)}" data-o="${esc(e.op)}" d="${roundPath(pts)}"${e.op === "--" ? "" : ` marker-end="url(#${mk})"`}${e.op === "<>" ? ` marker-start="url(#${mk})"` : ""}/>`;
      for (let i = 1; i < pts.length; i++) wiresGeo.push({ e, s: [pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]] });
    });
    zt.forEach((z) => {
      let bx = z.x0 + 8, by = z.y0 + 5, low = Infinity;
      for (const y of [z.y0 + 5, z.y1 - 24]) for (let x = z.x0 + 8; x + z.w <= z.x1 - 6 || x === z.x0 + 8; x += 6) {
        const r = { x, y, w: z.w, h: 20 }; let s = (x - z.x0) / 40 + (y === z.y0 + 5 ? 0 : 6); boxes.forEach(({ b }) => { if (hit(r, b, 2)) s += 1000; });
        wiresGeo.forEach((g) => { const q = { x: Math.min(g.s[0], g.s[2]) - 1, y: Math.min(g.s[1], g.s[3]) - 1, w: Math.abs(g.s[0] - g.s[2]) + 2, h: Math.abs(g.s[1] - g.s[3]) + 2 }; if (hit(r, q, 3)) s += 200; });
        if (s < low) { low = s; bx = x; by = y; }
      }
      zones += `<text class="zl" x="${r1(bx + 6)}" y="${r1(by + 10)}" dominant-baseline="central">${esc(z.name)}</text>`; placed.push({ x: bx, y: by, w: z.w, h: 20 });
    });
    const heads = []; edges.forEach((e) => { const n = e.pts.length, [x, y] = e.pts[n - 1], [u, v] = e.pts[n - 2], L = Math.hypot(x - u, y - v) || 1, one = (x0, y0, dx, dy) => { const cx = x0 + dx * 7, cy = y0 + dy * 7; heads.push({ x: cx - 7, y: cy - 7, w: 14, h: 14 }); }; if (e.op !== "--") one(x, y, (u - x) / L, (v - y) / L); if (e.op === "<>") { const [p, q] = e.pts[0], [m, w] = e.pts[1], K = Math.hypot(m - p, w - q) || 1; one(p, q, (m - p) / K, (w - q) / K); } });
    edges.forEach((e) => {
      if (!e.label) return;
      const pts = e.pts, segs = []; for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1], pts[i], Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])]);
      segs.sort((a, b) => b[2] - a[2]); let spot = null, low = Infinity;
      for (const [[ax, ay], [bx, by]] of segs) {
        const horiz = Math.abs(by - ay) < 1;
        for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
          const mx = ax + (bx - ax) * t, my = ay + (by - ay) * t;
          const tries = horiz ? [[mx - e.lw / 2, my - e.lh / 2], [mx - e.lw / 2, my - e.lh - 5], [mx - e.lw / 2, my + 5]] : [[mx - e.lw / 2, my - e.lh / 2], [mx + 7, my - e.lh / 2], [mx - 7 - e.lw, my - e.lh / 2]];
          tries.forEach(([x, y], ti) => {
            const r = { x, y, w: e.lw, h: e.lh }; let s = x < 2 || x + e.lw > W - 2 || y < 2 || y + e.lh > H - 2 ? 25 : 0;
            boxes.forEach(({ b }) => { if (hit(r, b, 3)) s += 1000; }); placed.forEach((q) => { if (hit(r, q, 3)) s += 1000; });
            wiresGeo.forEach((g) => { if (g.e === e) return; const q = { x: Math.min(g.s[0], g.s[2]) - 1, y: Math.min(g.s[1], g.s[3]) - 1, w: Math.abs(g.s[0] - g.s[2]) + 2, h: Math.abs(g.s[1] - g.s[3]) + 2 }; if (hit(r, q, 1)) s += 120; });
            heads.forEach((q, qi) => { if (hit(r, q, 0)) s += 90; });
            const segLen = Math.hypot(bx - ax, by - ay); if (ti === 0 && (horiz ? e.lw : e.lh) + 26 > segLen) s += 60;
            s += Math.abs(t - 0.5) * 12 + ti * 4; if (s < low) { low = s; spot = [x, y]; }
          });
        }
        if (low < 20) break;
      }
      placed.push({ x: spot[0], y: spot[1], w: e.lw, h: e.lh });
      labels += `<g class="lbl${e.op === "=>" ? " hot" : e.op === "+>" ? " good" : ""}">${box(spot[0], spot[1], e.lw, e.lh, "lb0", 6)}${txt(spot[0] + e.lw / 2, spot[1] + e.lh / 2 + 0.5, e.ls, "el", { lh: 17 })}</g>`;
    });
    const ns = order.map((k) => {
      const n = nodes[k]; if (n.kind === "t") return `<g class="note">${txt(n.x, n.y, n.ls, "el")}</g>`;
      const g = `<g class="node g-${n.kind}">${shape(n.kind, n.x, n.y, n.w, n.h)}${txt(n.x - (n.kind === "q" ? 19 : 0), n.y + (n.kind === "db" ? 5 : 0), n.ls, "nl")}</g>`;
      return href[k] ? `<a href="${esc(href[k])}">${g}</a>` : g;
    }).join("");
    let x0 = 0, y0 = 0, x1 = W, y1 = H; placed.forEach((q) => { x0 = Math.min(x0, q.x - 8); y0 = Math.min(y0, q.y - 8); x1 = Math.max(x1, q.x + q.w + 8); y1 = Math.max(y1, q.y + q.h + 8); });
    const flat = (k) => k.replace(/\^/g, " ").replace(/#(\d+)$/, " ($1)");
    const words = `Parts: ${order.filter((k) => nodes[k].kind !== "t").map((k) => `${flat(k)} (${KN[nodes[k].kind]})`).join(", ")}. Arrows: ${edges.map((e) => `${flat(e.a)} ${e.op === "<>" ? "<->" : e.op === "--" ? "is linked to" : "->"} ${flat(e.b)}${e.label ? `: ${flat(e.label)}` : ""}`).join("; ")}.${zoneT.length ? ` Groups: ${zoneT.map((z) => z[0]).join(", ")}.` : ""}${order.some((k) => nodes[k].kind === "t") ? ` Notes: ${order.filter((k) => nodes[k].kind === "t").map(flat).join("; ")}.` : ""}`;
    return { html: svg(x1 - x0, y1 - y0, zones + wires + ns + labels, cap, id, { x0, y0 }), words };
  }

  /* ---------- seq: who says what to whom, in order ---------- */
  function seq(src, cap) {
    const id = "s" + ++uid, ls0 = src.map((s) => s.trim()).filter(Boolean), nonum = ls0[0] === "nonum"; if (nonum) ls0.shift();
    const ps = ls0.shift().split("|").map((s) => s.trim()), ev = []; let num = 0;
    ls0.forEach((ln) => {
      let m;
      if ((m = ln.match(/^---([+!]?)\s*(.*)$/))) ev.push({ t: "band", cls: m[1] === "!" ? "hot" : m[1] === "+" ? "good" : "", ls: [m[2]] });
      else if (/^\[/.test(ln)) ev.push({ t: "state", s: ln.split(";").map((x) => { const q = x.trim().match(/^\[(\d)\]\s*(.*)$/); if (!q) throw new Error("bad state " + ln); return { a: +q[1], text: q[2] }; }) });
      else if ((m = ln.match(/^(\d)\s*(~>|=>|x>|\+>|>)\s*(\d)\s*:\s*(.*)$/))) { const [l, s] = m[4].split("||").map((x) => x.trim()); if (+m[1] === +m[3]) throw new Error("self arrow " + ln); ev.push({ t: "msg", a: +m[1], op: m[2], b: +m[3], label: l, sub: s || "", n: ++num }); }
      else if (/^\d[!+]?\s*:.*\|\|/.test(ln)) throw new Error("|| does not work in an own step: " + ln);
      else if ((m = ln.match(/^(\d)([!+]?)\s*:\s*(.*)$/))) ev.push({ t: "self", a: +m[1], cls: m[2] === "!" ? " hot" : m[2] === "+" ? " good" : "", text: m[3], n: 0 });
      else if ((m = ln.match(/^wait\s+(\d)\s*:\s*(.*)$/))) ev.push({ t: "self", a: +m[1], cls: " wait", text: m[2], n: 0 });
      else throw new Error("bad line " + ln);
    });
    ev.forEach((e) => [e.a, e.b].concat((e.s || []).map((x) => x.a)).forEach((i) => { if (i !== undefined && i >= ps.length) throw new Error("no such lane " + i); }));
    const pl = ps.map((p) => wrap(p, NF, 150)), pw = pl.map((l) => Math.max(104, wide(l, NF) + 30)), ph = Math.max(...pl.map((l) => l.length)) * 18 + 22, n = ps.length;
    const minGap = n === 2 ? 320 : n === 3 ? 215 : 150, gap = pw.slice(1).map((_, i) => Math.max(minGap, (pw[i] + pw[i + 1]) / 2 + 22)); let left = pw[0] / 2, right = pw[n - 1] / 2;
    const side = (i, w) => { if (i > 0) gap[i - 1] = Math.max(gap[i - 1], w / 2 + 24); else left = Math.max(left, w / 2); if (i < n - 1) gap[i] = Math.max(gap[i], w / 2 + 24); else right = Math.max(right, w / 2); };
    ev.forEach((e) => {
      if (e.t === "self") { e.ls = wrap(e.text, SF, n > 3 ? 170 : 210); e.w = wide(e.ls, SF) + 26; side(e.a, e.w); }
      if (e.t === "state") { e.s.forEach((x) => { x.w = tw(x.text, BF) + 26; side(x.a, x.w); }); e.s.forEach((x) => e.s.forEach((y) => { if (y.a === x.a + 1) gap[x.a] = Math.max(gap[x.a], (x.w + y.w) / 2 + 16); })); }
    });
    ev.forEach((e) => {
      if (e.t !== "msg") return; const lo = Math.min(e.a, e.b), hi = Math.max(e.a, e.b); e.ls = [e.label]; e.sl = e.sub ? wrap(e.sub, SF, 300) : [];
      const need = e.op === "x>" ? (Math.max(tw(e.label, EF), e.sub ? wide(e.sl, SF) : 0) + 44) / 0.62 : Math.max(tw(e.label, EF), e.sub ? wide(e.sl, SF) : 0) + 58; let have = 0; for (let i = lo; i < hi; i++) have += gap[i]; if (have < need) for (let i = lo; i < hi; i++) gap[i] += (need - have) / (hi - lo);
    });
    const PX = 14, xs = [PX + left]; for (let i = 1; i < n; i++) xs.push(xs[i - 1] + gap[i - 1]);
    let W = xs[n - 1] + right + PX; const bw = Math.max(0, ...ev.filter((e) => e.t === "band").map((e) => tw(e.ls[0], BF) + 40)); let shift = 0; if (bw > W - 2 * PX) { shift = (bw - (W - 2 * PX)) / 2; W += 2 * shift; for (let i = 0; i < n; i++) xs[i] += shift; }
    let y = 8 + ph + 16, body = "";
    ev.forEach((e) => {
      if (e.t === "band") { body += box(PX, y, W - 2 * PX, 30, "band " + e.cls, 6) + txt(W / 2, y + 15.5, e.ls, "bl " + e.cls); y += 46; }
      else if (e.t === "state") { e.s.forEach((x) => { body += `<g class="state">${box(xs[x.a] - x.w / 2, y, x.w, 26, "", 13)}${txt(xs[x.a], y + 13.5, [x.text], "sl")}</g>`; }); y += 40; }
      else if (e.t === "self") { const h = e.ls.length * 17 + 14; body += `<g class="self${e.cls}">${box(xs[e.a] - e.w / 2, y, e.w, h, "", 7)}${txt(xs[e.a], y + h / 2 + 0.5, e.ls, "tl", { lh: 17 })}</g>`; y += h + 14; }
      else {
        const dir = e.b > e.a ? 1 : -1, xa = xs[e.a] + dir * (nonum ? 2 : 11), xb = xs[e.b] - dir * 5, ly = y + 27, lost = e.op === "x>", x2 = !lost ? xb : Math.abs(e.a - e.b) > 1 ? (xs[e.b - dir] + xs[e.b]) / 2 : xa + (xb - xa) * 0.62;
        const cls = e.op === "=>" ? " hot" : e.op === "+>" ? " good" : e.op === "~>" ? " async" : lost ? " lost" : "", mk = id + (e.op === "=>" ? "h" : e.op === "+>" ? "g" : "a");
        body += `<line class="wire${cls}" x1="${r1(xa)}" y1="${ly}" x2="${r1(x2)}" y2="${ly}"${lost ? "" : ` marker-end="url(#${mk})"`}/>`;
        if (lost) body += `<path class="cross" d="M${r1(x2 - 7)},${ly - 7} l14,14 m0,-14 l-14,14"/>`;
        const mid = lost ? (xa + x2) / 2 - dir * 6 : (xs[e.a] + xs[e.b]) / 2; if (Math.abs(e.a - e.b) > 1) { const p1 = tw(e.label, BF) + 8; body += `<rect class="mbg" x="${r1(mid - p1 / 2)}" y="${r1(y + 1)}" width="${r1(p1)}" height="20"/>`; if (e.sl.length) { const p2 = wide(e.sl, SF) + 8; body += `<rect class="mbg" x="${r1(mid - p2 / 2)}" y="${r1(ly + 5)}" width="${r1(p2)}" height="${e.sl.length * 17 + 2}"/>`; } }
        body += txt(mid, y + 11, e.ls, "ml" + (cls === " async" || cls === " lost" ? "" : cls)); if (e.sl.length) body += txt(mid, ly + 7 + e.sl.length * 8.5, e.sl, "sub", { lh: 17 });
        if (!nonum) body += `<g class="num${cls === " async" ? "" : cls}"><circle cx="${r1(xs[e.a])}" cy="${ly}" r="11"/>${txt(xs[e.a], ly + 0.5, [String(e.n)], "nn")}</g>`;
        y += 40 + (e.sl.length ? e.sl.length * 17 + 6 : 6);
      }
    });
    const H = y + 6; let head = "";
    ps.forEach((p, i) => { head += `<line class="life" x1="${r1(xs[i])}" y1="${8 + ph}" x2="${r1(xs[i])}" y2="${r1(H - 6)}"/><g class="node g-${i === 0 ? "c" : "s"}">${box(xs[i] - pw[i] / 2, 8, pw[i], ph, "", 9)}${txt(xs[i], 8 + ph / 2 + 0.5, pl[i], "nl")}</g>`; });
    const f = (t) => t.replace(/\^/g, " "), P = ps.map(f);
    const words = `Between ${P.join(", ")}. In order: ${ev.map((e) => e.t === "band" ? `[${e.ls[0]}]` : e.t === "state" ? e.s.map((x) => `${P[x.a]} is now ${x.text}`).join(", ") : e.t === "self" ? `${P[e.a]}: ${f(e.text)}` : `${e.n}) ${P[e.a]} -> ${P[e.b]}: ${e.label}${e.sub ? ` (${f(e.sub)})` : ""}${e.op === "x>" ? " [lost on the way]" : ""}`).join("; ")}.`;
    return { html: svg(W, H, head + body, cap, id), words };
  }

  /* ---------- ring: consistent hashing ---------- */
  function ring(src, cap) {
    const id = "r" + ++uid, W = 580, H = 400, cx = 290, cy = 200, R = 126, pt = (d, r) => [cx + r * Math.sin((d * Math.PI) / 180), cy - r * Math.cos((d * Math.PI) / 180)];
    const L = {}; src.forEach((l) => { const m = l.trim().match(/^(nodes|keys|gone|new|copy)\s*:\s*(.*)$/); if (m) L[m[1]] = m[2]; });
    const nodes = L.nodes.split(",").map((t) => { const [n, a] = t.split("@"); return { n: n.trim(), a: +a }; }), gone = (L.gone || "").split(",").map((s) => s.trim()).filter(Boolean), fresh = (L.new || "").split(",").map((s) => s.trim()).filter(Boolean), cps = (L.copy || "").split(",").map((s) => s.trim()).filter(Boolean);
    const keys = (L.keys || "").split(",").map((s) => s.trim()).filter(Boolean).map((t) => { const m = t.match(/^(.*?)@(-?[\d.]+)>(.*)$/); return { n: m[1].trim(), a: +m[2], to: m[3].trim() }; });
    let out = `<circle cx="${cx}" cy="${cy}" r="${R}" class="wire"/>`, over = "", lb = "";
    nodes.forEach((n) => { const [x, y] = pt(n.a, R), g = gone.includes(n.n), f = fresh.includes(n.n); out += `<g class="rn${g ? " gone" : f || cps.includes(n.n) ? " fresh" : ""}"><circle cx="${r1(x)}" cy="${r1(y)}" r="22"/>${txt(x, y + 0.5, [n.n], "nl")}</g>`; });
    keys.forEach((k) => {
      const o = nodes.find((n) => n.n === k.to), [kx, ky] = pt(k.a, R); over += box(kx - 6, ky - 6, 12, 12, "rk", 3); let short = false;
      if (o) { let end = o.a; while (end <= k.a) end += 360; short = end - k.a < 20; const stop = end - 9, st = Math.max(2, Math.round((stop - k.a) / 5)), p = []; for (let s = 0; s <= st; s++) { const [x, y] = pt(k.a + ((stop - k.a) * s) / st, R + 36); p.push(`${r1(x)},${r1(y)}`); } if (!short) over += `<polyline class="wire hot" points="${p.join(" ")}" marker-end="url(#${id}h)"/>`; }
      const name = short ? `${k.n} to ${k.to}` : k.n, lw = tw(name, EF) + 16, [tx, ty] = pt(k.a, R - 44); lb += `<g class="lbl">${box(tx - lw / 2, ty - 11, lw, 22, "lb0", 6)}${txt(tx, ty + 0.5, [name], "el")}</g>`;
    });
    return { html: svg(W, H, out + over + lb, cap, id), words: `A circle with servers ${nodes.map((n) => `${n.n} at ${n.a} degrees${gone.includes(n.n) ? " (removed)" : fresh.includes(n.n) ? " (new)" : cps.includes(n.n) ? " (has a copy)" : ""}`).join(", ")}. Going clockwise, ${keys.map((k) => `key ${k.n} at ${k.a} degrees goes to server ${k.to}`).join("; ")}.` };
  }

  /* ---------- tree: indentation = level; [10, 20] = a node with keys; * = on the path ---------- */
  function tree(src, cap) {
    const id = "t" + ++uid, rootN = { k: [], d: -1 }, st = [rootN]; let linked = false, all = [];
    src.filter((l) => l.trim()).forEach((l) => {
      if (/^leaves linked$/.test(l.trim())) { linked = true; return; }
      const d = Math.floor(l.match(/^ */)[0].length / 2); let t = l.trim(), hl = false, dim = false; if (/\*$/.test(t)) { hl = true; t = t.slice(0, -1).trim(); } if (/~$/.test(t)) { dim = true; t = t.slice(0, -1).trim(); }
      const m = t.match(/^\[(.*?)\]\s*(.*)$/), N = { k: [], d, hl, dim, cells: m ? m[1].split(",").map((s) => s.trim()) : null, sub: m ? m[2] : "", text: t };
      while (st.length && st[st.length - 1].d >= d) st.pop(); st[st.length - 1].k.push(N); st.push(N); all.push(N);
    });
    all.forEach((N) => { if (N.cells) { N.cw = Math.max(34, ...N.cells.map((c) => tw(c, NF) + 18)); N.w = Math.max(N.cw * N.cells.length, N.sub ? tw(N.sub, SF) : 0); N.h = 34 + (N.sub ? 18 : 0); } else { N.ls = wrap(N.text, NF, 150); N.w = Math.max(54, wide(N.ls, NF) + 26); N.h = N.ls.length * 18 + 18; } });
    const maxD = Math.max(...all.map((n) => n.d)), lvl = Array.from({ length: maxD + 1 }, (_, d) => Math.max(...all.filter((n) => n.d === d).map((n) => n.h)));
    const GX = linked ? 30 : 18, GY = 46, sw = (n) => (n.sw = Math.max(n.w, n.k.reduce((s, c) => s + sw(c), 0) + GX * Math.max(0, n.k.length - 1))); const tops = rootN.k; tops.forEach(sw);
    const ys = []; let a = 14; lvl.forEach((h) => { ys.push(a); a += h + GY; }); const H = a - GY + 14;
    const place = (n, x) => { n.x = x + n.sw / 2; const tot = n.k.reduce((s, c) => s + c.sw, 0) + GX * Math.max(0, n.k.length - 1); let cx = x + (n.sw - tot) / 2; n.k.forEach((c) => { place(c, cx); cx += c.sw + GX; }); if (n.k.length && !n.cells) n.x = (n.k[0].x + n.k[n.k.length - 1].x) / 2; };
    let x = 14; tops.forEach((t) => { place(t, x); x += t.sw + GX; }); const W = x - GX + 14; let wires = "", ns = "";
    all.forEach((n) => {
      const y = ys[n.d];
      n.k.forEach((c, i) => { const sx = n.cells ? n.x - (n.cw * n.cells.length) / 2 + Math.min(i, n.cells.length) * n.cw : n.x, y1 = y + (n.cells ? 34 : n.h), y2 = ys[c.d], my = y1 + (y2 - y1) / 2, hot = n.hl && c.hl; wires += `<path class="wire${hot ? " hot" : ""}" d="M${r1(sx)},${r1(y1)} C${r1(sx)},${r1(my)} ${r1(c.x)},${r1(my)} ${r1(c.x)},${r1(y2 - 3)}" marker-end="url(#${id}${hot ? "h" : "a"})"/>`; });
      if (n.cells) { const l = n.x - (n.cw * n.cells.length) / 2; ns += `<g class="tn${n.hl ? " hl" : ""}${n.dim ? " dim" : ""}">${box(l, y, n.cw * n.cells.length, 34, "", 6)}${n.cells.map((c, i) => (i ? `<line x1="${r1(l + i * n.cw)}" y1="${y}" x2="${r1(l + i * n.cw)}" y2="${y + 34}"/>` : "") + txt(l + (i + 0.5) * n.cw, y + 17.5, [c], "nl")).join("")}${n.sub ? txt(n.x, y + 45, [n.sub], "sub") : ""}</g>`; }
      else ns += `<g class="tn${n.hl ? " hl" : ""}${n.dim ? " dim" : ""}">${box(n.x - n.w / 2, y, n.w, n.h, "", 8)}${txt(n.x, y + n.h / 2 + 0.5, n.ls, "nl")}</g>`;
    });
    if (linked) { const lf = all.filter((n) => n.d === maxD).sort((p, q) => p.x - q.x); lf.forEach((n, i) => { const m = lf[i + 1]; if (m) wires += `<line class="wire" x1="${r1(n.x + (n.cells ? n.cw * n.cells.length : n.w) / 2)}" y1="${ys[maxD] + 17}" x2="${r1(m.x - (m.cells ? m.cw * m.cells.length : m.w) / 2 - 4)}" y2="${ys[maxD] + 17}" marker-end="url(#${id}a)"/>`; }); }
    const say = (n) => `${n.text.replace(/\^/g, " ")}${n.hl ? " (on the path)" : ""}${n.k.length ? ` -> { ${n.k.map(say).join("; ")} }` : ""}`;
    return { html: svg(W, H, wires + ns, cap, id), words: `Tree from top to bottom: ${tops.map(say).join("; ")}.${linked ? " The bottom nodes are linked left to right." : ""}` };
  }

  /* ---------- cells: arrays, logs, windows ---------- */
  function cells(src, cap) {
    const id = "c" + ++uid, rows = [];
    src.map((l) => l.trim()).filter(Boolean).forEach((l) => {
      let m;
      if ((m = l.match(/^row(?:\s+(.*?))?\s*:\s*(.*)$/))) rows.push({ name: m[1] || "", c: m[2].split(",").map((s) => { const q = s.trim().match(/^(.*?)(?::(ok|hot|dim|warm|cool|new|gap))?$/); return { t: q[1], k: q[2] || "" }; }), br: [], pt: [] });
      else if ((m = l.match(/^brace\s+(\d+)(?:-(\d+))?\s*:\s*(.*)$/))) rows[rows.length - 1].br.push({ a: +m[1], b: +(m[2] || m[1]), t: m[3] });
      else if ((m = l.match(/^ptr\s+(\d+)\s*:\s*(.*)$/))) rows[rows.length - 1].pt.push({ a: +m[1], t: m[2] });
      else if ((m = l.match(/^note\s*:\s*(.*)$/))) rows.push({ note: m[1] });
      else throw new Error("bad cells line " + l);
    });
    const R = rows.filter((r) => r.c), cw = Math.max(38, ...R.flatMap((r) => r.c.map((c) => wide(wrap(c.t, NF, 120), NF) + 18))), nl = Math.max(0, ...R.map((r) => (r.name ? wide(wrap(r.name, BF, 130), BF) : 0))), X0 = 16 + (nl ? nl + 14 : 0);
    let W = X0 + cw * Math.max(...R.map((r) => r.c.length)) + 16, y = 12, out = "", minX = 0;
    /* level of each label so that no label touches another, and no stem runs through a label that is nearer to the cells */
    const lay = (list, mid) => {
      list.forEach((p) => { p.ls = wrap(p.t, SF, 170); p.w = wide(p.ls, SF); p.x = mid(p); p.x0 = p.x - p.w / 2 - 8; p.x1 = p.x + p.w / 2 + 8; });
      const go = (ord) => { const put = []; let bad = 0; ord.forEach((p) => { let k = 0, ok = false; for (; k < 9; k++) { ok = !put.some((q) => (q.k === k && p.x0 < q.p.x1 && p.x1 > q.p.x0) || (q.k < k && p.x > q.p.x0 + 3 && p.x < q.p.x1 - 3) || (q.k > k && q.p.x > p.x0 + 3 && q.p.x < p.x1 - 3)); if (ok) break; } if (!ok) { bad++; k = Math.max(0, ...put.map((q) => q.k)) + 1; } put.push({ p, k }); }); return { put, cost: bad * 100 + Math.max(0, ...put.map((q) => q.k)) }; };
      const a = go(list), b = go(list.slice().reverse()), best = b.cost < a.cost ? b : a; best.put.forEach((q) => { q.p.lv = q.k; minX = Math.min(minX, q.p.x0); W = Math.max(W, q.p.x1 + 8); }); return list.length ? Math.max(...best.put.map((q) => q.k)) + 1 : 0;
    };
    rows.forEach((r) => {
      if (r.note) { out += txt(X0, y + 9, [r.note], "tl", { a: "start" }); W = Math.max(W, X0 + tw(r.note, SF) + 16); y += 30; return; }
      const np = lay(r.pt, (p) => X0 + (p.a + 0.5) * cw), pl = Math.max(0, ...r.pt.map((p) => p.ls.length)), ph = np * (pl * 17 + 10); if (np) y += ph + 28;
      r.pt.forEach((p) => { const ty = y - 30 - p.lv * (pl * 17 + 10) - (p.ls.length * 17) / 2; out += txt(p.x, ty, p.ls, "tl", { lh: 17 }) + `<line class="wire hot" x1="${r1(p.x)}" y1="${r1(ty + (p.ls.length * 17) / 2 + 1)}" x2="${r1(p.x)}" y2="${r1(y - 4)}" marker-end="url(#${id}h)"/>`; });
      const hh = Math.max(...r.c.map((c) => wrap(c.t, NF, 120).length)) * 18 + 20; if (r.name) out += txt(X0 - 14, y + hh / 2, wrap(r.name, BF, 130), "zl2", { a: "end", lh: 17 });
      r.c.forEach((c, i) => { if (c.k !== "gap") out += `<g class="cell ${c.k}">${box(X0 + i * cw + 1.5, y, cw - 3, hh, "", 5)}${txt(X0 + (i + 0.5) * cw, y + hh / 2 + 0.5, wrap(c.t, NF, 120), "nl")}</g>`; else out += txt(X0 + (i + 0.5) * cw, y + hh / 2, [c.t], "nl"); }); y += hh;
      const nb = lay(r.br, (p) => X0 + ((p.a + p.b + 1) / 2) * cw), bl = Math.max(0, ...r.br.map((p) => p.ls.length));
      r.br.forEach((p) => { const xa = X0 + p.a * cw + 4, xb = X0 + (p.b + 1) * cw - 4, yy = y + 6, ty = yy + 22 + p.lv * (bl * 17 + 8) + ((p.ls.length - 1) * 17) / 2; out += `<path class="brace" d="M${r1(xa)},${yy} v7 H${r1(xb)} v-7 M${r1(p.x)},${yy + 7} V${r1(ty - (p.ls.length * 17) / 2 - 1)}"/>` + txt(p.x, ty + 2, p.ls, "tl", { lh: 17 }); });
      y += nb ? 16 + nb * (bl * 17 + 8) + 16 : 18;
    });
    return { html: svg(W - minX + (minX < 0 ? 8 : 0), y, out, cap, id, { x0: minX < 0 ? minX - 8 : 0 }), words: rows.map((r) => r.note ? `Note: ${r.note}.` : `${r.name ? r.name + ": " : "Cells: "}${r.c.map((c) => c.t).join(" | ")}.${r.br.map((b) => ` Cells ${b.a + 1}${b.b > b.a ? " to " + (b.b + 1) : ""}: ${b.t}.`).join("")}${r.pt.map((p) => ` Arrow at cell ${p.a + 1} (${r.c[p.a] ? r.c[p.a].t : ""}): ${p.t}.`).join("")}`).join(" ") };
  }

  /* ---------- lanes: what happens when, side by side ---------- */
  function lanes(src, cap) {
    const id = "l" + ++uid, L = [], marks = []; let ticks = [], unit = "";
    src.map((l) => l.trim()).filter(Boolean).forEach((l) => {
      let m;
      if ((m = l.match(/^x\s*:\s*(.*)$/))) ticks = m[1].split(",").map((s) => s.trim());
      else if ((m = l.match(/^lane\s+(.*?)\s*::\s*(.*)$/))) L.push({ name: m[1], b: m[2].split(";").map((s) => s.trim()).filter(Boolean).map((s) => { const q = s.match(/^([\d.]+)-([\d.]+)\s+(.*?)(?::(ok|hot|dim|warm|cool|new))?$/); if (!q) throw new Error("bad block " + s); return { a: +q[1], z: +q[2], t: q[3], k: q[4] || "" }; }) });
      else if ((m = l.match(/^mark\s+([\d.]+)\s*:\s*(.*)$/))) marks.push({ x: +m[1], t: m[2] });
      else throw new Error("bad lanes line " + l);
    });
    const max = Math.max(ticks.length - 1, ...L.flatMap((n) => n.b.map((b) => b.z))), nm = Math.max(...L.map((n) => wide(wrap(n.name, BF, 120), BF))) + 14;
    let u = 40; L.forEach((n) => n.b.forEach((b) => { const word = Math.max(...b.t.split(/[\s^]+/).map((w) => tw(w, EF))); u = Math.max(u, (Math.max(word, Math.min(tw(b.t, EF), 96)) + 16) / (b.z - b.a)); })); u = Math.min(Math.max(u, 560 / max), 170); ticks.forEach((t) => { u = Math.max(u, tw(t, SF) + 10); });
    const X0 = 14 + nm; let y = 12, out = "", under = "", mline = ""; const mk = marks.map((m) => ({ ...m, ls: wrap(m.t, SF, 170) })), mh = mk.length ? Math.max(...mk.map((m) => m.ls.length)) * 17 + 8 : 0; const lv = []; mk.forEach((m) => { const w = wide(m.ls, SF), x = X0 + m.x * u, a = x - w / 2 - 6, b = x + w / 2 + 6; let k = 0; while ((lv[k] || []).some(([p, q]) => a < q && b > p)) k++; (lv[k] = lv[k] || []).push([a, b]); m.lv = k; m.px = x; }); y += lv.length * mh;
    const top = y; let W = X0 + max * u + 20;
    L.forEach((n, i) => {
      const rowsT = []; n.b.forEach((b) => { b.ls = wrap(b.t, EF, (b.z - b.a) * u - 12); b.h = b.ls.length * 17 + 13; let k = 0; while ((rowsT[k] || []).some((c) => b.a < c.z - 1e-6 && b.z > c.a + 1e-6)) k++; (rowsT[k] = rowsT[k] || []).push(b); b.r = k; });
      const hs = rowsT.map((r) => Math.max(...r.map((b) => b.h))), y0 = y + 8; let yy = y0; const tops = hs.map((h) => { const t = yy; yy += h + 6; return t; }); const h = yy - y + 4;
      under += `<rect class="lane${i % 2 ? " odd" : ""}" x="6" y="${r1(y)}" width="${r1(W - 12)}" height="${r1(h)}" rx="8"/>` + txt(X0 - 10, y + h / 2, wrap(n.name, BF, 120), "zl2", { a: "end", lh: 17 });
      n.b.forEach((b) => { out += `<g class="cell ${b.k}">${box(X0 + b.a * u + 1.5, tops[b.r], (b.z - b.a) * u - 3, hs[b.r], "", 5)}${txt(X0 + ((b.a + b.z) / 2) * u, tops[b.r] + hs[b.r] / 2 + 0.5, b.ls, "el2", { lh: 17 })}</g>`; }); y += h + 8;
    });
    mk.forEach((m) => { const ty = 12 + (lv.length - 1 - m.lv) * mh + (m.ls.length * 17) / 2; mline += `<line class="mark" x1="${r1(m.px)}" y1="${r1(ty + (m.ls.length * 17) / 2 + 2)}" x2="${r1(m.px)}" y2="${r1(y - 4)}"/>`; out += txt(m.px, ty, m.ls, "tl hot", { lh: 17 }); W = Math.max(W, m.px + wide(m.ls, SF) / 2 + 12); });
    if (ticks.length) { ticks.forEach((t, i) => { out += `<line class="axis" x1="${r1(X0 + i * u)}" y1="${r1(y)}" x2="${r1(X0 + i * u)}" y2="${r1(y + 6)}"/>` + txt(X0 + i * u, y + 17, [t], "tk"); }); out += `<line class="axis" x1="${r1(X0)}" y1="${r1(y)}" x2="${r1(X0 + max * u)}" y2="${r1(y)}"/>`; y += 30; W = Math.max(W, X0 + (ticks.length - 1) * u + tw(ticks[ticks.length - 1], SF) / 2 + 12); }
    const T = (v) => (ticks[v] !== undefined ? ticks[v] : `${v}`);
    return { html: svg(W, y, under + mline + out, cap, id), words: `Timeline. ${L.map((n) => `${n.name.replace(/\^/g, " ")}: ${n.b.map((b) => `${b.t.replace(/\^/g, " ")} from ${T(b.a)} to ${T(b.z)}`).join(", ")}`).join(". ")}.${mk.map((m) => ` At ${T(m.x)}: ${m.t}.`).join("")}` };
  }

  /* ---------- plot: a line over time ---------- */
  function plot(src, cap) {
    const id = "p" + ++uid, o = { x: "", y: "", lines: [], marks: [], xt: null, yt: null };
    src.map((l) => l.trim()).filter(Boolean).forEach((l) => {
      let m;
      if ((m = l.match(/^(x|y)\s*:\s*(.*)$/))) o[m[1]] = m[2]; else if ((m = l.match(/^(xt|yt)\s*:\s*(.*)$/))) o[m[1]] = m[2].split(",").map((s) => { const [v, t] = s.trim().split("="); return { v: +v, t: t || (m[1] === "yt" && +v >= 1000 ? (+v).toLocaleString("en-US") : v) }; });
      else if ((m = l.match(/^line(?:\s+(.*?))?(?:\s+\[(hot|good|dim)\])?\s*:\s*(.*)$/))) o.lines.push({ n: (m[1] || "").replace(/^\[(hot|good|dim)\]$/, ""), k: m[2] || ((m[1] || "").match(/^\[(hot|good|dim)\]$/) || [])[1] || "", p: m[3].split(",").map((s) => s.trim().split(/\s+/).map(Number)) });
      else if ((m = l.match(/^mark\s+([\d.]+)\s+([\d.]+)\s*(al|ar|bl|br|l|r|a|b)?\s*:\s*(.*)$/))) o.marks.push({ x: +m[1], y: +m[2], d: m[3] || "r", t: m[4] }); else throw new Error("bad plot line " + l);
    });
    const all = o.lines.flatMap((l) => l.p), xm = Math.max(...all.map((p) => p[0]), ...(o.xt || []).map((t) => t.v)), ym = Math.max(...all.map((p) => p[1]), ...(o.yt || []).map((t) => t.v)) * 1.06;
    const lp = 20 + Math.max(24, ...(o.yt || []).map((t) => tw(t.t, SF))), W = 720, H = 320, x0 = lp + 10, x1 = W - 24 - Math.max(0, ...o.lines.map((l) => (l.n ? tw(l.n, BF) + 6 : 0))), y0 = H - 52, y1 = 34, X = (v) => x0 + (v / xm) * (x1 - x0), Y = (v) => y0 - (v / ym) * (y0 - y1);
    let out = txt(x0 - 2, 14, [o.y], "tk", { a: "start" }); (o.yt || []).forEach((t) => { out += `<line class="grid" x1="${r1(x0)}" y1="${r1(Y(t.v))}" x2="${r1(x1)}" y2="${r1(Y(t.v))}"/>` + txt(x0 - 8, Y(t.v), [t.t], "tk", { a: "end" }); });
    (o.xt || []).forEach((t) => { out += txt(X(t.v), y0 + 16, [t.t], "tk"); }); out += `<line class="axis" x1="${r1(x0)}" y1="${r1(y0)}" x2="${r1(x1)}" y2="${r1(y0)}"/>` + txt((x0 + x1) / 2, H - 14, [o.x], "tk");
    const ends = [];
    o.lines.forEach((l) => { out += `<polyline class="pl ${l.k}" points="${l.p.map((p) => `${r1(X(p[0]))},${r1(Y(p[1]))}`).join(" ")}"/>`; if (l.n) { const e = l.p[l.p.length - 1]; ends.push({ l, x: X(e[0]) + 8, y: Y(e[1]) }); } });
    ends.sort((a, b) => a.y - b.y); /* names at the right end keep a distance from each other */
    for (let k = 0; k < 6; k++) for (let i = 1; i < ends.length; i++) { const a = ends[i - 1], b = ends[i], d = 16 - (b.y - a.y); if (d > 0.1 && Math.abs(a.x - b.x) < 60) { a.y -= d / 2; b.y += d / 2; } }
    ends.forEach((e) => { out += txt(e.x, e.y, [e.l.n], "zl2 " + e.l.k, { a: "start" }); });
    o.marks.forEach((m) => { const x = X(m.x), y = Y(m.y), ls = wrap(m.t, SF, 170), dx = m.d === "l" ? -12 : m.d === "r" ? 12 : /l$/.test(m.d) ? -4 : /r$/.test(m.d) ? 4 : 0, dy = m.d[0] === "a" ? -10 - ls.length * 8.5 : m.d[0] === "b" ? 10 + ls.length * 8.5 : 0; out += `<circle class="dot" cx="${r1(x)}" cy="${r1(y)}" r="5"/>` + txt(x + dx, y + dy, ls, "tl bg", { a: /l$/.test(m.d) ? "end" : /r$/.test(m.d) ? "start" : "middle", lh: 17 }); });
    return { html: svg(W, H, out, cap, id), words: `Chart of ${o.y} against ${o.x}. ${o.lines.map((l) => `${l.n || "Line"}: ${l.p.map((p) => `(${p[0]}, ${p[1]})`).join(" ")}`).join(". ")}.${o.marks.map((m) => ` At (${m.x}, ${m.y}): ${m.t}.`).join("")}` };
  }

  /* ---------- map: boxes, points, circles and lines on a plain (y grows downwards) ---------- */
  function map(src, cap) {
    const id = "m" + ++uid; let sx = 100, sy = 60, W = 600; const el = []; const say = [], bare = [];
    const nums = (s) => s.trim().split(/\s+/).map(Number), pts = (s) => s.split(",").map((q) => nums(q));
    src.map((l) => l.trim()).filter(Boolean).forEach((l) => {
      let m;
      if ((m = l.match(/^size\s*:\s*([\d.]+)\s*,\s*([\d.]+)$/))) { sx = +m[1]; sy = +m[2]; }
      else if ((m = l.match(/^px\s*:\s*(\d+)$/))) W = +m[1];
      else if ((m = l.match(/^grid\s*:\s*(\d+)\s*,\s*(\d+)$/))) el.push({ g: "grid", a: +m[1], b: +m[2] });
      else if ((m = l.match(/^(area|hex|dot|circle)\s+([\d.\s-]+?)(?:\s+\[(\w+)\])?(?:\s+(c|l|r|a|b))?\s*(?::\s*(.*))?$/))) el.push({ g: m[1], n: nums(m[2]), k: m[3] || "", d: m[4] || "", t: m[5] || "" });
      else if ((m = l.match(/^(path|shape)(?:\s+\[(\w+)\])?\s*:\s*([\d.\s,-]+?)(?:\s*\|\s*(.*))?$/))) el.push({ g: m[1], k: m[2] || "", p: pts(m[3]), t: m[4] || "" });
      else if ((m = l.match(/^text\s+([\d.]+)\s+([\d.]+)(?:\s+\[(big)\])?\s*(l|r|c)?\s*:\s*(.*)$/))) el.push({ g: "text", n: [+m[1], +m[2]], k: m[3] || "", d: m[4] || "c", t: m[5] });
      else throw new Error("bad map line " + l);
      const e = el[el.length - 1]; if (e && e.n && e.n.some((v) => !Number.isFinite(v))) throw new Error("bad number in " + l);
    });
    const pad = 10, u = (W - 2 * pad) / sx, H = sy * u + 2 * pad, X = (v) => pad + v * u, Y = (v) => pad + v * u; let back = "", out = "", lab = "";
    const lines = (t, w) => wrap(t, SF, w);
    el.forEach((e) => {
      if (e.g === "grid") { for (let i = 0; i <= e.a; i++) back += `<line class="grid" x1="${r1(X((i * sx) / e.a))}" y1="${r1(Y(0))}" x2="${r1(X((i * sx) / e.a))}" y2="${r1(Y(sy))}"/>`; for (let i = 0; i <= e.b; i++) back += `<line class="grid" x1="${r1(X(0))}" y1="${r1(Y((i * sy) / e.b))}" x2="${r1(X(sx))}" y2="${r1(Y((i * sy) / e.b))}"/>`; }
      else if (e.g === "area") { const [x, y, w, h] = e.n; if (!(h > 0)) throw new Error("area needs x y width height"); out += `<rect class="ma ${e.k}" x="${r1(X(x))}" y="${r1(Y(y))}" width="${r1(w * u)}" height="${r1(h * u)}" rx="2"/>`; if (e.t) { const ls = lines(e.t, w * u - 10); lab += e.d === "c" ? txt(X(x + w / 2), Y(y + h / 2), ls, "mt", { lh: 16 }) : e.d === "b" ? txt(X(x) + 7, Y(y + h) - 6 - ls.length * 8, ls, "mt", { a: "start", lh: 16 }) : e.d === "r" ? txt(X(x + w) - 7, Y(y) + 6 + ls.length * 8, ls, "mt", { a: "end", lh: 16 }) : txt(X(x) + 7, Y(y) + 6 + ls.length * 8, ls, "mt", { a: "start", lh: 16 }); } if (!e.t && !e.k) bare.push([x, y, w, h]); else say.push(`box${e.t ? ` "${e.t}"` : ""} from (${x}, ${y}) to (${r1(x + w)}, ${r1(y + h)})${e.k ? ` [${e.k}]` : ""}`); }
      else if (e.g === "hex") { const [x, y, r] = e.n, P = [0, 1, 2, 3, 4, 5].map((i) => [X(x) + r * u * Math.sin((i * Math.PI) / 3), Y(y) - r * u * Math.cos((i * Math.PI) / 3)]); out += `<polygon class="ma ${e.k}" points="${P.map((q) => q.map(r1).join(",")).join(" ")}"/>`; if (e.t) lab += txt(X(x), Y(y), lines(e.t, r * u * 1.6), "mt", { lh: 16 }); say.push(`hexagon${e.t ? ` "${e.t}"` : ""} around (${x}, ${y})${e.k ? ` [${e.k}]` : ""}`); }
      else if (e.g === "circle") { const [x, y, r] = e.n; out += `<circle class="mc ${e.k}" cx="${r1(X(x))}" cy="${r1(Y(y))}" r="${r1(r * u)}"/>`; if (e.t) lab += e.d === "b" ? txt(X(x), Y(y + r) + 12, [e.t], "mt bg") : txt(X(x), Y(y - r) - 11, [e.t], "mt bg"); say.push(`circle${e.t ? ` "${e.t}"` : ""} around (${x}, ${y}) with radius ${r}`); }
      else if (e.g === "shape") { out += `<polygon class="ma ${e.k}" points="${e.p.map((q) => `${r1(X(q[0]))},${r1(Y(q[1]))}`).join(" ")}"/>`; if (e.t) { const cx = e.p.reduce((a, q) => a + q[0], 0) / e.p.length, cy = e.p.reduce((a, q) => a + q[1], 0) / e.p.length; lab += txt(X(cx), Y(cy), lines(e.t, 140), "mt", { lh: 16 }); } const xs = e.p.map((q) => q[0]), ys = e.p.map((q) => q[1]); say.push(`shape${e.t ? ` "${e.t}"` : ""} ${e.p.length > 8 ? `with ${e.p.length} corners, from (${Math.min(...xs)}, ${Math.min(...ys)}) to (${Math.max(...xs)}, ${Math.max(...ys)})` : `with the corners ${e.p.map((q) => `(${q.join(", ")})`).join(" ")}`}${e.k ? ` [${e.k}]` : ""}`); }
      else if (e.g === "path") { out += `<polyline class="pl ${e.k}" points="${e.p.map((q) => `${r1(X(q[0]))},${r1(Y(q[1]))}`).join(" ")}"/>`; say.push(`line${e.t ? ` "${e.t}"` : ""} through ${e.p.map((q) => `(${q.join(", ")})`).join(" ")}`); }
      else if (e.g === "text") { lab += txt(X(e.n[0]), Y(e.n[1]), wrap(e.t, SF, 220), e.k ? "mt big" : "mt bg", { a: e.d === "l" ? "start" : e.d === "r" ? "end" : "middle", lh: 16 }); say.push(`text "${e.t}" at (${e.n.join(", ")})`); }
      else if (e.g === "dot") { const [x, y] = e.n, d = e.d || "r", ls = e.t ? wrap(e.t, SF, 150) : []; lab += `<circle class="md ${e.k}" cx="${r1(X(x))}" cy="${r1(Y(y))}" r="5.5"/>`; if (e.t) lab += txt(X(x) + (d === "r" ? 11 : d === "l" ? -11 : 0), Y(y) + (d === "a" ? -9 - ls.length * 8 : d === "b" ? 9 + ls.length * 8 : 0), ls, "mt bg", { a: d === "r" ? "start" : d === "l" ? "end" : "middle", lh: 16 }); say.push(`point${e.t ? ` "${e.t}"` : ""} at (${x}, ${y})${e.k ? ` [${e.k}]` : ""}`); }
    });
    if (bare.length > 3) say.push(`${bare.length} plain boxes without a name`); else bare.forEach(([x, y, w, h]) => say.push(`box from (${x}, ${y}) to (${r1(x + w)}, ${r1(y + h)})`));
    return { html: svg(W, H, back + out + lab, cap, id), words: `A map ${sx} wide and ${sy} high, (0, 0) is the top left corner: ${say.join("; ")}.` };
  }

  /* ---------- pictures made of ordinary page boxes ---------- */
  const inl0 = (s) => esc(s).replace(/\*\*((?:[^*]|\*(?!\*))+)\*\*/g, "<b>$1</b>").replace(/\*([^*\s][^*]*)\*/g, "<i>$1</i>").replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => `<a href="${u}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ""}>${t}</a>`).replace(/\^/g, "<br>");
  const inl = (s) => { const c = [], t = inl0(String(s).replace(/`([^`]+)`/g, (m, x) => `\u0001${c.push(`<code>${esc(x)}</code>`) - 1}\u0002`).replace(/\\\*/g, "\u0003")); return t.replace(/\u0003/g, "*").replace(/\u0001(\d+)\u0002/g, (m, i) => c[i]); };   // code is set aside first, so **bold with `code` inside** works too
  const plain = (s) => { const c = []; return String(s).replace(/`([^`]+)`/g, (m, x) => `\u0001${c.push(x) - 1}\u0002`).replace(/\\\*/g, "\u0003").replace(/\*\*/g, "").replace(/(^|[\s("'|;:])\*([A-Za-z0-9](?:[^*]*[^*\s])?)\*(?=$|[\s)"'.,;:!?|])/g, "$1$2").replace(/\^/g, " ").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\u0003/g, "*").replace(/\u0001(\d+)\u0002/g, (m, i) => c[i]); };
  function stack(src) {
    const L = src.map((l) => l.trim()).filter(Boolean), head = /^cols\s*:/.test(L[0]) ? L.shift().replace(/^cols\s*:/, "").split("|").map((s) => s.trim()) : null, rows = L.map((l) => { const m = l.match(/^(?:\{(\w+)\}\s*)?(.*)$/); return { k: m[1] || "", c: m[2].split("|").map((s) => s.trim()) }; });
    const n = rows[0].c.length;
    return { html: `<div class="stack n${n}" style="--n:${n}">${head ? `<div class="srow shead">${head.map((h) => `<div>${inl(h)}</div>`).join("")}</div>` : ""}${rows.map((r, i) => `<div class="srow ${r.k || "p" + (i % 6)}">${r.c.map((c, j) => `<div${head ? ` data-l="${esc(head[j] || "")}"` : ""}>${inl(c)}</div>`).join("")}</div>`).join("")}</div>`, words: `${head ? `Columns: ${head.join(", ")}. ` : ""}From top to bottom: ${rows.map((r) => r.c.map(plain).join(" | ")).join("; ")}.` };
  }
  function wrapFig(src) {
    const rows = src.map((l) => l.trim()).filter(Boolean).map((l) => { const [n, r] = l.split("|"); return { n: n.trim(), s: r.split(",").map((x) => { const m = x.trim().match(/^(.*?):(\w+)$/); if (!m) throw new Error("bad part " + x); return { t: m[1], k: m[2] }; }) }; });
    return { html: `<div class="wrapf">${rows.map((r) => `<div class="wrow"><div class="wn">${inl(r.n)}</div><div class="wseg">${r.s.map((s) => `<span class="w-${s.k}">${inl(s.t)}</span>`).join("")}</div></div>`).join("")}</div>`, words: rows.map((r) => `${plain(r.n)}: [ ${r.s.map((s) => plain(s.t)).join(" | ")} ]`).join("; ") + "." };
  }
  function bits(src) {
    const L = src.map((l) => l.trim()).filter(Boolean), W = /^width/.test(L[0]) ? +L.shift().split(":")[1] : 32, rows = L.map((l) => l.split("|").map((x) => { const m = x.trim().match(/^(!?)(.*?):(\d+)$/); if (!m) throw new Error("bad field " + x); return { hot: !!m[1], t: m[2], n: +m[3] }; }));
    rows.forEach((r) => { const s = r.reduce((a, c) => a + c.n, 0); if (s !== W) throw new Error(`row adds to ${s}, not ${W}: ${r.map((c) => c.t)}`); });
    return { html: `<div class="bits"><div class="bh"><span>bit 0</span><span>bit ${W / 2}</span><span>bit ${W - 1}</span></div>${rows.map((r) => `<div class="brow">${r.map((c) => `<div class="bf${c.hot ? " hot" : ""}" style="flex:${c.n} 1 0"><b>${inl(c.t)}</b><span>${c.n} ${c.n === 1 ? "bit" : "bits"}</span></div>`).join("")}</div>`).join("")}</div>`, words: `Rows of ${W} bits: ${rows.map((r) => r.map((c) => `${plain(c.t)} (${c.n} bits)`).join(", ")).join("; ")}.` };
  }
  function note(src) {
    const rows = src.filter((l) => l.trim()).map((l) => { const [a, b] = l.split("||"); return [a.replace(/\s+$/, "").replace(/^ {0,1}/, ""), (b || "").trim()]; });
    return { html: `<div class="notef">${rows.map(([a, b]) => `<div class="nrow"><code>${a.trim() === "(blank)" ? "&nbsp;" : esc(a)}</code><div>${inl(b)}</div></div>`).join("")}</div>`, words: rows.map(([a, b]) => `"${a.trim()}"${b ? ` means: ${plain(b)}` : ""}`).join("; ") + "." };
  }
  function tables(src) {
    const parts = []; let cur = null;
    src.map((l) => l.trim()).filter(Boolean).forEach((l) => {
      let m;
      if ((m = l.match(/^\[(.*?)\]\s*(.*)$/))) { cur = { n: m[1], h: m[2].split(",").map((s) => s.trim()), r: [] }; parts.push(cur); }
      else if ((m = l.match(/^op\s+(.*)$/))) { parts.push({ op: m[1] }); cur = null; }
      else { const q = l.match(/^(.*?)(?:\s*!(\w+))?$/); if (!cur) throw new Error("row without table " + l); cur.r.push({ c: q[1].split(/,\s+|,$/).map((s) => s.trim()), k: q[2] || "" }); }
    });
    return { html: `<div class="tabs">${parts.map((p) => p.op ? `<div class="op">${inl(p.op)}</div>` : `<div class="mini"><div class="mn">${inl(p.n)}</div><table><thead><tr>${p.h.map((h) => `<th>${inl(h)}</th>`).join("")}</tr></thead><tbody>${p.r.map((r) => `<tr class="${r.k}">${r.c.map((c) => `<td${/^null$/i.test(c) ? ' class="nul"' : ""}>${inl(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`).join("")}</div>`, words: parts.map((p) => p.op ? `(${plain(p.op)})` : `Table ${p.n} (${p.h.join(", ")}): ${p.r.map((r) => `${r.c.join(", ")}${r.k === "dim" ? " [left out]" : r.k ? " [highlighted]" : ""}`).join(" / ")}`).join(" ") + "." };
  }
  function bars(src) {
    let log = false; const rows = []; src.map((l) => l.trim()).filter(Boolean).forEach((l) => { if (/^scale\s*:\s*log/.test(l)) { log = true; return; } const [a, b, c, k] = l.split("|").map((s) => s.trim()); if (!(+c >= 0)) throw new Error("bar without a number: " + l); rows.push({ a, b, v: +c, k: k || "" }); });
    const mx = Math.max(...rows.map((r) => r.v)), mn = Math.min(...rows.map((r) => r.v)), pc = (v) => (log ? 4 + 96 * (Math.log10(v / mn) / Math.log10(mx / mn)) : Math.max(1.5, (100 * v) / mx));
    return { html: `<div class="barsf">${rows.map((r) => `<div class="b1"><div class="bn">${inl(r.a)}</div><div class="bt"><i class="${r.k}" style="width:${pc(r.v).toFixed(1)}%"></i></div><div class="bv">${inl(r.b)}</div></div>`).join("")}${log ? `<p class="bnote">Each step to the right means many times more, not a little more.</p>` : ""}</div>`, words: rows.map((r) => `${plain(r.a)}: ${plain(r.b)}`).join("; ") + "." };
  }
  function steps(src) {
    const rows = src.map((l) => l.trim()).filter(Boolean).map((l) => l.split("|").map((s) => s.trim()));
    return { html: `<ol class="stepsf">${rows.map((r) => `<li><div><b>${inl(r[0])}</b>${r[1] ? `<p>${inl(r[1])}</p>` : ""}</div>${r[2] ? `<span class="stag">${inl(r[2])}</span>` : ""}</li>`).join("")}</ol>`, words: rows.map((r, i) => `${i + 1}. ${plain(r[0])}${r[1] ? ": " + plain(r[1]) : ""}${r[2] ? ` (${plain(r[2])})` : ""}`).join(" ") };
  }
  const KINDS = { flow, seq, ring, tree, cells, lanes, plot, map, stack, wrap: wrapFig, bits, note, tables, bars, steps };

  /* ---------- code: quiet colours, and Java next to Python as a switch ---------- */
  const WORDS = {
    java: "abstract assert boolean break byte case catch char class continue default do double else enum extends final finally float for if implements import instanceof int interface long new null package permits private protected public record return sealed short static super switch synchronized this throw throws true false try var void volatile while yield",
    python: "and as assert async await break case class continue def del elif else except False finally for from global if import in is lambda match None nonlocal not or pass raise return self True try while with yield",
  };
  const LANG = { java: "Java", python: "Python" };
  function paintCode(t, lang) {
    if (!WORDS[lang]) return esc(t);
    const kw = new Set(WORDS[lang].split(" ")), re = lang === "python" ? /("""[\s\S]*?"""|'''[\s\S]*?'''|[rfbu]{0,2}"(?:\\.|[^"\\\n])*"|[rfbu]{0,2}'(?:\\.|[^'\\\n])*')|(#[^\n]*)|(@?[A-Za-z_]\w*)|([\s\S])/g : /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(@?[A-Za-z_]\w*)|([\s\S])/g;
    return t.replace(re, (m, str, com, word, ch) => (str !== undefined ? `<i class="cs">${esc(str)}</i>` : com !== undefined ? `<i class="cc">${esc(com)}</i>` : word !== undefined ? (kw.has(word) ? `<i class="ck">${word}</i>` : word[0] === "@" ? `<i class="cs">${esc(word)}</i>` : esc(word)) : esc(ch)));
  }

  /* ---------- the lesson markup ---------- */
  const idOf = (t) => plain(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  function parse(text) {
    const L = text.replace(/\r/g, "").split("\n"), meta = { video: [] }; let i = 0;
    for (; i < L.length && L[i].trim() !== "---"; i++) { const m = L[i].match(/^(\w+):\s*(.*)$/); if (!m) continue; if (m[1] === "video") meta.video.push(m[2].split("|").map((s) => s.trim())); else meta[m[1]] = m[2].trim(); }
    i++; let html = "", figs = 0; const heads = [], errors = [], quiz = [], say = [], figW = [], caps = [], parts = [];
    const flushList = (items, tag) => `<${tag}>${items.map((x) => `<li>${inl(x)}</li>`).join("")}</${tag}>`;
    const step = () => {
      const l = L[i]; let m;
      if ((m = l.match(/^::(\w+)\s+(.*)$/))) {
        const body = []; i++; while (i < L.length && L[i].trim() !== "::") body.push(L[i++]); i++;
        let r; try { if (!KINDS[m[1]]) throw new Error("no such picture " + m[1]); r = KINDS[m[1]](body, plain(m[2])); } catch (e) { errors.push(`${m[1]} "${m[2]}": ${e.message}`); return; }
        figs++; caps.push(plain(m[2])); const isSvg = /^<svg/.test(r.html); if (isSvg) figW.push([+r.html.match(/data-w="(\d+)"/)[1], m[2]]);
        html += `<figure class="dia k-${m[1]}" id="picture-${figs}">${isSvg ? `<div class="scroll" tabindex="0">${r.html}</div>` : r.html}<figcaption>${inl(m[2])}</figcaption><p class="vh">Picture in words: ${esc(plain(r.words))}</p></figure>`; return;
      }
      if ((m = l.match(/^!\[(.*?)\]\((img\/[\w.-]+)\)\s*$/))) { i++; figs++; caps.push(plain(m[1])); html += `<figure class="dia photo" id="picture-${figs}"><img src="${esc(m[2])}" alt="${esc(plain(m[1]))}" loading="lazy"><figcaption>${inl(m[1])}</figcaption><p class="vh">Picture in words: a photo or screenshot, ${esc(plain(m[1]))}</p></figure>`; return; }
      if ((m = l.match(/^##\s+(.*)$/))) { const id = idOf(m[1]); heads.push([id, plain(m[1])]); html += `<h2 id="${id}">${inl(m[1])}</h2>`; i++; return; }
      if ((m = l.match(/^###\s+(.*)$/))) { html += `<h3>${inl(m[1])}</h3>`; i++; return; }
      if (/^```/.test(l)) {
        const take = () => { const lang = L[i].slice(3).trim(), b = []; i++; while (i < L.length && !/^```/.test(L[i])) b.push(L[i++]); i++; return [lang, b.join("\n")]; }, set = [take()];
        while (LANG[set[0][0]]) { let j = i; while (j < L.length && !L[j].trim()) j++; const nx = j < L.length && /^```/.test(L[j]) ? L[j].slice(3).trim() : ""; if (!LANG[nx] || set.some((x) => x[0] === nx)) break; i = j; set.push(take()); }
        const one = ([g, t], h) => `<pre class="code" data-lang="${esc(g)}"${h ? " hidden" : ""}><code>${paintCode(t, g)}</code></pre>`;
        html += set.length < 2 ? one(set[0]) : `<div class="code2"><div class="ctabs" role="group" aria-label="Language of the code">${set.map((x, n) => `<button type="button" data-lang="${x[0]}" aria-pressed="${!n}">${LANG[x[0]]}</button>`).join("")}</div>${set.map(one).join("")}</div>`; return;
      }
      if ((m = l.match(/^>\s*(tip|warn|note|ex)\s*:\s*(.*)$/))) { const b = [m[2]]; i++; while (i < L.length && /^>\s?/.test(L[i])) b.push(L[i++].replace(/^>\s?/, "")); const NAMES = { tip: "Remember", warn: "Watch out", note: "Good to know", ex: "Everyday example" }; const [t, ...rest] = b[0].includes("|") ? b[0].split("|") : [NAMES[m[1]], b[0]]; html += `<div class="box ${m[1]}"><h4>${inl(t.trim())}</h4>${[rest.join("|"), ...b.slice(1)].filter((x) => x.trim()).map((x) => `<p>${inl(x.trim())}</p>`).join("")}</div>`; return; }
      if ((m = l.match(/^\?\?\s*(.*)$/))) { const a = []; i++; while (i < L.length && L[i].trim() && !/^\?\?/.test(L[i])) a.push(L[i++]); quiz.push([m[1], a.join(" ")]); return; }
      if ((m = l.match(/^!!\s*(.*)$/))) { say.push(m[1]); i++; return; }
      if (/^\|/.test(l)) { const rows = []; while (i < L.length && /^\|/.test(L[i])) rows.push(L[i++].replace(/^\||\|\s*$/g, "").split("|").map((s) => s.trim())); const h = rows.shift(); html += `<div class="tbl"><table class="t${h.length}"><thead><tr>${h.map((c) => `<th>${inl(c)}</th>`).join("")}</tr></thead><tbody>${rows.filter((r) => !r.every((c) => /^:?-+:?$/.test(c))).map((r) => `<tr>${r.map((c, j) => `<td data-l="${esc(plain(h[j] || ""))}">${inl(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`; return; }
      if (/^-\s/.test(l)) { const it = []; while (i < L.length && /^(-\s|\s{2,}\S)/.test(L[i])) { if (/^-\s/.test(L[i])) it.push(L[i].slice(2)); else it[it.length - 1] += " " + L[i].trim(); i++; } html += flushList(it, "ul"); return; }
      if (/^\d+\.\s/.test(l)) { const it = []; while (i < L.length && /^(\d+\.\s|\s{2,}\S)/.test(L[i])) { if (/^\d+\.\s/.test(L[i])) it.push(L[i].replace(/^\d+\.\s/, "")); else it[it.length - 1] += " " + L[i].trim(); i++; } html += flushList(it, "ol"); return; }
      const p = []; while (i < L.length && L[i].trim() && !/^(::|##|```|>\s*(tip|warn|note|ex)\s*:|\?\?|!!|!\[|\||-\s|\d+\.\s)/.test(L[i])) p.push(L[i++].trim()); if (!p.length) { errors.push("stuck at: " + l); i++; return; } html += `<p>${inl(p.join(" "))}</p>`;
    };
    while (i < L.length) {   // every block remembers its lines, so that the edit page can change one block alone
      if (!L[i].trim()) { i++; continue; }
      const a = i, h0 = html.length, q0 = quiz.length, s0 = say.length, e0 = errors.length; step();
      let b = i; while (b > a + 1 && !L[b - 1].trim()) b--;
      parts.push({ a, b, html: html.slice(h0), quiz: quiz.length > q0 ? quiz[q0] : null, say: say.length > s0 ? say[s0] : null, errors: errors.slice(e0) });
    }
    const wc = html.replace(/<svg[\s\S]*?<\/svg>/g, " ").replace(/<p class="vh">[\s\S]*?<\/p>/g, " ").replace(/<pre[\s\S]*?<\/pre>/g, " ").replace(/<[^>]+>/g, " ").trim().split(/\s+/).length;
    const toc = heads.concat(say.length ? [["say-it", "Say it in an interview"]] : [], quiz.length ? [["check-yourself", "Check yourself"]] : []);
    return { meta, html, heads, figs, quiz, say, errors, wc, figW, caps, parts, toc, article: article(html, say, quiz) };
  }
  /* The finished article: an "Ask ChatGPT" link at every part and picture, the interview sentences and the questions at the end. Used by the build and by the edit page. */
  function article(html, say, quiz) {
    const bare = (t) => esc(t.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")), to = 'href="https://chatgpt.com/" target="_blank" rel="noopener"';
    const small = (t) => { const c = [], u = esc(t.replace(/`([^`]+)`/g, (m, x) => `\u0001${c.push(`<code>${esc(x)}</code>`) - 1}\u0002`).replace(/\\\*/g, "\u0003")).replace(/\*\*((?:[^*]|\*(?!\*))+)\*\*/g, "<b>$1</b>").replace(/(^|[\s("'|;:])\*([A-Za-z0-9](?:[^*]*[^*\s])?)\*(?=$|[\s)"'.,;:!?|])/g, "$1<i>$2</i>"); return u.replace(/\u0003/g, "*").replace(/\u0001(\d+)\u0002/g, (m, i) => c[i]); };
    let b = html.replace(/<h2 id="([^"]*)">([\s\S]*?)<\/h2>/g, (x, id, t) => `<div class="sech"><h2 id="${id}">${t}</h2><a class="asklink togpt" data-part="${bare(t)}" ${to}>Ask ChatGPT about this part</a></div>`)
      .replace(/<figcaption>([\s\S]*?)<\/figcaption>/g, (x, t) => `<figcaption>${t}</figcaption><a class="picask asklink togpt" data-pic="${bare(t)}" ${to}>Explain this picture</a>`);
    if (say.length) b += `<div class="sech"><h2 id="say-it">Say it in an interview</h2></div><div class="say"><ul>${say.map((t) => `<li>${small(t)}</li>`).join("")}</ul></div>`;
    if (quiz.length) b += `<div class="sech"><h2 id="check-yourself">Check yourself</h2></div><p>Answer out loud first, then open it.</p><div class="quiz">${quiz.map(([q, a]) => `<details><summary>${small(q)}</summary><p>${small(a)}</p></details>`).join("")}</div>`;
    return b;
  }
  root.SDE = { parse, KINDS, inl, esc, tw, plain, wrap, wide, txt, box, svg, r1, NF, EF, SF, BF, id: (c) => c + ++uid };   // the helpers are for kinds.js, a site's own picture kinds
})(window);
