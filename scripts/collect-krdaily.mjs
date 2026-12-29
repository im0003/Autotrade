// 국내 일봉 요약(kr-daily.json) — 평일 장 마감 뒤·새벽에 실행. 무료 공개 시세만 씀(계좌·키 없음).
//  - 종목 목록·이름: 네이버 모바일 시가총액 목록(코스피·코스닥)
//  - 기술 지표(RSI·이평·추천 점수): 트레이딩뷰 스캐너(korea) 한 번 호출 — 실패해도 계속
//  - 일봉 40개: 거래대금 상위 SUB개 + 최근 공시 종목 → 네이버 모바일 일봉
//  - 계산: 전일·5일 등락, 20일선 대비, RSI14, 거래대금 배수, 앱과 같은 장대양봉 패턴(PatCalc: d1·rest2·rest3)
//  - 사용: node scripts/collect-krdaily.mjs [kr-daily.json]
import fs from "node:fs";
const out = process.argv[2] || "kr-daily.json";
const SUB = Number(process.env.KRD_SUB || 900), CONC = 8;
const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36";
const num = (v) => { if (v == null) return null; const n = Number(String(v).replace(/[,+\s]/g, "").replace(/[^\d.\-]/g, "")); return Number.isFinite(n) ? n : null; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function j(url, opt = {}, tries = 2) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { ...opt, headers: { "user-agent": UA, referer: "https://m.stock.naver.com/", ...(opt.headers || {}) }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) { if (i >= tries) throw e; await sleep(800 * (i + 1)); }
  }
}
const pick = (o, ks) => { for (const k of ks) if (o && o[k] != null) return o[k]; return null; };

// 1) 종목 목록
async function listMarket(mk) {
  const all = [];
  for (let p = 1; p <= 40; p++) {
    const x = await j(`https://m.stock.naver.com/api/stocks/marketValue/${mk}?page=${p}&pageSize=100`);
    const arr = x?.stocks || x?.result?.stocks || (Array.isArray(x) ? x : []);
    if (p === 1) console.log(`${mk} 목록 키: ${Object.keys(arr[0] || {}).slice(0, 20).join(",")} · 전체 ${x?.totalCount ?? "?"}`);
    if (!arr.length) break;
    for (const s of arr) {
      const code = String(pick(s, ["itemCode", "reutersCode", "code"]) || "").replace(/\D/g, "").slice(0, 6), name = pick(s, ["stockName", "name"]);
      if (!/^\d{6}$/.test(code) || !name) continue;
      all.push({ code, name, mk: mk === "KOSPI" ? "P" : "Q", val: num(pick(s, ["accumulatedTradingValue", "accumulatedTradingValueRaw"])) || 0, chg: num(s.fluctuationsRatio), close: num(s.closePrice) });
    }
    if (arr.length < 100) break;
    await sleep(150);
  }
  return all;
}

// 2) 트레이딩뷰 스캐너(한 번)
async function tvScan() {
  const cols = ["name", "close", "RSI", "Recommend.All", "SMA20", "SMA60", "relative_volume_10d_calc", "Value.Traded", "Perf.W"];
  try {
    const x = await j("https://scanner.tradingview.com/korea/scan", { method: "POST", headers: { "content-type": "application/json", referer: "https://www.tradingview.com/" }, body: JSON.stringify({ columns: cols, range: [0, 4000], sort: { sortBy: "Value.Traded", sortOrder: "desc" }, filter: [{ left: "type", operation: "in_range", right: ["stock", "dr", "fund"] }] }) }, 1);
    const m = new Map();
    for (const r of x?.data || []) { const d = r.d || [], code = String(d[0] || "").replace(/\D/g, ""); /^\d{6}$/.test(code) && m.set(code, { rsi: d[2], rec: d[3], sma20: d[4], sma60: d[5], rv: d[6], perfW: d[8] }); }
    console.log(`트레이딩뷰 스캐너: ${m.size}종목`);
    return m;
  } catch (e) { console.log(`트레이딩뷰 스캐너 실패(계속): ${String(e.message).slice(0, 80)}`); return new Map(); }
}

// 3) 일봉
async function daily(code) {
  const x = await j(`https://m.stock.naver.com/api/stock/${code}/price?pageSize=40&page=1`);
  const arr = Array.isArray(x) ? x : x?.priceInfos || x?.result || [];
  return arr.map((r) => ({ dt: String(pick(r, ["localTradedAt", "localDate", "bizdate"]) || "").replace(/\D/g, "").slice(0, 8), o: num(r.openPrice), h: num(r.highPrice), l: num(r.lowPrice), c: num(r.closePrice), v: num(pick(r, ["accumulatedTradingVolume", "volume"])) }))
    .filter((r) => /^\d{8}$/.test(r.dt) && r.c > 0 && !(OPEN_DAY && r.dt >= OPEN_DAY)).sort((a, b) => a.dt < b.dt ? -1 : 1);
}
// 2026-12-16: 06:35 예약이 GitHub 지연으로 11:58에 돌아 장중 미완성 일봉(오늘)이 기준일이 됨 → 앱 오버나잇 '쉼' 시험이 "기준일이 오늘"로 건너뜀.
// 장중(평일 KST 08:00~15:40)에 돌면 오늘 막대를 빼고 직전 거래일까지만 계산.
var OPEN_DAY = (() => { const k = new Date(Date.now() + 9 * 36e5), wd = k.getUTCDay(), m = k.getUTCHours() * 60 + k.getUTCMinutes(); return wd >= 1 && wd <= 5 && m >= 480 && m < 940 ? k.toISOString().slice(0, 10).replace(/-/g, "") : ""; })();

// 앱 PAT 블록(Z355)과 같은 규칙
const PatCfg = { minChg: 3, avgN: 20, big3: 3, big2: 2, restRange: 0.6 };
function PatBig(D, i, cfg = PatCfg) {
  const d = D[i], pc = D[i - 1]?.c;
  if (!d || !(pc > 0) || !(d.o > 0) || !(d.c > d.o) || (d.c / pc - 1) * 100 < cfg.minChg) return null;
  let s = 0, n = 0;
  for (let k = Math.max(1, i - cfg.avgN); k < i; k++) { const p = D[k - 1].c; p > 0 && D[k].o > 0 && (s += Math.abs(D[k].c - D[k].o) / p * 100, n++); }
  const avg = n >= cfg.avgN / 2 ? s / n : null, body = (d.c - d.o) / pc * 100, ratio = avg > 0.05 ? body / avg : null;
  return ratio != null && ratio >= cfg.big2 ? { ratio, rng: (d.h - d.l) / pc * 100, mid: (d.o + d.c) / 2, v: d.v || 0 } : null;
}
function PatCalc(D, cfg = PatCfg) {
  const n = D.length;
  if (n < cfg.avgN + 3) return null;
  const b1 = PatBig(D, n - 1, cfg);
  if (b1) return { kind: "d1", ratio: +b1.ratio.toFixed(1) };
  const b0 = PatBig(D, n - 2, cfg), x = D[n - 1], p = D[n - 2]?.c;
  if (b0 && p > 0 && x.c >= b0.mid && (x.h - x.l) / p * 100 <= b0.rng * cfg.restRange && (x.v || 0) < b0.v) return { kind: b0.ratio >= cfg.big3 ? "rest3" : "rest2", ratio: +b0.ratio.toFixed(1) };
  return null;
}
// 앱 STAR 블록(Z482)과 같은 식: 바닥 모양(큰 음봉 → 작은 봉 → 양봉)이 3거래일 안에 20일선 아래에서 나왔고 아직 20일선 아래
function StarCalc(D) {
  const n = (D || []).length;
  if (n < 24) return null;
  const mid = (i) => { let t = 0; for (let k = i - 19; k <= i; k++) t += D[k].c; return t / 20; };
  let tv = 0; for (let k = n - 20; k < n; k++) tv += D[k].c * (D[k].v || 0);
  if (tv / 20 < 3e9 || D[n - 1].c > mid(n - 1)) return null;
  const body = (i) => D[i].o > 0 && D[i - 1].c > 0 ? (D[i].c - D[i].o) / D[i - 1].c * 100 : NaN;
  for (let ago = 1; ago <= 3; ago++) {
    const t = n - ago; if (t < 22) break;
    const a = D[t - 2], b = D[t - 1], x = D[t], ba = body(t - 2), bb = Math.abs(body(t - 1)), m = (a.o + a.c) / 2;
    if (ba <= -2 && bb <= 1.2 && bb <= 0.5 * Math.abs(ba) && Math.max(b.o, b.c) <= m && body(t) >= 1.5 && x.c >= m && x.c < mid(t)) return { ago, dt: String(x.dt), full: x.c >= a.o, s19: D.slice(-19).reduce((q, z) => q + z.c, 0) };
  }
  return null;
}
function rsi14(c) {
  if (c.length < 15) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= 14; i++) { const d = c[i] - c[i - 1]; d > 0 ? (g += d) : (l -= d); }
  g /= 14, l /= 14;
  for (let i = 15; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * 13 + Math.max(d, 0)) / 14, l = (l * 13 + Math.max(-d, 0)) / 14; }
  return l === 0 ? 100 : +(100 - 100 / (1 + g / l)).toFixed(1);
}
const r2 = (x) => x == null || !Number.isFinite(x) ? null : +x.toFixed(2);

async function main() {
  const t0 = Date.now();
  let list = [];
  for (const mk of ["KOSPI", "KOSDAQ"]) { try { list.push(...await listMarket(mk)); } catch (e) { console.log(`${mk} 목록 실패: ${e.message}`); } }
  if (list.length < 500) { console.log(`종목 목록이 너무 적음(${list.length}) — 저장하지 않음`); process.exit(0); }
  const tv = await tvScan();
  // 최근 공시 종목(보관함 오늘·어제)
  const dartCodes = new Set();
  for (let d = 0; d <= 3; d++) { const k = new Date(Date.now() + 9 * 36e5 - d * 864e5).toISOString().slice(0, 10).replace(/-/g, ""); try { for (const x of JSON.parse(fs.readFileSync(`archive/${k}.json`, "utf8")).items || []) x.kind === "dart" && /^\d{6}$/.test(x.code || "") && dartCodes.add(x.code); } catch { } }
  const byVal = [...list].sort((a, b) => b.val - a.val), want = new Set([...byVal.slice(0, SUB).map((x) => x.code), ...dartCodes]);
  const meta = new Map(list.map((x) => [x.code, x]));
  const codes = [...want].filter((c) => meta.has(c));
  console.log(`목록 ${list.length} · 일봉 대상 ${codes.length}(거래대금 상위 ${SUB} + 공시 ${dartCodes.size})`);
  const stocks = {}, fail = [];
  let idx = 0, keysLogged = false, lastDt = "";
  async function worker() {
    while (idx < codes.length) {
      const code = codes[idx++];
      try {
        const D = await daily(code);
        if (!keysLogged && D.length) { keysLogged = true; console.log(`일봉 예: ${code} ${JSON.stringify(D.at(-1))}`); }
        if (D.length < 6) { fail.push(code); continue; }
        const c = D.map((x) => x.c), n = c.length, last = D[n - 1], m = meta.get(code), t = tv.get(code);
        last.dt > lastDt && (lastDt = last.dt);
        const ma20 = n >= 20 ? c.slice(-20).reduce((a, b) => a + b, 0) / 20 : null;
        const tv20 = D.slice(-21, -1).map((x) => (x.v || 0) * x.c).filter((x) => x > 0), tvAvg = tv20.length >= 10 ? tv20.reduce((a, b) => a + b, 0) / tv20.length : null;
        stocks[code] = { n: m.name, mk: m.mk, dt: last.dt, c: last.c, chg: r2((last.c / c[n - 2] - 1) * 100), chg5: n >= 6 ? r2((last.c / c[n - 6] - 1) * 100) : null, ma20: ma20 ? r2((last.c / ma20 - 1) * 100) : null, rsi: rsi14(c), vm: tvAvg ? r2((last.v || 0) * last.c / tvAvg) : null, pat: PatCalc(D), star: StarCalc(D), tvRec: t?.rec != null ? r2(t.rec) : null, c25: c.slice(-25) };
      } catch (e) { fail.push(code); }
      await sleep(60);
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  const nOk = Object.keys(stocks).length;
  console.log(`일봉 ${nOk}/${codes.length} · 실패 ${fail.length} · 기준일 ${lastDt} · ${((Date.now() - t0) / 1000).toFixed(0)}초`);
  if (nOk < codes.length * 0.5) { console.log("성공이 절반도 안 됨 — 저장하지 않음"); process.exit(0); }
  const names = Object.fromEntries(list.map((x) => [x.code, [x.name, x.mk, x.chg]]));
  const pats = Object.entries(stocks).filter(([, s]) => s.pat).map(([c, s]) => [c, s.n, s.pat.kind, s.pat.ratio]);
  const stars = Object.entries(stocks).filter(([, s]) => s.star && s.dt === lastDt).map(([c, s]) => [c, s.n, s.star.ago, s.star.full ? 1 : 0]);
  for (const s of Object.values(stocks)) delete s.star;
  fs.writeFileSync(out, JSON.stringify({ at: Date.now(), session: lastDt, note: "국내 일봉 요약(네이버 일봉·트레이딩뷰 스캐너, 무료 공개 시세). chg=전일 대비 %, chg5=5거래일 %, ma20=20일선 대비 %, rsi=RSI14, vm=거래대금 ÷ 20일 평균, pat=앱과 같은 장대양봉 패턴(d1=장대양봉 다음 날, rest3/rest2=장대양봉 뒤 하루 쉼), tvRec=트레이딩뷰 종합 추천(-1~1), c25=최근 25일 종가, stars=바닥 모양 뒤 아직 20일선 아래[코드,이름,며칠 전,다 덮음]", n: nOk, pats, stars, stocks, names }));
  console.log(`저장: ${out} · 패턴 ${pats.length}종목 · 바닥 모양 ${stars.length}종목`);
}
main().catch((e) => { console.error(e); process.exit(1); });
