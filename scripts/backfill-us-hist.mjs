// 미국 테마 1년치 일별 기록(us-hist.json) — 통합 점수 과거 시험(pick-a3)용. 무료 야후 일봉(실패 시 Stooq).
//  sessions[i] = 미국 장 날짜(YYYYMMDD), sp[i] = S&P500 등락 %, themes[id] = { name, kr, avg[i] (구성 종목 평균 등락 %) }
//  - 사용: node scripts/backfill-us-hist.mjs [us-hist.json]
import fs from "node:fs";
import { US_THEMES, parseYahoo, parseStooq } from "./collect-us.mjs";
const out = process.argv[2] || "us-hist.json";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";
async function bars(sym) {
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=2y&interval=1d`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000) });
    if (r.ok) { const b = parseYahoo(await r.json()); if (b.length > 100) return b; }
  } catch { }
  if (sym.startsWith("^")) return [];
  try { const r = await fetch(`https://stooq.com/q/d/l/?s=${encodeURIComponent(sym.toLowerCase())}.us&i=d`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000) }); if (r.ok) return parseStooq(await r.text()); } catch { }
  return [];
}
const chgMap = (b) => { const m = new Map(); for (let i = 1; i < b.length; i++) b[i - 1].c > 0 && m.set(b[i].d, (b[i].c / b[i - 1].c - 1) * 100); return m; };
const sp = await bars("^GSPC");
if (sp.length < 200) { console.log(`S&P 일봉 ${sp.length}개뿐 — 중단`); process.exit(0); }
const spC = chgMap(sp), sessions = [...spC.keys()].slice(-400);
const syms = [...new Set(US_THEMES.flatMap((t) => t.syms))], C = new Map();
let ok = 0;
for (const s of syms) { const b = await bars(s); b.length > 50 && (C.set(s, chgMap(b)), ok++); await new Promise((r) => setTimeout(r, 120)); }
console.log(`S&P ${sp.length}일 · 종목 ${ok}/${syms.length}`);
const themes = {};
for (const t of US_THEMES) {
  themes[t.id] = { name: t.name, kr: t.kr, avg: sessions.map((d) => { const v = t.syms.map((s) => C.get(s)?.get(d)).filter((x) => Number.isFinite(x)); return v.length >= Math.min(2, t.syms.length) ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null; }) };
}
fs.writeFileSync(out, JSON.stringify({ at: Date.now(), note: "미국 테마 일별 평균 등락(%) — sessions는 미국 장 날짜. 한국 반영일은 그다음 한국 거래일.", sessions, sp: sessions.map((d) => +spC.get(d).toFixed(2)), themes }));
console.log(`저장: ${out} · 세션 ${sessions.length} (${sessions[0]}~${sessions.at(-1)}) · 테마 ${Object.keys(themes).length}`);
