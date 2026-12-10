/** Educational agent model. A round is an abstract ecosystem interval, not a day. */
export type Scenario = 'drought' | 'crowding';
export type Species = 'deer' | 'wolf';
export type Tool = 'plant' | 'water' | 'deer' | 'wolf';
export interface Cell { id:number; x:number; z:number; grass:number; water:boolean }
export interface Animal { id:number; species:Species; cell:number; energy:number; age:number; born?:number }
export interface Action { tool:Tool; cell:number }
export interface Snapshot { round:number; seed:number; scenario:Scenario; cells:Cell[]; animals:Animal[]; nextId:number; weather:'sun'|'drought'|'rain'; events:string[]; log:RoundLog }
export interface RoundLog { moves:{id:number;from:number;to:number}[]; grazed:{deer:number;cell:number;amount:number}[]; hunts:{wolf:number;deer:number;wolfCell:number;deerCell:number;success:boolean}[]; starved:number[]; births:{parent:number;child:number}[] }
export function emptyLog():RoundLog{return {moves:[],grazed:[],hunts:[],starved:[],births:[]};}
export interface Reading { round:number; grass:number; deer:number; wolf:number; weather:Snapshot['weather'] }
export const ROUNDS=24;
export const BUDGET=6;
export const TOOLS:Record<Tool,{name:string;cost:number;description:string}>={
 plant:{name:'补种草地',cost:2,description:'恢复选中地块及邻近草地，增加当前食物。'},
 water:{name:'设置水源点',cost:3,description:'提高附近草地的再生速度，减轻旱季影响。'},
 deer:{name:'增放鹿群',cost:2,description:'在选中地点增加6只鹿，观察食物需求的变化。'},
 wolf:{name:'引入狼群',cost:3,description:'在选中地点增加2只狼，观察捕食关系的变化。'},
};
export function random(seed:number,round:number,id:number,channel=0){let x=(seed^Math.imul(round+1,374761393)^Math.imul(id+1,668265263)^Math.imul(channel+1,1274126177))>>>0;x=Math.imul(x^(x>>>13),1274126177);return ((x^(x>>>16))>>>0)/4294967296;}
export function weatherAt(scenario:Scenario,round:number):Snapshot['weather'] {return scenario==='drought'&&round>=9&&round<=16?'drought':round>=20?'rain':'sun';}
export function distance(a:Pick<Cell,'x'|'z'>,b:Pick<Cell,'x'|'z'>){return Math.hypot(a.x-b.x,a.z-b.z);}
export function createWorld(seed=731,scenario:Scenario='drought'):Snapshot{
 const cells:Cell[]=[];for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++)if(Math.hypot(x,z)<3.7)cells.push({id:cells.length,x,z,grass:.65+random(seed,0,cells.length)*.35,water:false});
 const animals:Animal[]=[];const deer=scenario==='crowding'?46:24,wolf=scenario==='crowding'?3:5;
 for(let i=0;i<deer+wolf;i++)animals.push({id:i,species:i<deer?'deer':'wolf',cell:Math.floor(random(seed,0,i,1)*cells.length),energy:i<deer?4.5:7,age:Math.floor(random(seed,0,i,2)*5)});
 return {round:0,seed,scenario,cells,animals,nextId:1000,weather:'sun',events:['小队已抵达，先观察原岛。'],log:emptyLog()};
}
export function planCost(actions:Action[]){return actions.reduce((n,a)=>n+TOOLS[a.tool].cost,0);}
export function applyPlan(initial:Snapshot,actions:Action[]):Snapshot{
 if(initial.round!==0)throw new Error('只能在实验开始前应用方案');
 if(actions.length>3||actions.some(a=>!Object.hasOwn(TOOLS,a.tool)||!Number.isInteger(a.cell)||!initial.cells[a.cell])||planCost(actions)>BUDGET)throw new Error('方案超出预算或位置无效');
 const s=structuredClone(initial);s.events=[];s.log=emptyLog();
 for(const a of actions){const center=s.cells[a.cell];
  if(a.tool==='plant'||a.tool==='water'){for(const c of s.cells)if(distance(c,center)<=1.5){if(a.tool==='plant')c.grass=1;else c.water=true;}}
  else {const count=a.tool==='deer'?6:2;for(let i=0;i<count;i++)s.animals.push({id:s.nextId++,species:a.tool,cell:a.cell,energy:a.tool==='deer'?4.5:7,age:0});}
  s.events.push(`${TOOLS[a.tool].name} · 地块 ${a.cell+1}`);
 }
 return s;
}
export function advance(previous:Snapshot):Snapshot {
 if(previous.round>=ROUNDS)return previous;
 const s=structuredClone(previous);s.round++;s.weather=weatherAt(s.scenario,s.round);s.events=[];s.log=emptyLog();const log=s.log;
 if(s.round===9&&s.scenario==='drought')s.events.push('旱季到来，草地再生减慢。');
 if(s.round===17&&s.scenario==='drought')s.events.push('旱季结束，草地开始恢复。');
 if(s.round===20)s.events.push('雨季到来，留意草地和动物数量的变化。');
 for(const c of s.cells){const rate=s.weather==='drought'?.009:s.weather==='rain'?.13:.075;c.grass=Math.min(1,c.grass+(rate+(c.water?.1:0))*(1-c.grass));}
 const deer=s.animals.filter(a=>a.species==='deer'),wolves=s.animals.filter(a=>a.species==='wolf');
 const alive=new Set(s.animals.map(a=>a.id));let grazed=0,hunted=0,starved=0;
 for(const a of deer){
  const origin=s.cells[a.cell],near=s.cells.filter(c=>distance(c,origin)<=1.5);
  near.sort((c,d)=>{const score=(p:Cell)=>p.grass-.06*wolves.filter(w=>distance(s.cells[w.cell],p)<1.5).length+random(s.seed,s.round,a.id,p.id)*.14;return score(d)-score(c);});
  const from=a.cell;a.cell=near[0].id;const c=s.cells[a.cell],food=Math.min(.18,c.grass);c.grass-=food;grazed+=food;log.moves.push({id:a.id,from,to:a.cell});log.grazed.push({deer:a.id,cell:a.cell,amount:food});a.energy=Math.min(7,a.energy-1.05+food*7);a.age++;
  if(a.energy<=0){alive.delete(a.id);starved++;log.starved.push(a.id);}
 }
 for(const a of wolves){
  const origin=s.cells[a.cell];const prey=deer.filter(d=>alive.has(d.id)).sort((a,b)=>distance(s.cells[a.cell],origin)-distance(s.cells[b.cell],origin));
  const near=s.cells.filter(c=>distance(c,origin)<=1.5);
  if(prey.length){const target=s.cells[prey[0].cell];near.sort((c,d)=>distance(c,target)-distance(d,target));}else near.sort((c,d)=>random(s.seed,s.round,a.id,c.id)-random(s.seed,s.round,a.id,d.id));
  const from=a.cell;a.cell=near[0].id;log.moves.push({id:a.id,from,to:a.cell});a.energy-=.55;a.age++;
  const target=deer.find(d=>alive.has(d.id)&&distance(s.cells[d.cell],s.cells[a.cell])<=1.05);
  if(target){const ok=random(s.seed,s.round,a.id,81)<.14;log.hunts.push({wolf:a.id,deer:target.id,wolfCell:a.cell,deerCell:target.cell,success:ok});if(ok){alive.delete(target.id);a.energy=Math.min(11,a.energy+3.1);hunted++;}}
  if(a.energy<=0){alive.delete(a.id);starved++;log.starved.push(a.id);}
 }
 s.animals=s.animals.filter(a=>alive.has(a.id));
 const births:Animal[]=[];
 for(const a of s.animals){const isDeer=a.species==='deer';if(a.age>=5&&a.energy>(isDeer?4.4:8.8)&&random(s.seed,s.round,a.id,91)<(isDeer?.1:.045)&&s.animals.length+births.length<100){a.energy-=isDeer?1.9:3;const child=s.nextId++;births.push({id:child,species:a.species,cell:a.cell,energy:isDeer?2.8:4,age:0,born:s.round});log.births.push({parent:a.id,child});}}
 s.animals.push(...births);
 if(births.length)s.events.push(`出现 ${births.length} 只新生动物。`);
 if(hunted)s.events.push(`本轮发生 ${hunted} 次捕食。`);
 if(starved)s.events.push(`${starved} 只动物因能量不足死亡。`);
 if(s.animals.length===0)s.events.push('动物种群已消失，观察草地之后的变化。');
 return s;
}
export function reading(s:Snapshot):Reading{return {round:s.round,grass:Math.round(s.cells.reduce((n,c)=>n+c.grass,0)/s.cells.length*100),deer:s.animals.filter(a=>a.species==='deer').length,wolf:s.animals.filter(a=>a.species==='wolf').length,weather:s.weather};}
export function simulate(seed:number,scenario:Scenario,actions:Action[]=[]):Snapshot[]{const history=[applyPlan(createWorld(seed,scenario),actions)];for(let i=0;i<ROUNDS;i++)history.push(advance(history.at(-1)!));return history;}
