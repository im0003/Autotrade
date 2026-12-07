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
  const top = (x.enrollStocks || []).filter((s) => !/우B?$|\d우$/.test(s.stockName || "")).slice(0, 10).map((s) => ({ c: s.itemCode, n: s.stockName, chg: num(s.fluctuationsRatio) }));
  return { top, flows: flows(x.dealTrendInfo), program: pg ? { bizdate: pg.bizdate, arb: num(pg.indexDifferenceReal), nonArb: num(pg.indexBiDifferenceReal), total: num(pg.indexTotalReal) } : null, breadth: ud ? { up: num(ud.riseCount), upper: num(ud.upperCount), down: num(ud.fallCount), lower: num(ud.lowerCount), flat: num(ud.steadyCount) } : null };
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
// 증시자금(금융투자협회, 공공데이터포털 15094809 — 하루 늦게 13시 이후 올라옴): 투자자예탁금·신용공여잔고. DATA_GO_KR_KEY 필요(활용신청).
async function kofia(op, key, days = 45) {
  const ymd = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "");
  const u = `https://apis.data.go.kr/1160100/service/GetKofiaStatisticsInfoService/${op}?serviceKey=${encodeURIComponent(key)}&resultType=json&numOfRows=60&pageNo=1&beginBasDt=${ymd(Date.now() - days * 864e5)}&endBasDt=${ymd(Date.now())}`;
  const r = await fetch(u, { signal: AbortSignal.timeout(20000) }), t = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${t.slice(0, 80)}`);
  let x; try { x = JSON.parse(t); } catch { throw new Error("JSON 아님: " + t.slice(0, 120)); }
  const it = x?.response?.body?.items?.item, rows = Array.isArray(it) ? it : it ? [it] : [];
  rows.length && console.log(`${op} 항목: ${Object.keys(rows[0]).join(",")} · 예: ${JSON.stringify(rows[0]).slice(0, 300)}`);
  rows.length || console.log(`${op} 결과 없음: ${t.slice(0, 200)}`);
  return rows.sort((a, b) => String(a.basDt) < String(b.basDt) ? -1 : 1);
}
async function funds() {
  const key = process.env.DATA_GO_KR_KEY;
  if (!key) { console.log("증시자금: DATA_GO_KR_KEY 없음 — 건너뜀"); return null; }
  const out = {};
  try {
    const rows = await kofia("getSecuritiesMarketTotalCapitalInfo", key);
    const dk = rows[0] && Object.keys(rows[0]).find((k) => /InvrDpsg/i.test(k));
    rows.length && (out.deposit = rows.map((r) => ({ d: String(r.basDt), v: num(r[dk]) })).filter((r) => r.v != null).slice(-30), out.depositKey = dk || null);
  } catch (e) { console.log("증시자금추이 실패: " + String(e.message).slice(0, 150)); }
  try {
    const rows = await kofia("getGrantingOfCreditBalanceInfo", key);
    const ck = rows[0] && (Object.keys(rows[0]).find((k) => /crdTrFingWhl|Whl.*Amt|TotAmt/i.test(k)) || Object.keys(rows[0]).find((k) => /Amt/i.test(k) && !/basDt/i.test(k)));
    rows.length && (out.credit = rows.map((r) => ({ d: String(r.basDt), v: num(r[ck]) })).filter((r) => r.v != null).slice(-30), out.creditKey = ck || null);
  } catch (e) { console.log("신용공여잔고 실패: " + String(e.message).slice(0, 150)); }
  return out.deposit || out.credit ? out : null;
}
// 국내 지수 일봉(us.json krIdx: [날짜, 시가, 고가, 저가, 종가]) — 장 마감 뒤 실행 때 그날 봉을 더하거나 고친다(collect-us 는 아침에만 돈다)
async function idxRows(code) {
  const x = await j(`https://m.stock.naver.com/api/index/${code}/price?pageSize=5&page=1`);
  return (Array.isArray(x) ? x : []).map((r) => [String(r.localTradedAt || "").replace(/-/g, "").slice(0, 8), num(r.openPrice), num(r.highPrice), num(r.lowPrice), num(r.closePrice)]).filter((r) => r[0].length === 8 && r[4] > 0);
}
const res = { at: Date.now() }, errs = [];
try {
  const f = await j("https://m.stock.naver.com/api/index/FUT/basic");
  const fl = await j("https://m.stock.naver.com/api/index/FUT/trend");
  res.fut = { close: num(f.closePrice), chg: num(f.fluctuationsRatio), at: f.localTradedAt, month: f.month || null, flows: flows(fl) };
} catch (e) { errs.push("선물 " + e.message); }
for (const [k, code] of [["kospi", "KOSPI"], ["kosdaq", "KOSDAQ"]]) { try { res[k] = await market(code); } catch (e) { errs.push(`${code} ${e.message}`); } }
// 야간선물은 아침(00~09시)에만 — 저녁 실행 때는 야간장이 진행 중이라 최종값이 아님
const kh = new Date(Date.now() + 9 * 3600e3).getUTCHours();
const night = kh < 9 ? await tvNight(res.fut?.close) : (console.log("야간선물: 저녁 실행이라 건너뜀(아침에 최종값)"), null);
const fd = await funds();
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
cur.krIdx = cur.krIdx || prev?.krIdx || {};
for (const [name, code] of [["KOSPI", "KOSPI"], ["KOSDAQ", "KOSDAQ"]]) {
  try {
    const add = await idxRows(code), rows = Array.isArray(cur.krIdx[name]) ? cur.krIdx[name].slice() : [];
    for (const r of add) { const i = rows.findIndex((x) => x[0] === r[0]); i >= 0 ? (rows[i] = r) : rows.push(r); }
    rows.sort((a, b) => a[0] < b[0] ? -1 : 1);
    cur.krIdx[name] = rows.slice(-260);
    console.log(`국내 지수 ${name}: 마지막 ${rows.at(-1)?.[0]} ${rows.at(-1)?.[4]}`);
  } catch (e) { console.log(`국내 지수 ${name} 실패: ${String(e.message).slice(0, 80)}`); }
}
cur.krFund = fd || (prev?.krFund ? { ...prev.krFund, stale: true } : null);
fs.writeFileSync(out, JSON.stringify(cur));
const e = (v) => v == null ? "—" : `${v > 0 ? "+" : ""}${v.toLocaleString("ko-KR")}억`;
console.log(`기준일 ${res.bizdate || "—"} · 선물 ${res.fut?.close ?? "—"}(${res.fut?.chg ?? "—"}%) 외국인 ${e(res.fut?.flows?.foreign)} · 코스피 현물 외국인 ${e(res.kospi?.flows?.foreign)} · 프로그램 ${e(res.kospi?.program?.total)} · 상승 ${res.kospi?.breadth?.up ?? "—"}/하락 ${res.kospi?.breadth?.down ?? "—"} · 코스닥 외국인 ${e(res.kosdaq?.flows?.foreign)}`);
console.log(res.night ? `야간선물(${res.night.src}) ${res.night.price} · 주간 종가 대비 ${res.night.chg}%` : "야간선물 못 받음");
console.log(fd ? `증시자금: 예탁금 ${fd.deposit?.length || 0}일(마지막 ${fd.deposit?.at(-1)?.d || "—"} ${fd.deposit?.at(-1)?.v ?? "—"}) · 신용 ${fd.credit?.length || 0}일` : "증시자금 못 받음");
errs.length && console.log(`::warning::실패 ${errs.join(" | ")}`);
