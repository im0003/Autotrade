// 국내 수급 요약(us.json 의 krFlow) — collect-us.mjs 다음에 실행. 네이버 모바일 API(깃허브에서 읽힘, 12/06 시험).
//  - 코스피200 선물 주간 종가·등락 + 투자자별 순매수(억원) · 코스피/코스닥 현물 투자자별 순매수(억원)·프로그램·상승/하락 종목 수
//  - 야간선물: 트레이딩뷰 시세를 시도(받히면 night 에, 못 받으면 빠짐 — 로그로 확인)
//  - 지난 30거래일 기록은 krFlowHist 에 쌓는다(이전 us.json 은 git 에서 읽음)
//  - 사용: node scripts/collect-krflow.mjs [us.json]
import fs from "node:fs";
import { execSync } from "node:child_process";
const out = process.argv[2] || "us.json";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";
const num = (v) => { if (v == null) return null; const n = Number(String(v).replace(/[,+\s]/g, "").replace(/[^\d.\-]/g, "")); return Number.isFinite(n) ? n : null; };
async function j(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { "user-agent": UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
const flows = (d) => d ? { bizdate: d.bizdate, personal: num(d.personalValue), foreign: num(d.foreignValue), inst: num(d.institutionalValue) } : null;
async function market(code) {
  const x = await j(`https://m.stock.naver.com/api/index/${code}/integration`);
  const ud = x.upDownStockInfo, pg = x.programTrendInfo;
  return { flows: flows(x.dealTrendInfo), program: pg ? { bizdate: pg.bizdate, arb: num(pg.indexDifferenceReal), nonArb: num(pg.indexBiDifferenceReal), total: num(pg.indexTotalReal) } : null, breadth: ud ? { up: num(ud.riseCount), upper: num(ud.upperCount), down: num(ud.fallCount), lower: num(ud.lowerCount), flat: num(ud.steadyCount) } : null };
}
async function tvNight(ref) {
  // KRX 코스피200 선물 연결물(K2I1!) — 야간 세션 포함 여부는 로그로 확인
  for (const t of ["KRX:K2I1!", "KRX:K2IZ2026"]) {
    try {
      const x = await j("https://scanner.tradingview.com/futures/scan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ symbols: { tickers: [t] }, columns: ["close", "change", "update_mode", "description"] }) });
      const d = x?.data?.[0]?.d;
      console.log(`트레이딩뷰 ${t}: ${JSON.stringify(d)}`);
      const px = Number(d?.[0]);
      if (px > 0 && (!ref || Math.abs(px / ref - 1) < 0.15)) return { src: "tradingview " + t, price: px, chg: ref ? +((px / ref - 1) * 100).toFixed(2) : null, mode: d?.[2] || null };
    } catch (e) { console.log(`트레이딩뷰 ${t} 실패: ${String(e.message).slice(0, 80)}`); }
  }
  return null;
}
const res = { at: Date.now() }, errs = [];
try {
  const f = await j("https://m.stock.naver.com/api/index/FUT/basic");
  const fl = await j("https://m.stock.naver.com/api/index/FUT/trend");
  res.fut = { close: num(f.closePrice), chg: num(f.fluctuationsRatio), at: f.localTradedAt, month: f.month || null, flows: flows(fl) };
} catch (e) { errs.push("선물 " + e.message); }
for (const [k, code] of [["kospi", "KOSPI"], ["kosdaq", "KOSDAQ"]]) { try { res[k] = await market(code); } catch (e) { errs.push(`${code} ${e.message}`); } }
const night = await tvNight(res.fut?.close);
if (night) res.night = night;
res.bizdate = res.fut?.flows?.bizdate || res.kospi?.flows?.bizdate || null;
if (errs.length) res.errs = errs;
let cur; try { cur = JSON.parse(fs.readFileSync(out, "utf8")); } catch { console.log("::error::us.json 을 읽지 못함"); process.exit(1); }
let prev = null; try { prev = JSON.parse(execSync(`git show HEAD:${out}`, { encoding: "utf8", maxBuffer: 64 << 20 })); } catch { /* 첫 실행 */ }
const hist = Array.isArray(prev?.krFlowHist) ? prev.krFlowHist.slice() : [];
const ok = res.bizdate && (res.fut?.flows || res.kospi?.flows);
if (ok) { const row = { d: res.bizdate, futF: res.fut?.flows?.foreign ?? null, futClose: res.fut?.close ?? null, futChg: res.fut?.chg ?? null, spotF: res.kospi?.flows?.foreign ?? null, spotFQ: res.kosdaq?.flows?.foreign ?? null, prog: res.kospi?.program?.total ?? null, up: res.kospi?.breadth?.up ?? null, down: res.kospi?.breadth?.down ?? null, night: res.night?.chg ?? null }; const i = hist.findIndex((h) => h.d === row.d); i >= 0 ? (hist[i] = { ...hist[i], ...row, night: row.night ?? hist[i].night }) : hist.push(row); hist.sort((a, b) => a.d < b.d ? -1 : 1); }
cur.krFlow = ok ? res : prev?.krFlow ? { ...prev.krFlow, stale: true } : res;
cur.krFlowHist = hist.slice(-30);
fs.writeFileSync(out, JSON.stringify(cur));
const e = (v) => v == null ? "—" : `${v > 0 ? "+" : ""}${v.toLocaleString("ko-KR")}억`;
console.log(`기준일 ${res.bizdate || "—"} · 선물 ${res.fut?.close ?? "—"}(${res.fut?.chg ?? "—"}%) 외국인 ${e(res.fut?.flows?.foreign)} · 코스피 현물 외국인 ${e(res.kospi?.flows?.foreign)} · 프로그램 ${e(res.kospi?.program?.total)} · 상승 ${res.kospi?.breadth?.up ?? "—"}/하락 ${res.kospi?.breadth?.down ?? "—"} · 코스닥 외국인 ${e(res.kosdaq?.flows?.foreign)}`);
console.log(res.night ? `야간선물(${res.night.src}) ${res.night.price} · 주간 종가 대비 ${res.night.chg}%` : "야간선물 못 받음");
errs.length && console.log(`::warning::실패 ${errs.join(" | ")}`);
