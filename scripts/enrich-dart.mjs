// 공시 본문에서 숫자 뽑기 — archive-news.mjs 다음에 실행. 보관함(최근 4일)의 공급계약·수주·자사주 공시에 det를 붙인다.
//  det = { amt: 계약(취득)금액 원, pct: 최근 매출액 대비 %, cp: 계약상대, from, to: 계약기간, err? }
//  - DART 공개 뷰어(dart.fss.or.kr)에서 본문 HTML을 읽음(키 불필요). 실행마다 최대 MAX건, 실패는 2번까지만 다시 시도.
//  - 기사 본문은 저장하지 않음(공개 저장소). 공시에서 뽑은 숫자만 남김.
//  - 사용: node scripts/enrich-dart.mjs [archive 폴더]
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
const dir = process.argv[2] || "archive", MAX = 15, V = 3;   // V: 뽑기 방식 판 — 바뀌면 전에 실패한 것도 다시 시도
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";
const WANT = /단일판매.?공급계약|공급계약체결|수주|자기주식.?취득|신규시설투자|유형자산.?취득/;
const kst = (ms) => new Date(ms + 9 * 36e5).toISOString().slice(0, 10).replace(/-/g, "");
const num = (s) => { const n = Number(String(s || "").replace(/[^\d.\-]/g, "")); return Number.isFinite(n) && String(s || "").match(/\d/) ? n : null; };
async function text(url) {
  const r = await fetch(url, { headers: { "user-agent": UA, referer: "https://dart.fss.or.kr/" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = new Uint8Array(await r.arrayBuffer()), head = new TextDecoder("latin1").decode(buf.slice(0, 2000));
  const cs = /charset=["']?([\w-]+)/i.exec(r.headers.get("content-type") || "")?.[1] || /charset=["']?([\w-]+)/i.exec(head)?.[1] || "utf-8";
  try { return new TextDecoder(cs).decode(buf); } catch { return new TextDecoder("utf-8").decode(buf); }
}
export const plain = (h) => h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
export function extract(t) {
  const d = {};
  const amt = /(계약금액|취득예정금액|투자금액|확정계약금액)[^\d]{0,40}([\d,]{5,})/.exec(t);
  amt && (d.amt = num(amt[2]));
  const pct = /(매출액\s*대비|자기자본\s*대비|자산총액\s*대비)\s*\(?\s*%?\s*\)?[^\d\-]{0,12}([\d.]+)/.exec(t);
  pct && (d.pct = num(pct[2]), d.pctOf = pct[1].replace(/\s/g, ""));
  const cp = /계약\s*상대(?:방)?\s*(?:명)?\s*[:：]?\s*([^\s].{1,40}?)\s+(?:-|최근|회사와의|주요사업|사업장|계약|$)/.exec(t);
  cp && (d.cp = cp[1].trim().slice(0, 40));
  const per = /시작일\s*[:：]?\s*(\d{4}[-.]\d{2}[-.]\d{2})[\s\S]{0,40}?종료일\s*[:：]?\s*(\d{4}[-.]\d{2}[-.]\d{2})/.exec(t);
  per && (d.from = per[1], d.to = per[2]);
  const what = /(판매|공급)계약\s*내용\s*[:：]?\s*([^\s].{1,50}?)\s+(?:\d+\.|-|계약|조건|확정|$)/.exec(t);
  what && (d.what = what[2].trim().slice(0, 50));
  return d;
}
// OpenDART 공시서류원본(document.xml, zip) — 공식 API, 키 사용. zip 안 XML을 모두 풀어 글자만 이어 붙임
export function unzipTexts(buf) {
  const out = [], b = Buffer.from(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 70000); i--) if (b.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("zip 아님: " + b.slice(0, 120).toString("utf8").replace(/\s+/g, " "));
  let p = b.readUInt32LE(eocd + 16);
  const n = b.readUInt16LE(eocd + 10);
  for (let k = 0; k < n; k++) {
    if (b.readUInt32LE(p) !== 0x02014b50) break;
    const meth = b.readUInt16LE(p + 10), csz = b.readUInt32LE(p + 20), fnl = b.readUInt16LE(p + 28), exl = b.readUInt16LE(p + 30), cml = b.readUInt16LE(p + 32), lho = b.readUInt32LE(p + 42);
    const lfn = b.readUInt16LE(lho + 26), lex = b.readUInt16LE(lho + 28), data = b.slice(lho + 30 + lfn + lex, lho + 30 + lfn + lex + csz);
    const raw = meth === 8 ? zlib.inflateRawSync(data) : data, head = raw.slice(0, 300).toString("latin1"), cs = /encoding=["']([\w-]+)/i.exec(head)?.[1] || "utf-8";
    try { out.push(new TextDecoder(cs).decode(raw)); } catch { out.push(raw.toString("utf8")); }
    p += 46 + fnl + exl + cml;
  }
  return out;
}
async function detailApi(rcept) {
  const key = process.env.DART_API_KEY;
  if (!key) throw new Error("DART_API_KEY 없음");
  const r = await fetch(`https://opendart.fss.or.kr/api/document.xml?crtfc_key=${key}&rcept_no=${rcept}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`API HTTP ${r.status}`);
  const texts = unzipTexts(await r.arrayBuffer());
  return extract(plain(texts.join(" ")));
}
async function detail(rcept) {
  try { const d = await detailApi(rcept); if (Object.keys(d).length) return d; } catch (e) { if (!globalThis.__apiErr) { globalThis.__apiErr = 1; console.log("[API] " + String(e.message).slice(0, 160)); } }
  const main = await text(`https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${rcept}`);
  const m = /viewDoc\(\s*'(\d+)'\s*,\s*'(\d+)'\s*,\s*'?([^',)]*)'?\s*,\s*'?([^',)]*)'?\s*,\s*'?([^',)]*)'?\s*,\s*'([^']*)'/.exec(main);
  let url;
  if (m) url = `https://dart.fss.or.kr/report/viewer.do?rcpNo=${m[1]}&dcmNo=${m[2]}&eleId=${m[3] || 0}&offset=${m[4] || 0}&length=${m[5] || 0}&dtd=${m[6]}`;
  else {
    const v = /(\/report\/viewer\.do\?[^"'\s<>]+)/.exec(main)?.[1], dc = /dcmNo['"]?\]?\s*[:=]\s*["']?(\d+)/.exec(main)?.[1];
    if (v) url = "https://dart.fss.or.kr" + v.replace(/&amp;/g, "&");
    else if (dc) url = `https://dart.fss.or.kr/report/viewer.do?rcpNo=${rcept}&dcmNo=${dc}&eleId=0&offset=0&length=0&dtd=dart3.xsd`;
    else { const d0 = extract(plain(main)); if (Object.keys(d0).length) return d0; if (!globalThis.__dbg) { globalThis.__dbg = 1; const i = main.search(/viewDoc|viewer|dcmNo|iframe|location/); console.log(`[진단] ${rcept} 길이 ${main.length}`); const seen = new Set(); for (const m2 of main.matchAll(/[\w\/.-]+\.(?:do|xml|htm|html)\??[^"'\s<>)]{0,120}/g)) { if (seen.size > 25) break; seen.has(m2[0]) || (seen.add(m2[0]), console.log("[진단] " + m2[0])); } for (const m2 of main.matchAll(/.{0,80}(?:rcpNo|dcm|eleId|offset)[^\n]{0,160}/g)) { console.log("[진단줄] " + m2[0].replace(/\s+/g, " ")); if (++globalThis.__dbg > 12) break; } } throw new Error("문서번호 못 찾음"); }
  }
  return extract(plain(await text(url)));
}
async function run() {
  let done = 0, ok = 0;
  for (const d of [0, 1, 2, 3].map((k) => kst(Date.now() - k * 864e5))) {   // 주말 낀 월요일에도 금요일 공시까지
    const f = path.join(dir, d + ".json");
    let cur; try { cur = JSON.parse(fs.readFileSync(f, "utf8")); } catch { continue; }
    let changed = false;
    for (const x of cur.items || []) {
      if (done >= MAX) break;
      if (x.kind !== "dart" || !x.rcept || !WANT.test(x.report || x.title || "")) continue;
      if (x.det && x.det.v === V && (!x.det.err || (x.det.tries || 0) >= 2)) continue;
      done++;
      try { const det = await detail(x.rcept); const tr = x.det?.v === V ? (x.det?.tries || 0) : 0; x.det = Object.keys(det).length ? { ...det, v: V } : { err: "숫자 없음", tries: tr + 1, v: V }; Object.keys(det).length && ok++; console.log(`${x.corp} ${x.report}: ${JSON.stringify(x.det)}`); }
      catch (e) { x.det = { err: String(e.message).slice(0, 60), tries: (x.det?.v === V ? (x.det?.tries || 0) : 0) + 1, v: V }; console.log(`${x.corp} 실패: ${x.det.err}`); }
      changed = true;
      await new Promise((r) => setTimeout(r, 400));
    }
    changed && fs.writeFileSync(f, JSON.stringify(cur));
  }
  console.log(`공시 본문 숫자: 시도 ${done} · 성공 ${ok}`);
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) run().catch((e) => { console.log("공시 본문 단계 실패(계속): " + e.message); });
