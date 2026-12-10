import {simulate,reading,planCost,type Tool} from './src/simulation.ts';
type A={tool:Tool,cell:number}[]|any;
const plans:{name:string;a:A}[]=[
 {name:'无干预',a:[]},
 {name:'补种×3',a:[{tool:'plant',cell:20},{tool:'plant',cell:15},{tool:'plant',cell:25}]},
 {name:'水源×2',a:[{tool:'water',cell:20},{tool:'water',cell:25}]},
 {name:'补种+水源+??',a:[{tool:'plant',cell:20},{tool:'water',cell:25}]},
 {name:'水源+增鹿',a:[{tool:'water',cell:20},{tool:'deer',cell:30}]},
 {name:'水源+引狼',a:[{tool:'water',cell:20},{tool:'wolf',cell:30}]},
 {name:'增鹿×3',a:[{tool:'deer',cell:20},{tool:'deer',cell:15},{tool:'deer',cell:25}]},
 {name:'引狼×2',a:[{tool:'wolf',cell:20},{tool:'wolf',cell:25}]},
];
for(const sc of ['drought','crowding'] as const){
 for(const seed of [731,802]){
  console.log(`\n== ${sc} seed=${seed} ==`);
  for(const p of plans){
    let h;try{h=simulate(seed,sc,p.a)}catch(e){console.log(p.name,'非法');continue}
    const r=h.map(reading);
    console.log(p.name.padEnd(12),`cost=${planCost(p.a)}`,[0,8,12,16,20,24].map(i=>`r${i}:草${r[i].grass}% 鹿${r[i].deer} 狼${r[i].wolf}`).join(' | '));
  }
 }
}
