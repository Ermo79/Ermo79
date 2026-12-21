// Diagnostic 019A: descriptive statistics from the archived Playtest 019 B games (raw-B.json). Reads data only; runs no games.
const path=require('path').resolve(__dirname,'../..')+'/';
for(const f of ['data.js','engine.js'])require(path+'js/'+f);
const CC=globalThis.CC;
const d=require(path+'experiments/playtest-019/raw-B.json');const G=d.games||d;
let LR=0,P=0,alive=0,zero=0,ex=0,head=0,wed=0,lv={0:0,1:0,2:0,3:0},cls={};
let sl=Object.keys(G[0].settlementsLog[0]||{});
let cityT=[],n=0;
for(const g of G){for(const p of g.players)P++;
 for(const l of g.lordsLog){const end=l.died!=null?l.died:g.rounds;LR+=Math.max(0,end-l.born);
  if(l.alive){alive++;const a=CC.archById(l.arch);const w=Object.keys(a.wedges).filter(k=>a.wedges[k]).length;wed+=w;
   const st=Object.values(l.stamps);const e=st.filter(v=>v>=3).length;ex+=e;head+=w-e;if(!st.some(v=>v>0))zero++;
   const m=Math.max(0,...st);lv[m]++;cls[a.cls]=cls[a.cls]||[0,0,0];cls[a.cls][0]++;cls[a.cls][1]+=e;cls[a.cls][2]+=w;}}
 for(const s of g.settlementsLog){if(s.cityAt!=null&&s.founded!=null){cityT.push(s.cityAt-s.founded)}}}
console.log('settlementsLog keys',sl.join(' '));
console.log('Lord-rounds per Cestor',(LR/P).toFixed(1),'living lords/Cestor',(alive/P).toFixed(2),'no stamp %',(100*zero/alive).toFixed(1));
console.log('max level dist %',Object.fromEntries(Object.entries(lv).map(([k,v])=>[k,(100*v/alive).toFixed(1)])));
console.log('Exemplars held/Cestor',(ex/P).toFixed(2),'possible/Cestor',(wed/P).toFixed(2),'headroom/Cestor',(head/P).toFixed(2));
for(const[k,v]of Object.entries(cls))console.log(k,'lords',v[0],'ex/lord',(v[1]/v[0]).toFixed(2),'wedges/lord',(v[2]/v[0]).toFixed(2));
if(cityT.length){cityT.sort((a,b)=>a-b);console.log('village->City rounds median',cityT[cityT.length>>1],'mean',(cityT.reduce((a,b)=>a+b)/cityT.length).toFixed(1),'n',cityT.length)}
const q=(a,p)=>a.slice().sort((x,y)=>x-y)[Math.floor(p*(a.length-1))];
let early=[],late=[],ch=[];
for(const g of G)for(const s of g.settlementsLog){if(s.cityAt==null||s.founded==null)continue;const t=s.cityAt-s.founded;(s.founded<g.rounds/2?early:late).push(t);if(s.charteredAt!=null)ch.push(s.charteredAt-s.founded);}
console.log('found->City first half: med',q(early,.5),'p75',q(early,.75),'n',early.length,'| second half: med',q(late,.5),'p75',q(late,.75),'n',late.length,'| found->charter med',q(ch,.5));
// exemplar completion times from scoreLog
let exT=[];for(const g of G)for(const e of (g.scoreLog||[]))if(e.t==='ex')exT.push(e.r/g.rounds);
console.log('Exemplar awards by game fraction: <1/3',(exT.filter(x=>x<1/3).length/exT.length*100).toFixed(1),'mid',(exT.filter(x=>x>=1/3&&x<2/3).length/exT.length*100).toFixed(1),'last',(exT.filter(x=>x>=2/3).length/exT.length*100).toFixed(1),'n',exT.length);
// winners: when did they reach 12 VP, and source of last 3 VP
let src={city:0,ex:0},wn=0;for(const g of G){if(g.winner==null)continue;const ev=(g.scoreLog||[]).filter(e=>e.o===g.winner&&e.t!=='loss');const last=ev.slice(-3);for(const e of last)src[e.t]=(src[e.t]||0)+1;wn++;}
console.log('winner last 3 VP sources',src,'games',wn);
// study slots count per institution
console.log('slots',G.length, CC.INSTS.map(i=>i.name).join(','));
