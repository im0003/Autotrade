import {readFile} from "node:fs/promises";import {unseal} from "./scripts/collect-krx.mjs";
const s=await unseal(await readFile("t.enc","utf8"),process.env.KRX_PASS);const a=s.vh["005930"];
console.log("CHK days",s.days.length,"sd",s.sd?.length,s.sd?.at(-1),"stk",s.stk.dt,Object.keys(s.stk.s).length,"vh",a.length,a[0].length,"모두 등락률",Object.values(s.vh).every(h=>h.every(x=>x.length===3)));
