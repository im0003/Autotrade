// KRX 전 종목 일봉(2022~, 없어진 종목 포함)과 시장 지수를 분기별 잠근 파일(hist/YYYYQn.bin)로 저장. 가설 검증용(12/30 사용자 승인).
// 약관: 제3자 제공 금지 → 원문은 저장소·로그에 두지 않음. 로그에는 날짜 수·줄 수 같은 합계만. AES-256-GCM(SHA-256(KRX_PASS)) + gzip
// 새 분기부터 옛 분기로. 한 분기를 다 받을 때마다 저장하고 올림. 막히면 거기서 멈추고 다음 실행이 이어서 받음
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { webcrypto as wc } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
const N = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return v !== "" && v != null && v !== "-" && Number.isFinite(n) ? n : null; };
const ek = async (p) => wc.subtle.importKey("raw", await wc.subtle.digest("SHA-256", new TextEncoder().encode(p)), "AES-GCM", false, ["encrypt", "decrypt"]);
export async function sealBin(o, p) { const iv = wc.getRandomValues(new Uint8Array(12)); return Buffer.concat([Buffer.from("KH1"), iv, Buffer.from(await wc.subtle.encrypt({ name: "AES-GCM", iv }, await ek(p), gzipSync(JSON.stringify(o), { level: 9 })))]); }
export async function openBin(b, p) { if (b.subarray(0, 3).toString() !== "KH1") throw new Error("형식 다름"); return JSON.parse(gunzipSync(Buffer.from(await wc.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(3, 15) }, await ek(p), b.subarray(15)))).toString()); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const WAIT = { gap: 350, slow: 20000, err: 2000 };
export async function get(path, d, key) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`https://data-dbg.krx.co.kr/svc/apis/${path}?basDd=${d}`, { headers: { AUTH_KEY: key }, signal: AbortSignal.timeout(40000) });
      if (r.status === 401) throw Object.assign(new Error(`${path} 권한 없음(401)`), { fatal: true });
      if (r.status === 403 || r.status === 429) throw Object.assign(new Error(`${path} 거절(${r.status})`), { slow: true });
      if (!r.ok) throw new Error(`${path} HTTP ${r.status}`);
      const j = await r.json(); if (!Array.isArray(j.OutBlock_1)) throw new Error(`${path} 형식 다름`);
      return j.OutBlock_1;
    } catch (e) { if (e.fatal || i >= 4) throw e; e.slow && console.log(d, e.message, "— 쉬고 다시"); await sleep((e.slow ? WAIT.slow : WAIT.err) * (i + 1)); }
  }
}
// 한 줄: 코드 · 시장(P/Q) · 시 · 고 · 저 · 종 · 등락률(권리락 등을 반영한 기준값 대비) · 거래량 · 거래대금(원) · 시가총액(원) · 상장주식수
export const rowsOf = (L, mk, nm, sect) => L.map((x) => { const c = String(x.ISU_CD || ""); if (!c) return null; nm[c] = x.ISU_NM; const s = String(x.SECT_TP_NM || ""); /관리|환기|SPAC|스팩/.test(s) && (sect[c] = s); return [c, mk, N(x.TDD_OPNPRC), N(x.TDD_HGPRC), N(x.TDD_LWPRC), N(x.TDD_CLSPRC), N(x.FLUC_RT), N(x.ACC_TRDVOL), N(x.ACC_TRDVAL), N(x.MKTCAP), N(x.LIST_SHRS)]; }).filter(Boolean);
const ixOf = (L, name) => { const x = L.find((q) => String(q.IDX_NM || "").trim() === name); return x ? [N(x.OPNPRC_IDX), N(x.HGPRC_IDX), N(x.LWPRC_IDX), N(x.CLSPRC_IDX), N(x.ACC_TRDVAL)] : null; };
export const qOf = (d) => `${d.slice(0, 4)}Q${Math.floor((Number(d.slice(4, 6)) - 1) / 3) + 1}`;
export function plan(from, now = Date.now()) { // 분기 → 평일 목록. 어제(한국)까지
  const k = new Date(now + 324e5), end = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - 864e5, Q = {};
  for (let t = Date.UTC(+from.slice(0, 4), +from.slice(4, 6) - 1, +from.slice(6)); t <= end; t += 864e5) { const w = new Date(t).getUTCDay(); if (!w || w === 6) continue; const d = new Date(t).toISOString().slice(0, 10).replace(/-/g, ""); (Q[qOf(d)] ||= []).push(d); }
  return Object.entries(Q).sort((a, b) => a[0] < b[0] ? 1 : -1);
}
export async function run({ dir, from, key, pass, push = () => { }, budgetMs = 5 * 36e5, now = Date.now() }) {
  await mkdir(dir, { recursive: true });
  const t0 = Date.now(); let days = 0, fail = null; const P = plan(from, now), newest = P[0]?.[1].at(-1);
  for (const [q, ds] of P) {
    const f = `${dir}/${q}.bin`; let st = null;
    try { st = await openBin(await readFile(f), pass); } catch (e) { if (e.code !== "ENOENT") throw new Error(`${q} 파일을 열지 못함 — 덮어쓰지 않고 멈춤`); }
    st ||= { v: 1, q, d: {}, ix: {}, off: [], nm: {}, sect: {} };
    const todo = ds.filter((d) => !st.d[d] && !st.off.includes(d)); let got = 0;
    if (!todo.length) continue;
    try {
      for (const d of todo) {
        if (Date.now() - t0 > budgetMs) throw new Error("시간 한도 — 다음 실행에서 이어 받음");
        const a = await get("sto/stk_bydd_trd", d, key); await sleep(WAIT.gap);
        const b = await get("sto/ksq_bydd_trd", d, key); await sleep(WAIT.gap);
        if (!a.length && !b.length) { d < newest && (st.off.push(d), got++); continue; }
        if (a.length < 500 || b.length < 800) throw new Error(`${d} 줄 수가 너무 적음(${a.length}·${b.length})`);
        const p = await get("idx/kospi_dd_trd", d, key); await sleep(WAIT.gap);
        const k = await get("idx/kosdaq_dd_trd", d, key); await sleep(WAIT.gap);
        const x = [ixOf(p, "코스피"), ixOf(k, "코스닥")]; if (!x[0]?.[3] || !x[1]?.[3]) throw new Error(`${d} 지수 없음`);
        const nm = {}, sect = {}; st.d[d] = [...rowsOf(a, "P", nm, sect), ...rowsOf(b, "Q", nm, sect)], st.ix[d] = x, Object.assign(st.nm, nm), st.sect[d] = sect, got++, days++;
      }
    } catch (e) { fail = e; }
    if (got) { const o = await sealBin(st, pass); await writeFile(f, o); const n = Object.values(st.d).reduce((s, r) => s + r.length, 0); console.log(`${q}: ${Object.keys(st.d).length}거래일 · ${n}줄 · 쉬는 날 ${st.off.length} · ${(o.length / 1048576).toFixed(1)}MB${fail ? " (일부)" : ""}`); await push(q); }
    if (fail) break;
  }
  return { days, fail };
}
// 받은 것 점검: 합계만 찍음
export async function audit(dir, pass, qs) {
  const last = new Map(), first = new Map(); let nd = 0, rows = 0, bad = 0, ca = 0, prev = new Map(), allDays = [];
  for (const q of [...qs].sort()) {
    let st; try { st = await openBin(await readFile(`${dir}/${q}.bin`), pass); } catch { console.log(`${q} 없음`); continue; }
    for (const d of Object.keys(st.d).sort()) { nd++, allDays.push(d); for (const [c, , o, h, l, cl, f] of st.d[d]) { rows++; first.has(c) || first.set(c, d); last.set(c, d); if (!(cl > 0) || o > 0 && !(h >= Math.max(o, cl) && l <= Math.min(o, cl))) bad++; const p = prev.get(c); if (p > 0 && f != null && Math.abs((cl / p - 1) * 100 - f) > .5) ca++; prev.set(c, cl); } }
  }
  const e = allDays.at(-1), gone = [...last.values()].filter((d) => d < e).length;
  console.log(`점검: ${nd}거래일(${allDays[0]}~${e}) · ${rows}줄 · 종목 ${last.size} · 지금은 없는 종목 ${gone} · 값이 이상한 줄 ${bad} · 액면분할·권리락 등 기준값이 바뀐 날 ${ca}`);
}
if (process.argv[1]?.endsWith("collect-krx-hist.mjs")) {
  const key = (process.env.KRX_API_KEY || "").trim(), pass = (process.env.KRX_PASS || "").trim(), dir = process.argv[2], from = process.env.KRX_FROM || "20220103";
  if (!key || !pass) { console.log("비밀값 없음"); process.exit(1); }
  const git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "pipe" });
  const push = (q) => { git("add", "-A"); git("commit", "-q", "-m", `hist ${q}`); for (let i = 0; ; i++) try { git("push", "-q", "origin", "HEAD:krx-hist"); break; } catch (e) { if (i >= 4) throw new Error("올리기 실패"); execFileSync("sleep", [String(5 * (i + 1))]); } };
  const r = await run({ dir, from, key, pass, push });
  await audit(dir, pass, plan(from).map((x) => x[0]));
  console.log(`이번에 받은 날 ${r.days}`); if (r.fail) { console.log("멈춤:", r.fail.message); process.exit(1); }
}
