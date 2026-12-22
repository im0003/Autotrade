const K=(process.env.KRX_API_KEY||'').trim();console.log('key',K?'있음':'없음');if(!K)process.exit(0);
const P={'지수 코스피':'idx/kospi_dd_trd','지수 코스닥':'idx/kosdaq_dd_trd','지수 KRX':'idx/krx_dd_trd','유가증권 일별매매':'sto/stk_bydd_trd','코스닥 일별매매':'sto/ksq_bydd_trd','유가증권 기본정보':'sto/stk_isu_base_info','코스닥 기본정보':'sto/ksq_isu_base_info','선물':'drv/fut_bydd_trd','ETF':'etp/etf_bydd_trd'};
for(const [n,p] of Object.entries(P))for(const d of p.startsWith('idx/ko')?['20261222','20261221','20241223']:['20261221']){
 for(const h of ['https']){try{const r=await fetch(`${h}://data-dbg.krx.co.kr/svc/apis/${p}?basDd=${d}`,{headers:{AUTH_KEY:K},signal:AbortSignal.timeout(20000)});const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}const L=j?.OutBlock_1;
 console.log(n,d,r.status,Array.isArray(L)?`${L.length}줄 ${Object.keys(L[0]||{}).join(',')}`:t.replaceAll(K,'***').slice(0,160));
 if(Array.isArray(L)&&p.startsWith('idx/ko')){const x=L.find(x=>/^코스(피|닥)$/.test(x.IDX_NM));console.log('  ',JSON.stringify(x))}
 }catch(e){console.log(n,d,'ERR',String(e.cause?.code||e.message).slice(0,120))}}}
