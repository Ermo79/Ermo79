const m=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:NaN, sd=a=>{const u=m(a);return Math.sqrt(a.reduce((s,x)=>s+(x-u)**2,0)/(a.length-1))};
const P=require('path').join(__dirname,'../../playtest-007/')+'/';
for (const c of [1,2]) {
  const raw=require(P+(c===1?'raw-A1.json':'raw-B1.json')).games;
  const D={}; for (const md of ['observe','fulldur','sick','both']) D[md]=require(`${__dirname}/results/conj-${md}-c${c}.json`).res;
  const same=raw.filter((r,i)=>r.rounds===D.observe[i].rounds&&r.winner===D.observe[i].winner&&r.players.every((p,j)=>p.vp===D.observe[i].vp[j])).length;
  console.log(`\n=== cost ${c}  (observe identical to PT007: ${same}/400)`);
  const row=(lab,f)=>console.log(lab.padEnd(26)+['observe','fulldur','sick','both'].map(k=>f(D[k]).padStart(12)).join(''));
  console.log(''.padEnd(26)+['observe','fulldur','sick','both'].map(k=>k.padStart(12)).join(''));
  row('rounds',X=>m(X.map(g=>g.rounds)).toFixed(2));
  row('paired Δrounds vs obs',X=>{const d=X.map((g,i)=>g.rounds-D.observe[i].rounds);return `${m(d).toFixed(2)}±${(1.96*sd(d)/20).toFixed(2)}`});
  row('first charter (any)',X=>m(X.map(g=>Math.min(...g.fc.filter(x=>x!=null))).filter(isFinite)).toFixed(2));
  row('winner 1→10 City',X=>m(X.map(g=>g.w110).filter(x=>x!=null)).toFixed(2));
  row('winner 5→10 City',X=>m(X.map(g=>g.w510).filter(x=>x!=null)).toFixed(2));
  row('Lords conjured/game',X=>m(X.map(g=>g.conj)).toFixed(2));
  for (const [i,cl] of ['Corner','Edge','Face'].entries()) row('  '+cl+' share',X=>(100*X.reduce((s,g)=>s+g.conjCls[i],0)/X.reduce((s,g)=>s+g.conjCls.reduce((a,b)=>a+b,0),0)).toFixed(1)+'%');
  let nwz=X=>{let n=0,z=0;X.forEach(g=>g.vp.forEach((v,j)=>{if(j!==g.winner){n++;if(!v)z++}}));return (100*z/n).toFixed(1)+'%'}; row('zero-VP non-winners',nwz);
  for (const cl of ['Corner','Edge','Face']) row('win% start '+cl,X=>{let s=0,w=0;X.forEach(g=>g.startClass.forEach((k,j)=>{if(k===cl){s++;if(g.winner===j)w++}}));return (100*w/s).toFixed(1)+'%'});
  row('Face−Corner gap (pp)',X=>{const r=cl=>{let s=0,w=0;X.forEach(g=>g.startClass.forEach((k,j)=>{if(k===cl){s++;if(g.winner===j)w++}}));return 100*w/s};return (r('Face')-r('Corner')).toFixed(1)});
}
