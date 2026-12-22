// KRX Open API 공식 자료 → krx.enc (AES-256-GCM으로 잠금). KRX 약관: 받은 자료를 제3자에게 제공 금지 → 공개 저장소에 원문을 두지 않음.
// 비밀값: KRX_API_KEY(인증키), KRX_PASS(앱에서 만든 암호). 로그에는 값을 찍지 않음(날짜·줄 수만).
import { readFile, writeFile } from "node:fs/promises";
import { webcrypto as wc } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
const OUT = process.argv[2] || "krx.enc", KEY = (process.env.KRX_API_KEY || "").trim(), PASS = (process.env.KRX_PASS || "").trim();
const KEEP_IX = 60, KEEP_OH = 250, KEEP_V = 21, MAIN = { KOSPI: "코스피", KOSDAQ: "코스닥" };
const N = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return v !== "" && v != null && Number.isFinite(n) ? n : null; };
const ek = async (p) => wc.subtle.importKey("raw", await wc.subtle.digest("SHA-256", new TextEncoder().encode(p)), "AES-GCM", false, ["encrypt", "decrypt"]);
export async function seal(o, p) {
  const iv = wc.getRandomValues(new Uint8Array(12)), ct = await wc.subtle.encrypt({ name: "AES-GCM", iv }, await ek(p), gzipSync(JSON.stringify(o), { level: 9 }));
  return JSON.stringify({ v: 1, iv: Buffer.from(iv).toString("base64"), d: Buffer.from(ct).toString("base64") });
}
export async function unseal(t, p) {
  const j = JSON.parse(t);
  return JSON.parse(gunzipSync(Buffer.from(await wc.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(j.iv, "base64") }, await ek(p), Buffer.from(j.d, "base64")))).toString());
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(path, d) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`https://data-dbg.krx.co.kr/svc/apis/${path}?basDd=${d}`, { headers: { AUTH_KEY: KEY }, signal: AbortSignal.timeout(30000) });
      if (r.status === 401) throw Object.assign(new Error(`${path} 권한 없음(401)`), { fatal: true });
      // 403은 승인된 API에서도 짧은 시간에 많이 부르면 가끔 나옴(12/22 첫 실행) → 오래 쉬고 다시
      if (r.status === 403) { const b = (await r.text().catch(() => "")).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 120); throw Object.assign(new Error(`${path} 거절(403) ${b}`), { slow: true }); }
      if (!r.ok) throw new Error(`${path} HTTP ${r.status}`);
      const j = await r.json();
      if (!Array.isArray(j.OutBlock_1)) throw new Error(`${path} 형식 다름`);
      return j.OutBlock_1;
    } catch (e) { if (e.fatal || i >= 3) throw e; e.slow && console.log(d, e.message, "— 쉬고 다시"); await sleep((e.slow ? 15000 : 1500) * (i + 1)); }
  }
}
export function mergeIdx(st, d, rows) {
  for (const [mk, L] of Object.entries(rows)) for (const x of L) {
    const nm = String(x.IDX_NM || "").trim(), c = N(x.CLSPRC_IDX);
    if (!nm || !c) continue;
    const a = st.ix[mk][nm] || (st.ix[mk][nm] = []);
    a.push([d, c, N(x.FLUC_RT), Math.round((N(x.ACC_TRDVAL) || 0) / 1e8)]), a.sort((p, q) => p[0] < q[0] ? -1 : 1), a.length > KEEP_IX && a.splice(0, a.length - KEEP_IX);
    if (nm === MAIN[mk]) { const o = st.oh[mk]; o.push([d, N(x.OPNPRC_IDX), N(x.HGPRC_IDX), N(x.LWPRC_IDX), c]), o.sort((p, q) => p[0] < q[0] ? -1 : 1), o.length > KEEP_OH && o.splice(0, o.length - KEEP_OH); }
  }
}
export function mergeStk(st, d, rows, last) {
  const s = {};
  for (const [mk, L] of Object.entries(rows)) for (const x of L) {
    const c = String(x.ISU_CD || ""), v = Math.round((N(x.ACC_TRDVAL) || 0) / 1e8 * 10) / 10;
    if (!c) continue;
    const h = st.vh[c] || (st.vh[c] = []);
    h.some((q) => q[0] === d) || h.push([d, v, N(x.FLUC_RT)]), h.sort((p, q) => p[0] < q[0] ? -1 : 1), h.length > KEEP_V && h.splice(0, h.length - KEEP_V);
    last && (s[c] = [x.ISU_NM, mk === "KOSPI" ? "P" : "Q", N(x.TDD_OPNPRC), N(x.TDD_HGPRC), N(x.TDD_LWPRC), N(x.TDD_CLSPRC), N(x.FLUC_RT), v, Math.round((N(x.MKTCAP) || 0) / 1e8), /관리|환기|SPAC|스팩/.test(x.SECT_TP_NM || "") ? String(x.SECT_TP_NM) : ""]);
  }
  if (last) { st.stk = { dt: d, s }; for (const c of Object.keys(st.vh)) s[c] || delete st.vh[c]; }
}
// 한국 시각 어제까지의 평일(최신 먼저)
export function weekdays(n, now = Date.now()) {
  const out = [], k = new Date(now + 324e5); let t = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - 864e5;
  for (; out.length < n; t -= 864e5) { const w = new Date(t).getUTCDay(); w && w !== 6 && out.push(new Date(t).toISOString().slice(0, 10).replace(/-/g, "")); }
  return out;
}
async function main() {
  if (!KEY || !PASS) { console.log(`비밀값 없음: ${[!KEY && "KRX_API_KEY", !PASS && "KRX_PASS"].filter(Boolean).join(", ")} — 건너뜀`); return; }
  let st = null;
  try { st = await unseal(await readFile(OUT, "utf8"), PASS); } catch (e) { console.log("이전 파일 없음/암호 바뀜 — 처음부터 받음"); }
  st = st?.v === 1 ? st : { v: 1, at: 0, days: [], off: [], ix: { KOSPI: {}, KOSDAQ: {} }, oh: { KOSPI: [], KOSDAQ: [] }, vh: {}, stk: null };
  const full = Number(process.env.KRX_DAYS) || KEEP_OH, had = new Set([...st.days, ...st.off]), all = weekdays(full), todo = all.filter((d) => !had.has(d)), lastDays = new Set(all.slice(0, KEEP_V + 3));
  let got = 0, fail = null;
  // 최신 날짜부터. 중간에 막혀도 받은 데까지 저장하고 다음 실행이 이어서 받음
  try { for (const d of todo) {
    const p = await get("idx/kospi_dd_trd", d), q = await get("idx/kosdaq_dd_trd", d);
    if (!p.length || !q.length) { d < all[1] && st.off.push(d); console.log(d, "자료 없음"); continue; }
    mergeIdx(st, d, { KOSPI: p, KOSDAQ: q });
    st.days.push(d), got++; await sleep(250);
  } } catch (e) { fail = e; console.log("중단:", e.message); }
  st.days.sort(), st.days.splice(0, Math.max(0, st.days.length - KEEP_OH - 10)), st.off.sort(), st.off.splice(0, Math.max(0, st.off.length - 60));
  // Z434 테마 흐름용: 종목별 등락률이 없던 예전 자료면 최근 날짜의 종목 자료만 다시 받음(st.sd = 등락률까지 받은 날)
  st.sd || (st.sd = [], st.vh = {});
  if (!fail) try { for (const d of [...lastDays].filter((d) => st.days.includes(d) && !st.sd.includes(d))) {
    const sp = await get("sto/stk_bydd_trd", d), sq = await get("sto/ksq_bydd_trd", d);
    if (!sp.length || !sq.length) continue;
    mergeStk(st, d, { KOSPI: sp, KOSDAQ: sq }, !st.stk || d >= st.stk.dt), st.sd.push(d), got++; await sleep(250);
  } } catch (e) { fail = e; console.log("중단:", e.message); }
  st.sd.sort(), st.sd.splice(0, Math.max(0, st.sd.length - 30));
  if (!got) { if (fail) throw fail; console.log("새 자료 없음", st.days.at(-1)); return; }
  st.at = Date.now();
  const t = await seal(st, PASS);
  await writeFile(OUT, t);
  console.log(`저장 ${got}일 추가 · 최신 ${st.days.at(-1)} · 지수 ${Object.keys(st.ix.KOSPI).length}+${Object.keys(st.ix.KOSDAQ).length} · 종목 ${Object.keys(st.stk?.s || {}).length} · ${Math.round(t.length / 1024)}KB`);
}
if (process.argv[1]?.endsWith("collect-krx.mjs")) await main();
