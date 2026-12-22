import {readFile} from "node:fs/promises";import {unseal} from "./scripts/collect-krx.mjs";
const s=await unseal(await readFile("t.enc","utf8"),process.env.KRX_PASS);
for(const m of ["KOSPI","KOSDAQ"])console.log("NM",m,Object.entries(s.ix[m]).map(([k,v])=>k+":"+v.length).join(" | "));
console.log("OH",s.oh.KOSPI.length,s.oh.KOSDAQ.length,"VH",Object.keys(s.vh).length,"dt",s.stk.dt,"off",s.off.join(","));
console.log("SECT",[...new Set(Object.values(s.stk.s).map(x=>x[9]))].join(","));
