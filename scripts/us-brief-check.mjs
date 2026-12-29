// 아침 미국 브리핑(us-brief.json) 검사: node scripts/us-brief-check.mjs us-brief.json [us.json]
import fs from "node:fs"; import { pathToFileURL } from "node:url";
export function check(r, us = null) {
  const e = [], s = (v, n, w) => typeof v === "string" && v.trim() && v.length <= n || e.push(`${w}: 비었거나 ${n}자를 넘음`), a = (v, lo, hi, w) => Array.isArray(v) && v.length >= lo && v.length <= hi || (e.push(`${w}: ${lo}~${hi}개여야 함`), false), o = (v, n, w) => v == null || s(v, n, w);
  if (r?.v !== 1) e.push("v는 1"); if (!/^\d{4}-\d\d-\d\d$/.test(r?.date || "")) e.push("date 모양"); if (!(r?.at > 1.7e12)) e.push("at(ms) 없음"); if (!/^\d{8}$/.test(r?.sess || "")) e.push("sess(YYYYMMDD) 없음");
  s(r?.line, 150, "line"); o(r?.gap, 110, "gap"); o(r?.caution, 110, "caution");
  if (a(r?.themes, 0, 3, "themes")) r.themes.forEach((t, i) => { const w = `${i + 1}위 ${t.name}`; if (t.rank !== i + 1) e.push(w + ": rank 순서"); s(t.name, 24, w + " name"); Number.isFinite(t.avg) && Number.isFinite(t.rel) || e.push(w + ": avg·rel 숫자");
    if (a(t.us, 1, 3, w + " us")) t.us.forEach((x) => { s(x.n, 16, w + " 미국 종목"); /^[A-Z.]{1,6}$/.test(x.sym) && Number.isFinite(x.chg) || e.push(w + ": 미국 종목 " + x.sym); });
    s(t.why, 160, w + " why"); a(t.kr, 0, 4, w + " kr") && t.kr.forEach((x) => { s(x.t, 110, w + " 국내 소식"); x.u == null || /^https:\/\//.test(x.u) || e.push(w + ": 소식 주소"); });
    a(t.st, 0, 4, w + " st") && t.st.forEach((x) => { /^[0-9A-Z]{6}$/.test(x.c) || e.push(w + ": 종목코드 " + x.c); s(x.n, 20, w + " 종목 이름"); s(x.p, 70, w + " 종목 위치"); }); s(t.chk, 110, w + " chk");
    const u = us?.themes?.find((x) => x.name === t.name); if (u && Math.abs(u.avg - t.avg) > 0.02) e.push(`${w}: avg가 us.json(${u.avg})과 다름`); });
  a(r?.unsure, 0, 4, "unsure") && r.unsure.forEach((x) => s(x, 110, "unsure")); a(r?.src, 0, 8, "src") && r.src.forEach((x) => { s(x.t, 100, "출처"); /^https:\/\//.test(x.u) || e.push("출처 주소"); });
  if (us?.session && r?.sess !== String(us.session)) e.push(`sess가 us.json(${us.session})과 다름`);
  const j = JSON.stringify(r); if (j.length > 16000) e.push("너무 큼"); if (/(appkey|secret|token|password|계좌|gh[pous]_|sk-)/i.test(j) || /\b\d{8}-?\d{2}\b/.test(j.replace(/https:[^"]+/g, ""))) e.push("비밀값이나 계좌번호처럼 보이는 것이 있음");
  return e;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const J = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } }, r = J(process.argv[2]), e = r ? check(r, process.argv[3] ? J(process.argv[3]) : null) : ["파일을 읽지 못함"]; console.log(e.length ? "문제 " + e.length + "\n" + e.join("\n") : "통과"); process.exit(e.length ? 1 : 0); }
