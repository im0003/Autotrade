// 가설 ① 밤 보유 시험(계획: notes/hypo/plan-1230.md). KRX 잠근 파일을 읽어 합계만 찍음(종목·날짜별 값은 찍지 않음)
import { readFile, readdir } from "node:fs/promises";
import { openBin } from "./collect-krx-hist.mjs";
const COST = .48, mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN, f2 = (x) => Number.isFinite(x) ? (x >= 0 ? "+" : "") + x.toFixed(2) : "—";
// 종목별 이어 붙이기. 값은 권리락·분할을 반영한 배율(k)로 맞춤: 기준값 = 종가 ÷ (1+등락률)
export function build(quarters) {
  const S = new Map(), days = [], ix = [], sect = [];
  for (const st of quarters) for (const d of Object.keys(st.d).sort()) {
    const t = days.push(d) - 1; ix.push(st.ix[d]); sect.push(st.sect[d] || {});
    for (const [c, mk, o, h, l, cl, f, v, val] of st.d[d]) {
      if (!(cl > 0)) continue;
      let s = S.get(c); s || S.set(c, s = { c, mk, nm: st.nm[c] || "", t: [], o: [], h: [], l: [], cl: [], r: [], v: [], val: [], raw: [], k: 1 });
      const n = s.cl.length, base = f > -99 && f != null ? cl / (1 + f / 100) : null, pr = n ? s.raw[n - 1] : null;
      if (pr && base && Math.abs(base / pr - 1) > .004) s.k *= pr / base; // 기준값이 전날 종가와 다르면 배율을 바꿈
      const k = s.k, live = o > 0 && v > 0;
      s.t.push(t), s.o.push(live ? o * k : 0), s.h.push(live ? h * k : cl * k), s.l.push(live ? l * k : cl * k), s.cl.push(cl * k), s.r.push(n ? (cl * k / s.cl[n - 1] - 1) * 100 : NaN), s.v.push((v || 0) / k), s.val.push((val || 0) / 1e8), s.raw.push(cl), s.mk = mk; st.nm[c] && (s.nm = st.nm[c]);
    }
  }
  return { S, days, ix, sect };
}
const avg = (a, i, n) => { let t = 0; for (let k = i - n + 1; k <= i; k++) t += a[k]; return t / n; };
const body = (s, i) => (s.cl[i] - s.o[i]) / s.cl[i - 1] * 100;
export function sigA(s, i) {
  const j = i - 1; if (!(s.o[j] > 0) || !(s.cl[j] > s.o[j]) || !(s.r[j] >= 7)) return false;
  let t = 0, n = 0; for (let k = j - 20; k < j; k++) s.o[k] > 0 && (t += Math.abs(body(s, k)), n++);
  if (n < 10 || !(t / n > .05) || body(s, j) / (t / n) < 3) return false;
  return s.cl[i] >= (s.o[j] + s.cl[j]) / 2 && (s.h[i] - s.l[i]) / s.cl[j] <= .6 * (s.h[j] - s.l[j]) / s.cl[j - 1] && s.v[i] < s.v[j];
}
export function sigB(s, i) {
  const z = i - 1, mid = (k) => avg(s.cl, k, 20); if (avg(s.val, z, 20) < 30 || s.cl[z] > mid(z)) return false;
  if (!(s.cl[i] > s.o[i] && s.cl[i] > mid(i))) return false;
  for (let ago = 1; ago <= 3; ago++) { const t = i - ago; if (!(s.o[t] > 0 && s.o[t - 1] > 0 && s.o[t - 2] > 0)) continue; const ba = body(s, t - 2), bb = Math.abs(body(s, t - 1)), m = (s.o[t - 2] + s.cl[t - 2]) / 2; if (ba <= -2 && bb <= 1.2 && bb <= .5 * Math.abs(ba) && Math.max(s.o[t - 1], s.cl[t - 1]) <= m && body(s, t) >= 1.5 && s.cl[t] >= m && s.cl[t] < mid(t)) return true; }
  return false;
}
export const sigD = (s, i) => s.r[i] >= 4 && s.r[i] <= 12 && s.h[i] > s.l[i] && (s.cl[i] - s.l[i]) / (s.h[i] - s.l[i]) >= .8 && s.val[i] >= 2 * avg(s.val, i - 1, 20) && s.cl[i] > avg(s.cl, i, 5) && s.cl[i] > avg(s.cl, i, 20) && (s.cl[i] / s.cl[i - 5] - 1) * 100 < 25;
const SIG = { a: sigA, b: sigB, d: sigD }, NAME = { a: "장대양봉 뒤 쉼", b: "바닥 모양 뒤 20일선 돌파", d: "강한 마감" };
export function sellRet(s, i, lastT) { // 다음 거래일 시가(비용 빼기 전 %). 아직 결과가 없으면 null
  const e = s.cl[i];
  for (let k = i + 1; k < s.cl.length; k++) { if (!(s.o[k] > 0)) continue; return ((s.o[k] / s.cl[k - 1] - 1) * 100 <= -29 ? s.cl[k] : s.o[k]) / e * 100 - 100; }
  return lastT - s.t[i] > 20 ? -30 : null;
}
export function scan({ S, days, ix, sect }, from, to) {
  const U = [], lastT = days.length - 1;
  for (const s of S.values()) {
    if (!s.c.endsWith("0") || /스팩|리츠/.test(s.nm)) continue;
    for (let i = 60; i < s.cl.length; i++) {
      const d = days[s.t[i]]; if (d < from || d > to) continue;
      if (!(s.o[i] > 0) || s.val[i] < 50 || s.r[i] >= 29.3 || sect[s.t[i]][s.c]) continue;
      const g = sellRet(s, i, lastT); if (g == null) continue;
      let q = 0; const m = mean(s.r.slice(i - 19, i + 1)); for (let k = i - 19; k <= i; k++) q += (s.r[k] - m) ** 2;
      const x = { t: s.t[i], mk: s.mk, val: s.val[i], sd: Math.sqrt(q / 20), g, n: g - COST }; for (const k in SIG) if (SIG[k](s, i)) x[k] = 1;
      i >= 5 && s.o[i - 5] > 0 && (x.pd = sigD(s, i - 5) && i >= 65 ? 1 : 0); U.push(x);
    }
  }
  const by = new Map(); for (const x of U) { const k = x.t + x.mk; (by.get(k) || by.set(k, []).get(k)).push(x); }
  for (const L of by.values()) { for (const [key, out] of [["val", "q1"], ["sd", "q2"]]) [...L].sort((a, b) => a[key] - b[key]).forEach((x, j, A) => x[out] = Math.min(2, Math.floor(j / A.length * 3))); L.forEach((x) => x.cell = x.t + x.mk + x.q1 + x.q2); }
  const cells = new Map(); for (const x of U) (cells.get(x.cell) || cells.set(x.cell, []).get(x.cell)).push(x);
  const day = new Map(); for (const x of U) (day.get(x.t) || day.set(x.t, []).get(x.t)).push(x);
  const cq = ix.map((x) => x?.[1]?.[3] ?? null);
  return { U, cells, day, up: (t) => t >= 19 ? cq[t] > avg(cq, t, 20) : null };
}
const rng = (s) => () => (s = Math.imul(s ^ s >>> 15, 2246822507) + 0x6D2B79F5 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296);
export function boot(rows, val, lo = .0083, B = 4000) { // 날짜 묶음 다시 뽑기
  const m = new Map(); for (const x of rows) { const v = val(x); if (!Number.isFinite(v)) continue; const a = m.get(x.t) || m.set(x.t, [0, 0]).get(x.t); a[0] += v, a[1]++; }
  const A = [...m.values()], R = rng(7), out = []; if (A.length < 5) return [NaN, NaN]; for (let b = 0; b < B; b++) { let s = 0, n = 0; for (let j = 0; j < A.length; j++) { const a = A[Math.floor(R() * A.length)]; s += a[0], n += a[1]; } out.push(s / n); }
  out.sort((x, y) => x - y); return [out[Math.floor(lo * B)], out[Math.floor((1 - lo) * B)]];
}
export function judge(R, k) {
  const X = R.U.filter((x) => x[k]).sort((a, b) => a.t - b.t), ctl = (x) => { const L = R.cells.get(x.cell).filter((y) => !y[k]); if (L.length) return mean(L.map((y) => y.n)); const D = R.day.get(x.t).filter((y) => !y[k]); return D.length ? mean(D.map((y) => y.n)) : NaN; };
  X.forEach((x) => x.e = x.n - ctl(x)); const ds = [...new Set(X.map((x) => x.t))], h = ds[Math.floor(ds.length / 2)], srt = X.map((x) => x.n).sort((a, b) => a - b), sum = srt.reduce((a, b) => a + b, 0);
  let eq = 1, pk = 1, dd = 0; for (const t of ds) { const p = X.filter((x) => x.t === t).sort((a, b) => b.val - a.val).slice(0, 3); eq *= 1 + p.reduce((s, x) => s + x.n / 100 * .1, 0); pk = Math.max(pk, eq), dd = Math.min(dd, eq / pk - 1); }
  const gl = X.reduce((s, x) => s + (x.g <= -3 ? x.n : 0), 0), o = { k, n: X.length, days: ds.length, avg: sum / X.length, med: srt[srt.length >> 1], win: X.filter((x) => x.n > 0).length / X.length * 100, low5: mean(srt.slice(0, Math.max(1, Math.floor(srt.length * .05)))), g: mean(X.map((x) => x.g)), ex: mean(X.map((x) => x.e).filter(Number.isFinite)), ci: boot(X, (x) => x.e), ciA: boot(X, (x) => x.n, .025), top5: (sum - srt.slice(-5).reduce((a, b) => a + b, 0)) / Math.max(1, X.length - 5), h1: mean(X.filter((x) => x.t < h).map((x) => x.n)), h2: mean(X.filter((x) => x.t >= h).map((x) => x.n)), dd: dd * 100, eq: eq * 100 - 100, g3: X.filter((x) => x.g <= -3).length / X.length * 100, g5: X.filter((x) => x.g <= -5).length / X.length * 100, gl, up: mean(X.filter((x) => R.up(x.t) === true).map((x) => x.n)), dn: mean(X.filter((x) => R.up(x.t) === false).map((x) => x.n)) };
  o.T = [["건수 300·120일", o.n >= 300 && o.days >= 120], ["평균 +0.3%", o.avg >= .3], ["견줌 하한 > 0", o.ci[0] > 0], ["위 5건 빼고 +0.1%", o.top5 >= .1], ["앞뒤 플러스", o.h1 > 0 && o.h2 > 0], ["하락 −15% 안", o.dd >= -15]];
  return o;
}
export function text(o) {
  if (!o.n) return `${NAME[o.k]}: 0건`;
  return `■ ${NAME[o.k]}: ${o.n}건 ${o.days}일\n  비용·밀림 뺀 평균 ${f2(o.avg)}% [95% ${f2(o.ciA[0])}~${f2(o.ciA[1])}] · 빼기 전 ${f2(o.g)}% · 가운데 ${f2(o.med)}% · 이김 ${o.win.toFixed(0)}% · 나쁜 5% 평균 ${f2(o.low5)}%\n  비슷한 종목보다 ${f2(o.ex)}%p [98.3% ${f2(o.ci[0])}~${f2(o.ci[1])}] · 위 5건 빼면 ${f2(o.top5)}% · 앞 ${f2(o.h1)} 뒤 ${f2(o.h2)}\n  계좌(3종목·10%씩) ${f2(o.eq)}% · 최대 하락 ${f2(o.dd)}% · 갭 −3%↓ ${o.g3.toFixed(1)}% −5%↓ ${o.g5.toFixed(1)}% · 코스닥 20일선 위 ${f2(o.up)} 아래 ${f2(o.dn)}\n  ${o.T.map(([n, v]) => `${v ? "○" : "×"} ${n}`).join(" · ")} → ${o.T.every((x) => x[1]) ? "합격" : !o.T[0][1] ? "건수 모자람" : "불합격"}`;
}
export function report(D, from, to, title) {
  const R = scan(D, from, to), out = [`== ${title} ${from}~${to} · 대상 ${R.U.length}건 ${R.day.size}일 · 아무거나 ${f2(mean(R.U.map((x) => x.n)))}% (빼기 전 ${f2(mean(R.U.map((x) => x.g)))}%)`], P = R.U.filter((x) => x.pd);
  for (const k in SIG) out.push(text(judge(R, k))); out.push(`(가짜 신호: 강한 마감 5일 뒤 ${P.length}건 ${f2(mean(P.map((x) => x.n)))}%)`); return out.join("\n");
}
if (process.argv[1]?.endsWith("hypo-night.mjs")) {
  const dir = process.argv[2], mode = process.env.HYPO_MODE || "practice", pass = (process.env.KRX_PASS || "").trim(), M = { seen: ["20250301", "20261218", "이미 본 기간(대조)"], practice: ["20220101", "20231231", "연습"], exam: ["20240101", "20250228", "마지막 시험"], all: ["20220101", "20250228", "합친 기간"] }[mode]; if (!M) throw new Error("mode");
  const need = (q) => mode === "seen" ? q >= "2024Q4" : mode === "exam" ? q >= "2023Q3" && q <= "2025Q1" : q <= (mode === "practice" ? "2023Q4" : "2025Q1"), Q = [];
  for (const f of (await readdir(dir)).filter((x) => /^\d{4}Q\d\.bin$/.test(x) && need(x.slice(0, 6))).sort()) Q.push(await openBin(await readFile(`${dir}/${f}`), pass));
  // 시험 기간 끝 다음 날 값은 매도에만 씀(신호는 to까지)
  console.log(report(build(Q), M[0], M[1], M[2]));
}
