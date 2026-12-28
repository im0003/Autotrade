// 이슈(테마) 기사 분석 핵심 — 수집기(issues.mjs)와 연구가 같은 식을 씀. 제목만 사용(본문 저장 안 함)
export const RE = {
  rare: /희토류|영구 ?자석|(?:대중|중국|반도체|칩).{0,14}수출 ?통제|수출 ?통제(?:법|.{0,10}중국)|핵심 ?광물/,
  gene: /유전체|유전자 ?(?:분석|검사|치료)|정밀 ?(?:의료|진단)|액체 ?생검|NGS|암 ?백신|체외 ?진단|진단(?:주|株|키트)/,
  bioeq: /바이오 ?장비|오가노이드|동물 ?실험|세포 ?분석/, drug: /신약|기술 ?수출|비만 ?(?:치료|약)|ADC|임상 ?[123]상|FDA|바이오시밀러|CDMO|제약·?바이오|바이오(?:주|株)/,
  quantum: /양자/, security: /사이버 ?보안|정보 ?보안|보안(?:주|株| ?관련)|해킹|랜섬웨어|개인정보 ?유출|제로 ?트러스트/,
  software: /AI ?에이전트|에이전틱|생성형 ?AI|소버린 ?AI|AI ?소프트웨어|소프트웨어(?:주|株)|LLM|AI ?플랫폼/, robot: /휴머노이드|로봇|피지컬 ?AI/,
  defense: /방산|방위산업|K-?무기|미사일|전투기|자주포|천궁|무기 ?수출/, space: /우주(?!소녀)|인공위성|위성|발사체|누리호|스페이스X/,
  nuke: /원전|원자력|SMR|소형모듈원자로/, grid: /변압기|전력기기|전선(?:주|株)|데이터센터|ESS|전력망|액침 ?냉각/, optical: /광통신|광모듈|트랜시버|CPO|통신장비|광섬유/,
  memory: /HBM|D램|DRAM|낸드|메모리/, chipeq: /반도체 ?(?:장비|소재|소부장)|전공정|후공정|패키징|유리기판|테스트 ?소켓/, aichip: /AI ?반도체|NPU|팹리스|디자인하우스|온디바이스/,
  battery: /2차 ?전지|이차전지|배터리|양극재|음극재|리튬|전고체/, autodrive: /자율주행|로보택시|FSD|라이다|ADAS|전장(?:주|株)/, auto: /자동차(?:주|株| ?관세| ?수출)|완성차|현대차(?!증권)|기아(?=[ ,·…])/,
  crypto: /가상자산|비트코인|코인(?:주|株)|스테이블 ?코인|토큰증권|STO|암호화폐|두나무|빗썸/, payment: /핀테크|전자결제|간편결제|지역화폐|결제(?:주|株)/,
  oil: /국제 ?유가|유가(?=[ ,·…가는])|원유|WTI|호르무즈|천연가스|시추|대왕고래|OPEC/, ship: /조선(?:주|株|업| ?3사)|LNG선|선박 ?수주|K-?조선|마스가|MASGA|군함/, shipping: /해운|운임|컨테이너선|SCFI|벌크선/,
  airline: /(?<!공)항공(?:주|株|사(?!진))|여객 ?수요|대한항공|LCC/, steel: /철강|강관|열연|제철/, metals: /구리|비철|아연|니켈|알루미늄/, solar: /태양광|신재생|폴리실리콘/,
  build: /건설(?:주|株|업)|재건|종전|해외 ?건설|네옴/, beauty: /화장품|K-?뷰티/, content: /엔터(?:주|株)|K-?팝|드라마|웹툰|한한령|콘텐츠(?:주|株)/, game: /게임(?:주|株)|신작 ?게임/,
  bank: /은행(?:주|株)|금융지주|밸류업|배당 ?분리과세/, broker: /증권(?:주|株)|거래대금 ?(?:급증|최대)|자사주 ?소각 ?의무/, casino: /카지노|면세|중국 ?단체|무비자|여행(?:주|株)/, medtech: /의료기기|미용 ?(?:기기|의료)|톡신|필러/, apple: /애플(?!라이드|망고)|아이폰|폴더블/
};
// 기사 성격. 앞에 있는 것이 먼저
export const KIND = [
  ["재탕", /특징주|급등락|상한가|하한가|신고가|마감 ?시황|시황|장중수급|상승주|하락주|핫종목|급등(?!.{0,6}(?:우려|전망))|급락|(?:주|株)(?:가|는|도)? ?(?:강세|약세|들썩|훨훨|질주|불기둥|껑충)|관련주 ?(?:TOP|총|정리)|총 ?정리|주가(?=[ ,])|순매수|52주|테마 ?상승세/],
  ["일정·법안", /발효|시행|서명|표결|통과|의결|청문|국무회의|D-\d+|앞두고|예정|이달 ?말|다음 ?(?:주|달)|내년 ?\d+월|\d+일부터|심사|개최|CES|정상회담/],
  ["정책·규제", /정부|대통령|장관|정책|법안|법$|규제|관세|제재|수출 ?통제|수출 ?(?:금지|제한)|보조금|예산|국책|로드맵|금융위|산업부|과기정통부|중국 ?정부|상무부|백악관|트럼프|의회/],
  ["사건·지정학", /전쟁|공습|공격|봉쇄|보복|반격|맞불|갈등|충돌|파업|사고|화재|폭발|유출|해킹|휴전|종전|긴장/],
  ["수주·계약", /수주|공급 ?계약|납품|독점 ?공급|계약 ?체결|우선협상/], ["임상·허가", /임상|FDA|허가|승인|품목|패스트트랙|기술 ?(?:수출|이전)/],
  ["큰손·투자", /투자(?! ?주의)|인수|합병|지분|M&A|매각|설비|증설|착공|공장/], ["기술·제품", /공개|출시|개발|양산|상용화|신제품|특허|세계 ?최초|국내 ?최초|협약|MOU|맞손|협력/],
  ["실적·전망", /실적|영업익|영업이익|매출|흑자|적자|목표주가|전망|수요|가격 ?(?:인상|상승)|호황|최대/]
];
export const UP = /강세|급등|상승|상한가|껑충|반등|돌파|뛰|치솟|신고가|훈풍|최대|최고|기대|호재|상향|랠리|수주|승인|체결|성공|확대|양산|수혜|흑자|통과|지원|육성|투자 ?유치|들썩|질주|1위/;
export const DN = /약세|급락|하락|하한가|뚝|밀려|내림|신저가|우려|악재|하향|지연|이연|쇼크|부진|울상|주춤|반납|발목|실패|중단|취소|철회|무산|적자|경고|과징금|횡령|휴전|털썩|찬물/;
// 오르는 이유가 거꾸로인 이슈: 갈등이 커지면 오름
export const FLIP = { rare: [/보복|맞불|맞대응|반격|단호|발효|무기화|수출 ?(?:금지|제한|중단|통제)|봉쇄|갈등|서명(?! ?(?:않|안|거부))/, /휴전|유예|완화|합의|거부권|서명 ?(?:않|안)|해제/], defense: [/전쟁|공습|공격|긴장|수출|수주|증액|갈등/, /휴전|종전|합의|평화/], oil: [/봉쇄|공습|급등|감산|긴장|상승/, /휴전|합의|증산|하락|급락|재개/], build: [/종전|휴전|재건|합의|수주/, /무산|결렬|부실|미분양/], security: [/해킹|유출|랜섬웨어|의무화|강화|지원|급등|강세/, /약세|급락|하락/] };
const TAIL = /\s*[-–|]\s*([^-–|]{1,30})$/;
export const outlet = (t, src = "") => { const m = TAIL.exec(t); return /구글뉴스/.test(src) && m ? m[1].trim() : src.replace(/ .*/, "") || (m ? m[1].trim() : ""); };
export const clean = (t) => String(t || "").replace(TAIL, "").replace(/^(?:\s*\[[^\]]{1,22}\]\s*)+/, "").replace(/\s+/g, " ").trim();
const toks = (t) => new Set(clean(t).replace(/[^가-힣A-Za-z0-9 ]/g, " ").split(/\s+/).map((w) => /^[가-힣]{3,}$/.test(w) ? w.slice(0, 3) : w).filter((w) => w.length >= 2));
export const sim = (a, b) => { let n = 0; for (const x of a) b.has(x) && n++; return n / Math.max(1, Math.min(a.size, b.size)); };
export const kindOf = (t) => KIND.find(([, re]) => re.test(t))?.[0] || "기타";
export const causeOf = (t) => KIND.slice(1).find(([, re]) => re.test(t))?.[0] || "기타";
export function toneOf(id, t) { const F = FLIP[id], u = (F ? F[0] : UP).test(t), d = (F ? F[1] : DN).test(t); if (u !== d) return u ? 1 : -1; if (F && !u) { const a = UP.test(t), b = DN.test(t); return a === b ? 0 : a ? 1 : -1; } return 0; }
const BAD = /TOP ?\d|티스토리|Naver Blog|네이버 ?(?:프리미엄|블로그|카페)|Dosya|부고|인사\]|운세|칼럼|사설|기자수첩|\[표\]|52주 신고가 종목/;
/** 하루치 기사 → 이슈별 요약. items: [{title, src, ts, kind, lang}] */
export function daySummary(items, ids = Object.keys(RE)) {
  const out = {};
  const L = items.filter((p) => p.kind === "news" && p.lang !== "en" && p.title && !BAD.test(p.title)).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  for (const id of ids) {
    const groups = [];
    for (const p of L) {
      if (!RE[id].test(p.title)) continue;
      const k = toks(p.title); let g = groups.find((x) => sim(x.k, k) >= .6);
      g || groups.push(g = { k, t: clean(p.title), ts: p.ts || 0, o: new Set(), link: p.link || "" });
      g.o.add(outlet(p.title, p.src));
    }
    if (!groups.length) continue;
    const s = { n: groups.length, o: new Set(groups.flatMap((g) => [...g.o])).size, up: 0, dn: 0, cause: 0, recap: 0, plan: 0, kinds: {}, g: [] };
    for (const g of groups) { const kd = kindOf(g.t), tn = toneOf(id, g.t); kd === "재탕" ? s.recap++ : (s.cause++, s.kinds[kd] = (s.kinds[kd] || 0) + 1); kd === "일정·법안" && s.plan++; tn > 0 && s.up++; tn < 0 && s.dn++; s.g.push({ t: g.t, ts: g.ts, o: g.o.size, kind: kd, tone: tn, link: g.link }); }
    out[id] = s;
  }
  return out;
}
export const kst = (ms) => new Date(ms + 324e5);
export const ymd = (ms) => kst(ms).toISOString().slice(0, 10).replace(/-/g, "");
/** 기사 시각 → 어느 거래일 몫인지(15:30 뒤·쉬는 날 기사는 다음 거래일). days: 거래일 오름차순 */
export function dayOf(ts, days) { const k = kst(ts), d = ymd(ts), m = k.getUTCHours() * 60 + k.getUTCMinutes(); let i = days.findIndex((x) => x >= d); if (i < 0) return null; if (days[i] === d && m >= 930) i++; return days[i] || null; }
