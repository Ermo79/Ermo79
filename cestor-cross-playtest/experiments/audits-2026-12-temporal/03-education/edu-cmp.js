const m=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:NaN, sd=a=>{const u=m(a);return Math.sqrt(a.reduce((s,x)=>s+(x-u)**2,0)/(a.length-1))};
const P=require('path').join(__dirname,'../../playtest-007/')+'/';
const K=['observe','edushift','fulldur+sick','edushift+fulldur+sick'];
for (const c of [1,2]) {
  const raw=require(P+(c===1?'raw-A1.json':'raw-B1.json')).games; const D={}; for(const k of K) D[k]=require(`${__dirname}/results/edu-${k}-c${c}.json`).res;
  const same=raw.filter((r,i)=>r.rounds===D.observe[i].rounds&&r.winner===D.observe[i].winner&&r.players.every((p,j)=>p.vp===D.observe[i].vp[j])).length;
  console.log(`\n=== cost ${c} (observe identical to PT007: ${same}/400)`); console.log(''.padEnd(24)+K.map(k=>k.slice(0,20).padStart(22)).join(''));
  const row=(lab,f)=>console.log(lab.padEnd(24)+K.map(k=>f(D[k],k).padStart(22)).join(''));
  row('rounds',X=>m(X.map(g=>g.rounds)).toFixed(2));
  row('Δrounds vs observe',X=>{const d=X.map((g,i)=>g.rounds-D.observe[i].rounds);return `${m(d).toFixed(2)}±${(1.96*sd(d)/20).toFixed(2)}`});
  row('Δrounds vs conj-fixed',(X,k)=>{const b=D['fulldur+sick'];const d=X.map((g,i)=>g.rounds-b[i].rounds);return k.includes('fulldur')?`${m(d).toFixed(2)}±${(1.96*sd(d)/20).toFixed(2)}`:'-'});
  row('first Charter (any)',X=>m(X.map(g=>Math.min(...g.fc.filter(x=>x!=null))).filter(isFinite)).toFixed(2));
  row('first Practitioner',X=>m(X.map(g=>Math.min(...g.fl2.filter(x=>x!=null))).filter(isFinite)).toFixed(2));
  row('winner 5→10 City',X=>m(X.map(g=>g.w510).filter(x=>x!=null)).toFixed(2));
  row('Stamps / game',X=>m(X.map(g=>g.stamps)).toFixed(2));
  row('Practitioner / game',X=>m(X.map(g=>g.l2)).toFixed(2));
  row('Exemplar / game',X=>m(X.map(g=>g.l3)).toFixed(2));
  row('zero-VP non-winners',X=>{let n=0,z=0;X.forEach(g=>g.vp.forEach((v,j)=>{if(j!==g.winner){n++;if(!v)z++}}));return (100*z/n).toFixed(1)+'%'});
  for(const cl of ['Corner','Edge','Face']) row('win% start '+cl,X=>{let s=0,w=0;X.forEach(g=>g.startClass.forEach((k,j)=>{if(k===cl){s++;if(g.winner===j)w++}}));return (100*w/s).toFixed(1)+'%'});
}
