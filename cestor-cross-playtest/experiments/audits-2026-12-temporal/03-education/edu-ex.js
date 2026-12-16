const path=require('path');const ROOT=path.join(__dirname,'../../../js');
for (const f of ['data.js','engine.js','situations-data.js','situations.js','ai.js','batch.js']) require(path.join(ROOT,f));
const cases=[[1,5068,3],[1,5370,12],[2,5005,10],[2,5085,6],[1,5000,9]];
for(const [cost,seed,R] of cases){
 const rules={vpTarget:10,maxRounds:400,situationMode:'deck',initiateOrdinaryMin:0,remoteCitadel:0,magicInitiateReduce:0,universalInitiate:0,foundationCost:cost,citadelRate:3};
 const g=seed-5000;const cfg=CC.makeConfig({seed,players:4,personalities:['Builder','Balanced','Warlord','Merchant'],starterPolicy:'random',rules});
 {const r=CC.makeRng(5000+g*7+3);const list=cfg.players.map(p=>p.personality);CC.shuffle(list,r);cfg.players.forEach((p,i)=>p.personality=list[i]);}
 const st=CC.newGame(cfg);let sits={};
 while(!st.over&&st.round<=R){CC.stepPhase(st); if(st.phase==='development') sits[st.round]=st.activeSits.map(s=>'#'+s.card.n+' '+s.card.title+'('+s.remaining+')').join('; ');}
 console.log(`cost ${cost} seed ${seed}`);
 for(const e of st.log.filter(e=>e.cat==='edu'||/enrolls|earns|no progress/.test(e.t))) if(e.r>=R-3&&e.r<=R) console.log(`  R${e.r} ${e.ph}: ${e.t}`);
 for(let r=R-2;r<=R;r++) console.log(`  active Situations in Development R${r}: ${sits[r]||'-'}`);
}
