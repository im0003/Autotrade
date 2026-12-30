// KRX 전 종목 일봉을 거래일마다 하루 한 파일(d/YYYYMMDD.bin)로 krx-hist 가지에 이어 붙임. 분기 파일(2022Q1~2026Q4, 12/29까지)은 고치지 않음
// 약관: 원문은 저장소·로그에 두지 않음 → AES-256-GCM으로 잠근 파일만. index.json에는 파일 이름·크기·날짜만. 빠진 날은 다음 실행이 채움
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { sealBin, get, rowsOf, WAIT } from "./collect-krx-hist.mjs";
export const FROM = "20261230";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), N = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return v !== "" && v != null && Number.isFinite(n) ? n : null; };
export function weekdays(from, now = Date.now()) { const k = new Date(now + 324e5), end = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - 864e5, o = []; for (let t = Date.UTC(+from.slice(0, 4), +from.slice(4, 6) - 1, +from.slice(6)); t <= end; t += 864e5) { const w = new Date(t).getUTCDay(); w && w !== 6 && o.push(new Date(t).toISOString().slice(0, 10).replace(/-/g, "")); } return o; }
const ixOf = (L, name) => { const x = L.find((q) => String(q.IDX_NM || "").trim() === name); return x ? [N(x.OPNPRC_IDX), N(x.HGPRC_IDX), N(x.LWPRC_IDX), N(x.CLSPRC_IDX), N(x.ACC_TRDVAL)] : null; };
export async function run({ dir, key, pass, now = Date.now(), q = [] }) {
  await mkdir(`${dir}/d`, { recursive: true });
  let ix = { v: 1, q: [], d: {}, off: [] }; try { ix = { ...ix, ...JSON.parse(await readFile(`${dir}/index.json`, "utf8")) }; } catch (e) { if (e.code !== "ENOENT") throw new Error("index.json을 읽지 못함 — 덮어쓰지 않고 멈춤"); }
  q.length && (ix.q = q); const all = weekdays(FROM, now), newest = all.at(-1), todo = all.filter((d) => !ix.d[d] && !ix.off.includes(d)); let got = 0, fail = null, off = 0;
  for (const d of todo) try {
    const a = await get("sto/stk_bydd_trd", d, key); await sleep(WAIT.gap); const b = await get("sto/ksq_bydd_trd", d, key); await sleep(WAIT.gap);
    if (!a.length && !b.length) { d < newest && (ix.off.push(d), off++); continue; }
    if (a.length < 500 || b.length < 800) throw new Error(`${d} 줄 수가 너무 적음(${a.length}·${b.length})`);
    const p = await get("idx/kospi_dd_trd", d, key); await sleep(WAIT.gap); const k = await get("idx/kosdaq_dd_trd", d, key), x = [ixOf(p, "코스피"), ixOf(k, "코스닥")]; if (!x[0]?.[3] || !x[1]?.[3]) throw new Error(`${d} 지수 없음`);
    const nm = {}, sect = {}, rows = [...rowsOf(a, "P", nm, sect), ...rowsOf(b, "Q", nm, sect)], o = await sealBin({ v: 1, d: { [d]: rows }, ix: { [d]: x }, nm, sect: { [d]: sect } }, pass);
    await writeFile(`${dir}/d/${d}.bin`, o); ix.d[d] = o.length, got++; console.log(`${d}: ${rows.length}줄 · ${Math.round(o.length / 1024)}KB`);
  } catch (e) { fail = e; break; }
  if (got || off || q.length) await writeFile(`${dir}/index.json`, JSON.stringify(ix));
  return { got, off, fail, newest };
}
if (process.argv[1]?.endsWith("collect-krx-day.mjs")) {
  const key = (process.env.KRX_API_KEY || "").trim(), pass = (process.env.KRX_PASS || "").trim(), dir = process.argv[2]; if (!key || !pass) { console.log("비밀값 없음"); process.exit(1); }
  const git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: ["ignore", "pipe", "pipe"] }).toString(); let q = [];
  try { JSON.parse(await readFile(`${dir}/index.json`, "utf8")).q.length || (q = 1); } catch { q = 1; }
  if (q === 1) q = git("ls-tree", "-l", "HEAD").split("\n").map((l) => l.match(/ (\d+)\t(\d{4}Q\d\.bin)$/)).filter(Boolean).map((m) => [m[2], +m[1]]);
  const r = await run({ dir, key, pass, q });
  if (git("status", "--porcelain").trim()) { git("add", "--sparse", "-A", "d", "index.json"); git("commit", "-q", "-m", `day ${r.newest}`); git("push", "-q", "origin", "HEAD:krx-hist"); }
  console.log(`받은 날 ${r.got} · 쉬는 날 ${r.off}${r.got ? "" : " · 새 자료 없음"}`); if (r.fail) { console.log("멈춤:", r.fail.message); process.exit(1); }
}
