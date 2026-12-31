// 이슈 추적(사용자 12/28 "여러 기사 내용과 주가의 움직임, 외국인·기관 수급을 여러 날 추적 … 기사가 주는 파급력을 추정")
//  node issues.mjs news  → issue-news.json : 다음(오늘) 거래일 몫 기사만 빠르게(뉴스 수집 때마다)
//  node issues.mjs full  → issue-px.json · issue-log.json : 장 마감 뒤 주가·외국인·기관까지(네이버 공개 시세, 계좌·키 없음)
// 매매에는 쓰지 않음(기록·보기). 근거 식: notes/issue_state.py·issue_state2.py
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { daySummary, dayOf, ymd, kst } from "./issue-core.mjs";
const here = path.dirname(fileURLToPath(import.meta.url)), J = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
export const MAP = J(path.join(here, "issue-map.json")), MODEL = J(path.join(here, "issue-model.json")), STORY = J(path.join(here, "issue-story.json"), { s: {} });
export const HOL = new Set("20261225 20261231 20270101 20270208 20270209 20270301 20270503 20270505 20270513 20270719 20270816 20270914 20270915 20270916 20271004 20271011 20271227 20271231".split(" "));
const num = (v) => { if (v == null) return null; const n = Number(String(v).replace(/[,+\s]/g, "")); return Number.isFinite(n) ? n : null; }, r2 = (x, k = 100) => x == null || !Number.isFinite(x) ? null : Math.round(x * k) / k;
const mean = (a) => { a = a.filter(Number.isFinite); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }, med = (a) => { a = a.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null; };
/** 거래일: 받은 일봉의 날짜 + 그 뒤 평일 */
export function tradeDays(known, until) { const s = new Set(known); let t = Date.parse((known.at(-1) || until).replace(/(....)(..)(..)/, "$1-$2-$3") + "T00:00:00Z"); for (let i = 0; i < 12; i++) { t += 864e5; const d = new Date(t).toISOString().slice(0, 10).replace(/-/g, ""), w = new Date(t).getUTCDay(); w && w < 6 && !HOL.has(d) && s.add(d); } return [...s].sort(); }
export function weekdaysBack(from, n) { const out = []; let t = Date.parse(from.replace(/(....)(..)(..)/, "$1-$2-$3") + "T00:00:00Z"); while (out.length < n) { const d = new Date(t).toISOString().slice(0, 10).replace(/-/g, ""), w = new Date(t).getUTCDay(); w && w < 6 && !HOL.has(d) && out.push(d); t -= 864e5; } return out.reverse(); }
export function newsByDay(dir, days, from) {
  const by = {}, seen = new Set();
  for (const f of fs.readdirSync(dir).filter((x) => /^\d{8}\.json$/.test(x)).sort()) { if (f.slice(0, 8) < from) continue; for (const p of J(path.join(dir, f))?.items || []) { if (p.kind !== "news" || seen.has(p.id)) continue; seen.add(p.id); const d = dayOf(p.ts || p.seenAt, days); d && (by[d] || (by[d] = [])).push(p); } }
  const out = {}; for (const d of Object.keys(by)) out[d] = { all: by[d].filter((p) => p.lang !== "en").length, s: daySummary(by[d]) }; return out;
}
/** 평소(앞 10거래일)보다 얼마나 늘었나. 1.0 = 약 2.7배 */
export function newsLift(N, days, i, id) { // 수집처가 늘면 모든 묶음이 '늘어난' 것처럼 보임(하루 220건→1,500건) → 그날 전체 기사 중 몫으로 견줌
  const h = days.slice(Math.max(0, i - 10), i).filter((d) => N[d]?.all > 30).map((d) => (N[d].s[id]?.n || 0) / N[d].all), all = N[days[i]]?.all || 0; if (h.length < 5 || all < 30) return null; const b = h.reduce((x, y) => x + y, 0) / h.length * all, n = N[days[i]]?.s[id]?.n || 0; return { n, base: r2(b, 10), lift: r2(Math.log((n + 1) / (b + 1))) }; }
const slim = (g, k = 4) => [...g].sort((a, b) => (a.kind === "재탕") - (b.kind === "재탕") || b.o - a.o || b.ts - a.ts).slice(0, k).map((x) => ({ t: x.t.slice(0, 90), ts: x.ts, o: x.o, k: x.kind, e: x.tone, l: x.link || undefined }));

/** 묶음 하나의 날마다 숫자. S: code→{r,tx,o,h,l,c,tv,f,i} 배열(days와 같은 길이), mk: 시장 평균 등락 */
export function issueSeries(codes, S, mk, n) {
  const cs = codes.filter((c) => S[c]), g = [], br = [], tx = [], top = [], fi = [], oi = [], tvs = [];
  for (let i = 0; i < n; i++) {
    const r = cs.map((c) => S[c].r[i]).filter(Number.isFinite), m = mean(r);
    g.push(m == null ? 0 : m - (mk[i] ?? 0)); br.push(r.length ? r.filter((x) => x >= 5).length / r.length * 100 : 0); tx.push(med(cs.map((c) => S[c].tx[i])) ?? 1); top.push(r.length ? Math.max(...r) : 0);
    const sum = (k) => { const a = cs.map((c) => S[c][k][i]).filter(Number.isFinite); return a.length ? a.reduce((x, y) => x + y, 0) : null; }; fi.push(sum("f")), oi.push(sum("i")), tvs.push(sum("tv"));
  }
  const cum = []; g.reduce((a, x, i) => cum[i] = a + x, 0);
  return { cs, g, br, tx, top, fi, oi, tv: tvs, cum, burst: g.map((x, i) => x >= 3 && br[i] >= 25) };
}
export function stateAt(q, i) {
  let lb = -99; for (let k = i; k >= Math.max(0, i - 8); k--) if (q.burst[k]) { lb = k; break; }
  const ds = lb < 0 ? 99 : i - lb, ok = ds <= 8, pre = ok ? q.cum[lb - 1] ?? 0 : 0, pk = ok ? Math.max(...q.cum.slice(lb, i + 1)) : 0, keep = ok ? (q.cum[i] - pre) / Math.max(.5, pk - pre) : null;
  return { ds, lb: ok ? lb : null, keep, gb: ok ? q.g[lb] : null, txb: ok ? q.tx[lb] : null, nb: q.burst.slice(Math.max(0, i - 20), i + 1).filter(Boolean).length, m5: q.cum[i] - (q.cum[i - 5] ?? 0), m20: q.cum[i] - (q.cum[i - 20] ?? 0) };
}
/** 앞으로 5거래일 안에 또 터질 확률(가격·거래만으로 배운 식) */
export function reProb(q, i, st = stateAt(q, i), M = MODEL) {
  const v = { g: q.g[i], br: q.br[i], tx: q.tx[i], top: q.top[i], ds2: st.ds > 8 ? 9 : st.ds, keep: st.keep ?? 0, gb: st.gb ?? 0, txb: st.txb ?? 1, nb: st.nb, m5: st.m5, m20: st.m20 };
  let s = M.w[M.F.length]; M.F.forEach((f, k) => s += M.w[k] * Math.max(-3, Math.min(3, (v[f] - M.mu[k]) / M.sd[k])));
  const c = M.cal; if (s <= c[0][0]) return c[0][1]; if (s >= c.at(-1)[0]) return c.at(-1)[1];
  for (let k = 1; k < c.length; k++) if (s <= c[k][0]) return c[k - 1][1] + (c[k][1] - c[k - 1][1]) * (s - c[k - 1][0]) / (c[k][0] - c[k - 1][0]);
}
export function phase(st, q, i, lift) { if (st.ds === 0) return "터짐"; if (st.ds <= 5) return q.g[i] >= 2 ? "다시 꿈틀" : st.keep < 0 ? "식음" : "쉬는 중"; if (st.ds <= 8 && st.keep >= .5) return "쉬는 중"; return lift && lift.lift >= .7 && lift.n >= 5 && q.g[i] < 1.5 ? "기사 늘어남" : "잠잠"; }
/** 이 묶음이 평소 '5일 안 또 터짐'이던 비율(최근 자료 + 1년 9개월 평균). 식의 숫자는 이것과 견줘 봐야 때를 알 수 있음 */
export function usual(id, q, i, M = MODEL) { let s = 0, n = 0; for (let k = 21; k <= i - 5; k++) n++, s += q.burst.slice(k + 1, k + 6).some(Boolean) ? 1 : 0; return (s + 15 * (M.own?.[id] ?? M.base)) / (n + 15); }
const pickBurst = (q, S, i) => q.cs.map((c) => [S[c].r[i], c]).filter(([r, c]) => r >= 5 && r < 27 && S[c].tv[i] >= 50 && (S[c].c[i] - S[c].l[i]) / Math.max(1, S[c].h[i] - S[c].l[i]) >= .7).sort((a, b) => b[0] - a[0])[0]?.[1];
const pickRest = (q, S, i, lb) => q.cs.map((c) => [S[c].r[lb], c]).filter(([r, c]) => Number.isFinite(r) && S[c].tv[i] >= 30 && S[c].r[i] < 27).sort((a, b) => b[0] - a[0])[0]?.[1];
/** 가상 기록: 그날 종가에 샀다면. 규칙 A 터짐+거래 2배, A0 터짐+거래 2배 미만, B 쉬는 중+기사 이어짐, B0 쉬는 중+기사 끊김 */
export function ledger(id, q, S, N, days, from = 21) {
  const out = [];
  for (let i = from; i < days.length; i++) {
    const st = stateAt(q, i), lf = newsLift(N, days, i, id); let rule = "", c = null;
    if (st.ds === 0) rule = q.tx[i] >= 2 ? "A" : "A0", c = pickBurst(q, S, i);
    else if (st.ds <= 5 && lf && lf.lift != null && (lf.lift > .3 && lf.n >= 3 || lf.lift <= 0)) rule = lf.lift > .3 ? "B" : "B0", c = pickRest(q, S, i, st.lb);
    if (!c) continue;
    const x = S[c], e = x.c[i], pc = (v, m = 31) => v > 0 && Math.abs(v / e - 1) * 100 <= m ? r2((v / e - 1) * 100) : null, w = [i - 2, i - 1, i].filter((k) => k >= 0), sm = (k) => { const a = w.map((z) => x[k][z]); return a.some(Number.isFinite) ? a.reduce((p, z) => p + (z || 0), 0) : null; }, t3 = w.reduce((p, z) => p + (x.tv[z] || 0), 0), hi = x.h.slice(i + 1, i + 6).filter(Number.isFinite);
    out.push({ d: days[i], k: id, rule, c, n: x.n, e, r: r2(x.r[i]), ds: st.ds, keep: r2(st.keep), tx: r2(q.tx[i]), p: r2(reProb(q, i, st)), lift: lf?.lift ?? null, nn: lf?.n ?? null, f3: r2(sm("f"), 10), i3: r2(sm("i"), 10), t3: r2(t3, 1), o1: pc(x.o[i + 1]), c1: pc(x.c[i + 1]), c5: pc(x.c[i + 5], 280), h5: hi.length ? pc(Math.max(...hi), 280) : null, re: i + 5 < days.length ? +q.burst.slice(i + 1, i + 6).some(Boolean) : null });
  }
  return out;
}
/** 스윙 자리(notes/swing_audit.py·2): C = 20거래일 만에 처음 크게 오른 날 · D = 크게 오른 뒤 6~15일째 쉬며 10일선 ±3%·20일선 위.
 *  종목은 터진 날 자기도 +5% 넘게 오른 것 중 거래대금 1위(안 그러면 테마와 상관없는 큰 회사가 뽑힘). C는 무작위 날과 차이가 없어 견줌용, 화면의 스윙 자리는 D만(swing_audit3.py). 신호는 마감 뒤에 나오므로 사는 값은 다음 거래일 시가. 확정 아님 → 가상 기록만 */
const maAt = (a, i, n) => { const v = a.slice(Math.max(0, i - n + 1), i + 1).filter(Number.isFinite); return i >= n - 1 && v.length >= n * .9 ? mean(v) : null; };
export const TESTED = ["drug", "quantum", "security", "software", "robot", "defense", "space", "nuke", "grid", "optical", "memory", "chipeq", "aichip", "battery", "autodrive", "auto", "crypto", "payment", "oil", "ship", "content"];
export function swingAt(q, S, i) {
  let lb = -1; for (let k = i; k >= Math.max(0, i - 15); k--) if (q.burst[k]) { lb = k; break; } if (lb < 0) return null;
  const ds = i - lb, nb = q.burst.slice(Math.max(0, i - 19), i + 1).filter(Boolean).length, rule = ds === 0 && nb === 1 ? "C" : ds >= 6 && q.g[i] < 0 ? "D" : ""; if (!rule) return null;
  const c = q.cs.filter((x) => { const s = S[x], m20 = maAt(s.c, i, 20), m10 = maAt(s.c, i, 10); return s.r[lb] >= 5 && Number.isFinite(s.r[i]) && s.r[i] < 27 && s.tv[i] >= 30 && m20 && s.c[i] > m20 && (rule === "C" || Math.abs(s.c[i] / m10 - 1) <= .03); }).sort((a, b) => S[b].tv[i] - S[a].tv[i])[0];
  return c ? { rule, c, ds } : null;
}
/** 신호 때의 형편: st 까닭을 정리해 둔 테마 · lift/nn 기사 · dd 5일 안 일정까지 남은 날 · nt 과거 시험에 없던 테마. 걸러 내지 않고 적기만(나중에 견줌) */
export function swingCtx(id, N, days, i, story = STORY) {
  const lf = newsLift(N, days, i, id), t = (d) => Date.parse(d.replace(/(....)(..)(..)/, "$1-$2-$3") + "T00:00:00Z"), dd = (story.s?.[id]?.dates || []).map(([d]) => Math.round((t(d) - t(days[i])) / 864e5)).filter((n) => n >= 0 && n <= 5).sort((a, b) => a - b)[0];
  return { st: story.s?.[id] ? 1 : 0, lift: lf?.lift ?? null, nn: lf?.n ?? null, dd: dd ?? null, nt: TESTED.includes(id) ? 0 : 1 };
}
/** 신호 다음 거래일 시가에 사서: 장중 −8% 손절, 고점에서 −10% 밀려 마감하면 다음 날 시가, 길어야 20거래일. done 0 들고 있음 · 1 끝 · 2 못 삼(거래정지) */
export function swingRun(s, i, sl = 8, tr = 10, mx = 20) {
  const n = s.c.length; if (i + 1 >= n) return { e: null, x: null, xd: 0, done: 0 }; const e = s.o[i + 1]; if (!(e > 0) || !Number.isFinite(s.c[i + 1])) return { e: null, x: null, xd: 1, done: 2 };
  let pk = e, last = i; const pc = (v) => r2((v / e - 1) * 100), st = e * (1 - sl / 100);
  for (let k = i + 1; k < Math.min(n, i + 1 + mx); k++) { if (!Number.isFinite(s.c[k])) continue; last = k; if (s.l[k] <= st) return { e, x: pc(Math.min(s.o[k] ?? st, st)), xd: k - i, done: 1 }; pk = Math.max(pk, s.h[k]); if (s.c[k] <= pk * (1 - tr / 100)) return k + 1 < n && s.o[k + 1] ? { e, x: pc(s.o[k + 1]), xd: k + 1 - i, done: 1 } : { e, x: pc(s.c[k]), xd: k - i, done: 0 }; }
  return { e, x: pc(s.c[last]), xd: last - i, done: n - 1 - i >= mx ? 1 : 0 };
}
/** 신호를 모두 냄. 겹치는 것(이미 들고 있는 묶음)은 mergeLog가 장부를 보고 뺌 — 자료 창이 날마다 밀려도 장부가 바뀌지 않게 */
export function swingLedger(id, q, S, N, days, from = 25) { const out = []; for (let i = from; i < days.length; i++) { const w = swingAt(q, S, i); if (!w) continue; const s = S[w.c], z = swingRun(s, i); out.push({ d: days[i], k: id, sw: 1, rule: w.rule, c: w.c, n: s.n, ds: w.ds, ...swingCtx(id, N, days, i), ...z, xe: days[Math.min(days.length - 1, i + z.xd)] }); } return out; }
export function buildSeries(px, fl, names) {
  const days = [...new Set(Object.values(px).flatMap((a) => a.map((x) => x.dt)))].sort().filter((d, _, a) => Object.values(px).filter((z) => z.some((x) => x.dt === d)).length > Object.keys(px).length * .4).slice(-70), S = {};
  for (const [c, a] of Object.entries(px)) {
    const m = new Map(a.map((x) => [x.dt, x])), f = new Map((fl[c] || []).map((x) => [x.dt, x])), s = { n: names[c] || c, r: [], tx: [], o: [], h: [], l: [], c: [], tv: [], f: [], i: [] }; let p = null; const T = [];
    for (const d of days) { const x = m.get(d); if (!x) { for (const k of ["r", "tx", "o", "h", "l", "c", "tv", "f", "i"]) s[k].push(null); continue; } const tv = x.c * x.v / 1e8, b = T.slice(-20), r = p > 0 ? (x.c / p - 1) * 100 : null, y = f.get(d); s.r.push(r != null && Math.abs(r) <= 31 ? r : null), s.tx.push(b.length >= 10 ? tv / Math.max(1e-6, mean(b)) : null), s.o.push(x.o > 0 ? x.o : null), s.h.push(x.h), s.l.push(x.l), s.c.push(x.c), s.tv.push(tv), s.f.push(y?.f != null ? y.f * x.c / 1e8 : null), s.i.push(y?.i != null ? y.i * x.c / 1e8 : null), T.push(tv), p = x.c; }
    S[c] = s;
  }
  return { days, S, mk: days.map((_, i) => mean(Object.values(S).map((s) => s.r[i]))) };
}
/** 외국인 보유 비중: [마지막 날, 최근 5일 평균, 석 달(60일) 평균, 날 수] */
export function holdOf(L) { const r = (L || []).filter((x) => Number.isFinite(x.h)).sort((a, b) => a.dt < b.dt ? 1 : -1).slice(0, 60), av = (k) => r2(mean(r.slice(0, k).map((x) => x.h))); return r.length >= 20 ? [r[0].h, av(5), av(60), r.length] : undefined; }
export function build({ px, fl, names, N, keepDays = 15 }) {
  const { days, S, mk } = buildSeries(px, fl, names), n = days.length, i = n - 1, issues = {}, led = [];
  for (const [id, m] of Object.entries(MAP)) {
    const q = issueSeries(m.codes.map((x) => x[0]), S, mk, n); if (q.cs.length < 3) continue;
    const st = stateAt(q, i), lf = newsLift(N, days, i, id), p0 = reProb(q, i, st), a = Math.max(0, n - keepDays), cut = (v, k = 100) => v.slice(a).map((x) => r2(x, k));
    led.push(...ledger(id, q, S, N, days), ...swingLedger(id, q, S, N, days)); const sw = swingAt(q, S, i);
    const from = st.lb != null ? st.lb : i - 4, lead = q.cs.map((c) => ({ c, up: Math.max(...S[c].r.slice(from, i + 1).map((x) => x ?? -99)) })).sort((x, y) => y.up - x.up).slice(0, 5).map(({ c, up }) => { const s = S[c], w = s.tv.slice(from, i + 1), sm = (k) => { const v = s[k].slice(from, i + 1); return v.some(Number.isFinite) ? r2(v.reduce((x, y) => x + (y || 0), 0), 10) : null; }; return { c, n: s.n, fh: holdOf(fl[c]), px: s.c[i], r: r2(s.r[i]), up: r2(up), tv: r2(s.tv[i], 1), fs: sm("f"), is: sm("i"), ts: r2(w.reduce((x, y) => x + (y || 0), 0), 1), R: cut(s.r, 10) }; });
    issues[id] = { name: m.name, ph: phase(st, q, i, lf), ds: st.ds, bd: st.lb != null ? days[st.lb] : null, keep: r2(st.keep), p: r2(p0), u: r2(usual(id, q, i)), sw: sw ? { ...sw, n: S[sw.c].n, px: S[sw.c].c[i], ...swingCtx(id, N, days, i) } : undefined, m20: r2(st.m20, 10), g: cut(q.g), br: cut(q.br, 1), tx: cut(q.tx), f: cut(q.fi, 1), i: cut(q.oi, 1), nn: days.slice(a).map((d) => N[d]?.s[id]?.n ?? 0), ca: days.slice(a).map((d) => N[d]?.s[id]?.cause ?? 0), lf, art: days.slice(a).map((d) => N[d]?.s[id] ? slim(N[d].s[id].g, 3) : []), lead };
  }
  return { out: { at: Date.now(), session: days[i], days: days.slice(Math.max(0, n - keepDays)), base: MODEL.base, issues }, led, allDays: days };
}
/** 앞서 쌓은 가상 기록에 새 값을 덧씀(뒤늦게 채워지는 다음 날·5일 뒤 결과 포함) */
export function mergeLog(old, add, session = "") {
  // 처음 돌린 날 앞의 것은 지난 자료로 되돌려 채운 것(bf) — 식을 정할 때 본 기간이라 증거로 세지 않음
  const start = old?.start || session, isS = (x) => !!x.sw, key = (x) => x.d + x.k + (x.sw ? "s" : ""); add = add.map((x) => start && x.d < start ? { ...x, bf: 1 } : x); const m = new Map((old?.rows || []).map((x) => [key(x), x]));
  for (const x of add.filter((x) => !isS(x))) { const k = key(x), o = m.get(k); m.set(k, o ? { ...o, ...Object.fromEntries(Object.entries(x).filter(([a, v]) => v != null && (o[a] == null || !["rule", "c", "n", "e", "p", "lift", "nn"].includes(a)))) } : x); }
  // 스윙: 적힌 것은 결과만 잇고(종목이 그대로일 때), 새 신호는 지난번 마감 뒤의 것이며 같은 묶음을 들고 있지 않을 때만
  const S = add.filter(isS).sort((a, b) => a.d < b.d ? -1 : 1), hold = {}, up = (x) => { (hold[x.k] ||= []).push([x.d, x.xe]); };
  for (const x of S) { const k = key(x), o = m.get(k); if (o && !o.done && o.c === x.c) m.set(k, { ...o, e: x.e, x: x.x, xd: x.xd, xe: x.xe, done: x.done }); }
  for (const x of m.values()) if (isS(x)) up(x);
  for (const x of S) { const k = key(x); if (m.has(k) || old?.sess && x.d <= old.sess || (hold[x.k] || []).some(([a, b]) => a <= x.d && x.d <= b)) continue; m.set(k, x), up(x); }
  return { v: 1, start, sess: session || old?.sess, rows: [...m.values()].sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0).slice(-3000) }; }

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36", sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function jx(url, tries = 2) { for (let i = 0; ; i++) try { const r = await fetch(url, { headers: { "user-agent": UA, referer: "https://m.stock.naver.com/" }, signal: AbortSignal.timeout(2e4) }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); } catch (e) { if (i >= tries) throw e; await sleep(800 * (i + 1)); } }
const arr = (x) => Array.isArray(x) ? x : Object.values(x || {}).find(Array.isArray) || [], key = (o, re) => { const k = Object.keys(o || {}).find((k) => re.test(k)); return k ? o[k] : null; }, dt8 = (v) => String(v || "").replace(/\D/g, "").slice(0, 8);
export const parsePx = (x) => arr(x).map((r) => ({ dt: dt8(r.localTradedAt || r.localDate || r.bizdate), o: num(r.openPrice), h: num(r.highPrice), l: num(r.lowPrice), c: num(r.closePrice), v: num(r.accumulatedTradingVolume) || 0 })).filter((r) => /^\d{8}$/.test(r.dt) && r.c > 0);
export const parseFlow = (x) => arr(x).map((r) => ({ dt: dt8(r.bizdate || r.localTradedAt || r.localDate), f: num(key(r, /^foreigner.*(?:Buy|Quant)/i)), i: num(key(r, /^(?:organ|institution).*(?:Buy|Quant)/i)), h: num(String(key(r, /^foreigner.*Ratio/i) ?? "").replace("%", "") || null) })).filter((r) => /^\d{8}$/.test(r.dt));
async function fetchAll(codes) {
  const px = {}, fl = {}, err = []; let raw = null, k = 0;
  const work = async () => { while (k < codes.length) { const c = codes[k++]; try { let a = []; for (let p = 1; p <= 2 && a.length < 60; p++) { const b = parsePx(await jx(`https://m.stock.naver.com/api/stock/${c}/price?pageSize=60&page=${p}`)); if (!b.length) break; const h = new Set(a.map((x) => x.dt)); a.push(...b.filter((x) => !h.has(x.dt))); } a.length && (px[c] = a.sort((x, y) => x.dt < y.dt ? -1 : 1)); } catch (e) { err.push(c + " 시세 " + String(e.message).slice(0, 40)); }
    try { const x = await jx(`https://m.stock.naver.com/api/stock/${c}/trend?pageSize=60`); raw || (raw = JSON.stringify(arr(x)[0] || x).slice(0, 400)); let f = parseFlow(x); f.length && (fl[c] = f); } catch (e) { err.push(c + " 수급 " + String(e.message).slice(0, 40)); } await sleep(60); } };
  await Promise.all(Array.from({ length: 8 }, work)); return { px, fl, err, raw };
}
async function main(mode, dir = ".") {
  const now = Date.now(), today = ymd(now), ar = path.join(dir, "archive");
  if (mode === "news") {
    const px = J(path.join(dir, "issue-px.json")), known = px?.days?.length ? [...new Set([...weekdaysBack(px.session, 24), ...px.days])].sort() : weekdaysBack(today, 24), days = tradeDays(known.filter((d) => d <= (px?.session || today)), today);
    const cur = dayOf(now, days), i = days.indexOf(cur), N = newsByDay(ar, days, weekdaysBack(days[Math.max(0, i - 11)], 1)[0]), out = { at: now, day: cur, issues: {} };
    for (const id of Object.keys(MAP)) { const lf = newsLift(N, days, i, id), s = N[cur]?.s[id]; (s || lf?.base > 0) && (out.issues[id] = { n: s?.n || 0, o: s?.o || 0, ca: s?.cause || 0, pl: s?.plan || 0, up: s?.up || 0, dn: s?.dn || 0, lf, art: s ? slim(s.g, 5) : [] }); }
    fs.writeFileSync(path.join(dir, "issue-news.json"), JSON.stringify(out)); console.log(`이슈 기사: ${cur} 몫 · 묶음 ${Object.keys(out.issues).length}개 · 가장 늘어난 묶음 ${Object.entries(out.issues).filter(([, x]) => x.n >= 3).sort((a, b) => (b[1].lf?.lift ?? -9) - (a[1].lf?.lift ?? -9)).slice(0, 5).map(([k, x]) => `${MAP[k].name} ${x.n}건(평소 ${x.lf?.base ?? "?"})`).join(", ")}`); return;
  }
  const names = Object.fromEntries(Object.values(MAP).flatMap((m) => m.codes)), codes = Object.keys(names), { px, fl, err, raw } = await fetchAll(codes);
  console.log(`시세 ${Object.keys(px).length}/${codes.length} · 외국인·기관 ${Object.keys(fl).length}/${codes.length} · 오류 ${err.length} ${err.slice(0, 5).join(" / ")}`), console.log("수급 응답 보기:", raw);
  if (Object.keys(px).length < codes.length * .6) { console.error("::error::시세를 60% 넘게 받지 못해 저장하지 않습니다"); process.exit(1); }
  const k = kst(now), m = k.getUTCHours() * 60 + k.getUTCMinutes(); if (m >= 480 && m < 945 && k.getUTCDay() % 6) for (const c in px) px[c] = px[c].filter((x) => x.dt < today); // 장중이면 오늘 봉은 뺌
  const pre = buildSeries(px, fl, names).days, days = tradeDays(pre, today), N = newsByDay(ar, days, pre[0]), { out, led } = build({ px, fl, names, N });
  out.flowOk = Object.keys(fl).length; const log = mergeLog(J(path.join(dir, "issue-log.json")), led, out.session);
  fs.writeFileSync(path.join(dir, "issue-px.json"), JSON.stringify(out)), fs.writeFileSync(path.join(dir, "issue-log.json"), JSON.stringify(log));
  const S = {}; for (const x of log.rows) if (x.o1 != null) { const k = x.rule + (x.bf ? "(되돌림)" : ""); (S[k] || (S[k] = [])).push(x.o1); } console.log(`기준일 ${out.session} · ${Object.values(out.issues).map((x) => x.ph).reduce((a, x) => (a[x] = (a[x] || 0) + 1, a), {}) && Object.entries(out.issues).filter(([, x]) => x.ph !== "잠잠").map(([, x]) => `${x.name}:${x.ph}(${Math.round(x.p * 100)}%)`).join(" ")}`); for (const r in S) console.log(`가상 ${r}: ${S[r].length}건 다음 시가 평균 ${r2(mean(S[r]))}%`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main(process.argv[2] || "full", process.argv[3] || ".").catch((e) => { console.error(e); process.exit(1); });
