import {readFile} from "node:fs/promises";import {unseal} from "./scripts/collect-krx.mjs";
const s=await unseal(await readFile("t.enc","utf8"),process.env.KRX_PASS);const k=s.ix.KOSPI["코스피"];
console.log("CHK days",s.days.length,s.days[0],s.days.at(-1),"ix",k.length,k[0][0],k.at(-1)[0],"oh",s.oh.KOSPI.length,"stk",s.stk.dt,Object.keys(s.stk.s).length,"vh",Math.max(...Object.values(s.vh).map(x=>x.length)),"off",s.off.length);
