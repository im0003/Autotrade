import {readFile} from "node:fs/promises";import {unseal} from "./scripts/collect-krx.mjs";
const s=(await unseal(await readFile("t.enc","utf8"),process.env.KRX_PASS)).stk.s,nz=x=>x.replace(/\s/g,"").toUpperCase(),seen=new Set();
for(const [c,n] of JSON.parse(await readFile("ta.json","utf8"))){if(seen.has(c))continue;seen.add(c);const r=s[c];if(!r||nz(r[0])!==nz(n))console.log("DIFF",c,n,"=>",r?r[0]:"없음", r?"":Object.entries(s).filter(([,x])=>nz(x[0])===nz(n)).map(x=>x[0]).join())}
console.log("DIFF total",seen.size);
