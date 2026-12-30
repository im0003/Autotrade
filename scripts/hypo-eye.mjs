// 가설 ④ 사용자의 일봉 눈 + 곁들임(쉼을 앱 방식으로 팔기). 계획: scripts/hypo-plan.md. 합계만 찍음
import { readFile, readdir } from "node:fs/promises";
import { openBin } from "./collect-krx-hist.mjs";
import { build, sigA, sigB, sigD } from "./hypo-night.mjs";
const COST = .48, mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN, f2 = (x) => Number.isFinite(x) ? (x >= 0 ? "+" : "") + x.toFixed(2) : "—";
const avg = (a, i, n) => { let t = 0; for (let k = i - n + 1; k <= i; k++) t += a[k]; return t / n; };
export function trend(s, i) { const m5 = avg(s.cl, i, 5), m20 = avg(s.cl, i, 20), m60 = avg(s.cl, i, 60); return m5 > m20 && m20 > m60 && s.cl[i] > m20 && m20 > avg(s.cl, i - 5, 20); }
export function coil(s, i) { // 급등 뒤 힘 비축
  for (let a = 2; a <= 10; a++) {
    const j = i - a; if (!(s.r[j] >= 10) || !(s.o[j] > 0) || s.val[j] < 3 * avg(s.val, j - 1, 20)) continue;
    const mid = (s.o[j] + s.cl[j]) / 2; let ok = true, hi = s.h[j]; for (let k = j + 1; k <= i; k++) { s.cl[k] < mid && (ok = false); hi = Math.max(hi, s.h[k]); }
    const back = (1 - s.cl[i] / hi) * 100; if (ok && back >= 3 && back <= 12 && s.v[i] <= .5 * s.v[j]) return true;
  }
  return false;
}
export function flowUp(s, i) { let u = 0, d = 0; for (let k = i - 9; k <= i; k++) s.r[k] > 0 ? u += s.val[k] : s.r[k] < 0 && (d += s.val[k]); return u > d; }
export const calm = (s, i) => s.cl[i] / avg(s.cl, i, 20) <= 1.15 && (s.cl[i] / s.cl[i - 5] - 1) * 100 < 20;
export const eye = (s, i) => trend(s, i) && calm(s, i) && flowUp(s, i) && coil(s, i);
// 다음 날 시가 매수. [당일 %, 열흘 %] 비용 빼기 전. 못 사면(정지·상한가 시가) null
export function outEye(s, i, lastT) {
  const b = i + 1; if (b >= s.cl.length) return null; if (!(s.o[b] > 0) || s.t[b] - s.t[i] > 3 || (s.o[b] / s.cl[i] - 1) * 100 >= 29.3) return null;
  const e = s.o[b], day = (s.cl[b] / e - 1) * 100; let ten = null;
  for (let k = b; k < s.cl.length; k++) { const c = (s.cl[k] / e - 1) * 100; if (k - b >= 9) { ten = c; break; } if (c <= -8) { let q = k + 1; while (q < s.cl.length && !(s.o[q] > 0)) q++; ten = q < s.cl.length ? (s.o[q] / e - 1) * 100 : lastT - s.t[k] > 20 ? -100 : null; break; } }
  ten == null && lastT - s.t[s.t.length - 1] > 20 && (ten = (s.cl[s.cl.length - 1] / e - 1) * 100 - 30);
  return { day, ten };
}
// 종가 매수 뒤 다음 날(앱 방식 어림)
export function outApp(s, i) {
  const b = i + 1; if (b >= s.cl.length || !(s.o[b] > 0)) return null; const e = s.cl[i], P = (x) => (x / e - 1) * 100, o = P(s.o[b]), h = P(s.h[b]), l = P(s.l[b]), c = P(s.cl[b]);
  const sl = Math.min(o, -4), tp = Math.max(o, 3.28), w = o <= -3 ? [o, o] : o >= 3.28 ? [o, o] : l <= -4 && h >= 3.28 ? [sl, tp] : l <= -4 ? [sl, sl] : h >= 3.28 ? [tp, tp] : [c, c];
  return { o, h, l, c, bad: w[0] - COST, good: w[1] - COST, hit: h >= 3.28 ? 1 : 0, stop: l <= -4 ? 1 : 0 };
}
export function scan({ S, days, sect }, from, to) {
  const U = [], lastT = days.length - 1;
  for (const s of S.values()) {
    if (!s.c.endsWith("0") || /스팩|리츠/.test(s.nm)) continue;
    for (let i = 70; i < s.cl.length; i++) {
      const d = days[s.t[i]]; if (d < from || d > to || !(s.o[i] > 0) || s.r[i] >= 29.3 || sect[s.t[i]][s.c]) continue;
      const v20 = avg(s.val, i, 20), nU = s.val[i] >= 50, eU = v20 >= 50; if (!nU && !eU) continue;
      const m = mean(s.r.slice(i - 19, i + 1)); let q = 0; for (let k = i - 19; k <= i; k++) q += (s.r[k] - m) ** 2;
      const x = { t: s.t[i], mk: s.mk, val: v20, sd: Math.sqrt(q / 20) };
      if (eU) { const z = outEye(s, i, lastT); if (z) { x.E = 1, x.day = z.day - COST, x.ten = z.ten == null ? NaN : z.ten - COST, x.eye = eye(s, i), x.tr = trend(s, i) && calm(s, i), x.co = coil(s, i) && calm(s, i); } }
      if (nU) { const z = outApp(s, i); if (z) { x.N = 1, x.app = z; x.a = sigA(s, i), x.b = sigB(s, i), x.d = sigD(s, i); } }
      U.push(x);
    }
  }
  const by = new Map(); for (const x of U) { const k = x.t + x.mk; (by.get(k) || by.set(k, []).get(k)).push(x); }
  const cells = new Map(); for (const L of by.values()) { for (const [key, out] of [["val", "q1"], ["sd", "q2"]]) [...L].sort((a, b) => a[key] - b[key]).forEach((x, j, A) => x[out] = Math.min(2, Math.floor(j / A.length * 3))); for (const x of L) { x.cell = x.t + x.mk + x.q1 + x.q2; (cells.get(x.cell) || cells.set(x.cell, []).get(x.cell)).push(x); } }
  return { U, cells, by };
}
const rng = (s) => () => (s = Math.imul(s ^ s >>> 15, 2246822507) + 0x6D2B79F5 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296);
export function boot(rows, val, blk, lo, B = 3000) { // 거래일 덩어리(blk일) 다시 뽑기
  const m = new Map(); let a0 = 1e9, z0 = -1; for (const x of rows) { const v = val(x); if (!Number.isFinite(v)) continue; const a = m.get(x.t) || m.set(x.t, [0, 0]).get(x.t); a[0] += v, a[1]++; a0 = Math.min(a0, x.t), z0 = Math.max(z0, x.t); }
  if (m.size < 5) return [NaN, NaN]; const N = z0 - a0 + 1, R = rng(11), out = [];
  for (let b = 0; b < B; b++) { let s = 0, n = 0; for (let j = 0; j < Math.ceil(N / blk); j++) { const st = Math.floor(R() * N); for (let k = 0; k < blk; k++) { const a = m.get(a0 + (st + k) % N); a && (s += a[0], n += a[1]); } } n && out.push(s / n); }
  out.sort((x, y) => x - y); return [out[Math.floor(lo * out.length)], out[Math.floor((1 - lo) * out.length)]];
}
export function line(R, k, y, uni, blk) {
  const v = typeof y === "function" ? y : (x) => x[y], X = R.U.filter((x) => x[uni] && x[k] && Number.isFinite(v(x))).sort((a, b) => a.t - b.t);
  X.forEach((x) => { let L = R.cells.get(x.cell).filter((q) => q[uni] && !q[k] && Number.isFinite(v(q))); L.length || (L = R.by.get(x.t + x.mk).filter((q) => q[uni] && !q[k] && Number.isFinite(v(q)))); x._e = L.length ? v(x) - mean(L.map(v)) : NaN; });
  const V = X.map(v), srt = [...V].sort((a, b) => a - b), ds = [...new Set(X.map((x) => x.t))], h = ds[ds.length >> 1];
  return { n: X.length, days: ds.length, avg: mean(V), med: srt[srt.length >> 1], win: V.filter((z) => z > 0).length / X.length * 100, ex: mean(X.map((x) => x._e).filter(Number.isFinite)), ci: boot(X, (x) => x._e, blk, .0125), top5: mean(srt.slice(0, -5)), h1: mean(X.filter((x) => x.t < h).map(v)), h2: mean(X.filter((x) => x.t >= h).map(v)) };
}
const T = (o, nm) => `${nm}: ${o.n}건 ${o.days}일 · 평균 ${f2(o.avg)}% · 가운데 ${f2(o.med)}% · 이김 ${o.win.toFixed(0)}% · 비슷한 종목보다 ${f2(o.ex)}%p [97.5% ${f2(o.ci[0])}~${f2(o.ci[1])}] · 위 5건 빼면 ${f2(o.top5)}% · 앞 ${f2(o.h1)} 뒤 ${f2(o.h2)}`;
export function report(D, from, to, title) {
  const R = scan(D, from, to), out = [`== ${title} ${from}~${to} · 눈 대상 ${R.U.filter((x) => x.E).length}건 · 밤 대상 ${R.U.filter((x) => x.N).length}건`];
  for (const [y, nm, need, bar, blk] of [["day", "당일", 300, .3, 1], ["ten", "열흘", 150, 1, 10]]) {
    out.push(T({ ...line(R, "E1", y, "E", blk), n: 0, days: 0, avg: mean(R.U.filter((x) => x.E && Number.isFinite(x[y])).map((x) => x[y])), win: 0 }, `[${nm}] 아무거나`).split(" · ").slice(0, 2).join(" · "));
    const o = line(R, "eye", y, "E", blk), c = [["건수", o.n >= need], [`평균 +${bar}%`, o.avg >= bar], ["견줌 하한>0", o.ci[0] > 0], ["위 5건 빼고 +", o.top5 > 0], ["앞뒤 +", o.h1 > 0 && o.h2 > 0]];
    out.push("■ " + T(o, `[${nm}] 사용자 일봉 눈`) + `\n   ${c.map(([n, v]) => (v ? "○" : "×") + n).join(" ")} → ${c.every((x) => x[1]) ? "합격" : c[0][1] ? "불합격" : "건수 모자람"}`);
    out.push(T(line(R, "tr", y, "E", blk), `  곁들임 정배열·상승·과열 아님`), T(line(R, "co", y, "E", blk), `  곁들임 급등 뒤 힘 비축·과열 아님`));
  }
  out.push("-- 종가에 사서 다음 날 앱 방식 어림(시가 −3%↓ 매도·−4% 손절·+3% 익절·나머지 종가)");
  const NU = R.U.filter((x) => x.N), one = (L, nm) => `${nm}: ${L.length}건 · 시가 ${f2(mean(L.map((x) => x.app.o)))}% · 고가 ${f2(mean(L.map((x) => x.app.h)))}% · 저가 ${f2(mean(L.map((x) => x.app.l)))}% · 종가 ${f2(mean(L.map((x) => x.app.c)))}% · +3% 닿음 ${(mean(L.map((x) => x.app.hit)) * 100).toFixed(1)}% · −4% 닿음 ${(mean(L.map((x) => x.app.stop)) * 100).toFixed(1)}% · 비용 뺀 손익 ${f2(mean(L.map((x) => x.app.bad)))}~${f2(mean(L.map((x) => x.app.good)))}%`;
  out.push(one(NU, "아무거나")); for (const [k, nm] of [["a", "장대양봉 뒤 쉼"], ["b", "바닥 모양"], ["d", "강한 마감"]]) { out.push(one(NU.filter((x) => x[k]), nm)); const h = line(R, k, (x) => x.app?.h, "N", 1), g = line(R, k, (x) => x.app?.good, "N", 1), hi = line(R, k, (x) => x.app ? x.app.hit * 100 : NaN, "N", 1); out.push(`   비슷한 종목보다 고가 ${f2(h.ex)}%p [${f2(h.ci[0])}~${f2(h.ci[1])}] · +3% 닿음 ${f2(hi.ex)}%p [${f2(hi.ci[0])}~${f2(hi.ci[1])}] · 손익(좋게) ${f2(g.ex)}%p [${f2(g.ci[0])}~${f2(g.ci[1])}]`); }
  return out.join("\n");
}
if (process.argv[1]?.endsWith("hypo-eye.mjs")) {
  const dir = process.argv[2], mode = process.env.HYPO_MODE || "practice", pass = (process.env.KRX_PASS || "").trim(), M = { seen: ["20250301", "20261201", "이미 본 기간(대조)"], practice: ["20220101", "20231130", "연습"], exam: ["20240101", "20250228", "마지막 시험"], all: ["20220101", "20250228", "합친 기간"] }[mode]; if (!M) throw new Error("mode");
  const need = (q) => mode === "seen" ? q >= "2024Q4" : mode === "exam" ? q >= "2023Q3" && q <= "2025Q1" : q <= (mode === "practice" ? "2023Q4" : "2025Q1"), Q = [];
  for (const f of (await readdir(dir)).filter((x) => /^\d{4}Q\d\.bin$/.test(x) && need(x.slice(0, 6))).sort()) Q.push(await openBin(await readFile(`${dir}/${f}`), pass));
  console.log(report(build(Q), M[0], M[1], M[2]));
}
