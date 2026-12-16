const P=require('path').join(__dirname,'../../playtest-007/')+'/';
const m=a=>a.reduce((x,y)=>x+y,0)/a.length, med=a=>{a=[...a].sort((x,y)=>x-y);return a.length%2?a[(a.length-1)/2]:(a[a.length/2-1]+a[a.length/2])/2};
const sd=a=>{const u=m(a);return Math.sqrt(a.reduce((s,x)=>s+(x-u)**2,0)/(a.length-1))};
for(const [c,raw] of [[1,'raw-A1.json'],[2,'raw-B1.json']]){
 const R=require(P+raw).games, O=require(`${__dirname}/results/audit-observe-c${c}.json`).res, E=require(`${__dirname}/results/audit-enforce-c${c}.json`).res;
 let same=0; for(let i=0;i<R.length;i++){const r=R[i],o=O[i]; if(r.seed===o.seed&&r.rounds===o.rounds&&r.winner===o.winner&&r.players.every((p,j)=>p.vp===o.vp[j]&&(p.stats.produced||0)===o.produced[j]))same++;}
 console.log(`cost ${c}: observe identical to PT007 ${raw}: ${same}/${R.length}`);
 const stat=(X,lab)=>{
  const rounds=X.map(g=>g.rounds), w=X.filter(g=>g.winner!=null);
  const fch=w.map(g=>g.fc[g.winner]).filter(x=>x!=null), fci=w.map(g=>g.fci[g.winner]).filter(x=>x!=null);
  const minFc=X.map(g=>Math.min(...g.fc.filter(x=>x!=null))).filter(isFinite), minCi=X.map(g=>Math.min(...g.fci.filter(x=>x!=null))).filter(isFinite);
  const w110=X.map(g=>g.w110).filter(x=>x!=null), w510=X.map(g=>g.w510).filter(x=>x!=null);
  let nw=0,z=0; X.forEach(g=>g.vp.forEach((v,j)=>{if(j!==g.winner){nw++; if(v===0)z++}}));
  const runner=X.map(g=>Math.max(...g.vp.filter((v,j)=>j!==g.winner)));
  return {lab,games:X.length,rounds:m(rounds),roundsSD:sd(rounds),roundsMed:med(rounds),firstCharterAny:m(minFc),firstCityAny:m(minCi),winFirstCharter:m(fch),winFirstCity:m(fci),w110:m(w110),w510:m(w510),cities:m(X.map(g=>g.cities)),conj:m(X.map(g=>g.conj)),zeroVP:z/nw,runnerUp:m(runner),attacks:m(X.map(g=>g.attacks)),trades:m(X.map(g=>g.trades)),roundsArr:rounds};
 };
 const so=stat(O,'observe'), se=stat(E,'enforce');
 // paired diff in rounds
 const d=O.map((o,i)=>E[i].rounds-o.rounds); const md=m(d), se_d=sd(d)/Math.sqrt(d.length);
 for(const k of Object.keys(so)) if(k!=='roundsArr'&&k!=='lab') console.log(`  ${k.padEnd(16)} ${(+so[k]).toFixed(3).padStart(9)} ${(+se[k]).toFixed(3).padStart(9)}  Δ ${(se[k]-so[k]).toFixed(3)}`);
 console.log(`  paired Δrounds ${md.toFixed(2)} ± ${(1.96*se_d).toFixed(2)} (95% CI); games longer ${d.filter(x=>x>0).length}, shorter ${d.filter(x=>x<0).length}, same ${d.filter(x=>x===0).length}`);
 // Welch on w510
 const a=O.map(g=>g.w510).filter(x=>x!=null), b=E.map(g=>g.w510).filter(x=>x!=null);
 console.log(`  w510 Welch t ${((m(b)-m(a))/Math.sqrt(sd(a)**2/a.length+sd(b)**2/b.length)).toFixed(2)}; w110 Welch t ${(()=>{const a=O.map(g=>g.w110).filter(x=>x!=null), b=E.map(g=>g.w110).filter(x=>x!=null);return ((m(b)-m(a))/Math.sqrt(sd(a)**2/a.length+sd(b)**2/b.length)).toFixed(2)})()}`);
}
