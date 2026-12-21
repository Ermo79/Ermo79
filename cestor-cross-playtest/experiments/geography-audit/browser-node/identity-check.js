const ROOT='/home/user/Ermo79/cestor-cross-playtest',fs=require('fs');
const ARCH=JSON.parse(fs.readFileSync(ROOT+'/experiments/playtest-019/raw-C.json'));
for(const f of ['data.js','engine.js','situations-data.js','situations.js','ai.js','batch.js'])require(ROOT+'/js/'+f);
const seeds=[5147,5000,5001,5002,9001,9002,9003,9004];
const opt=s=>({games:1,players:4,seed:s,rules:ARCH.config.rules,personalities:['Builder','Balanced','Warlord','Merchant'],shufflePersonalities:true,starterPolicy:'random'});
const node=seeds.map(s=>JSON.stringify(CC.runBatch(opt(s))[0]));
(async()=>{const {chromium}=require('playwright');const b=await chromium.launch();const pg=await b.newPage();await pg.goto('file://'+ROOT+'/index.html');
 const out=[];for(let i=0;i<seeds.length;i++){const br=await pg.evaluate(o=>JSON.stringify(CC.runBatch(o)[0]),opt(seeds[i]));out.push(seeds[i]+':'+(br===node[i]?'identical':'DIFF')+'('+JSON.parse(node[i]).rounds+'r)');}
 console.log(out.join(' '));await b.close();})();
