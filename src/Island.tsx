import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {type Snapshot,type Tool} from './simulation';
import {SKY,buildPonds,buildSea,buildSky,buildTerrain,paperFibre} from './scene/terrain';
import {Actors} from './scene/actors';
import {directRound,grassAt,shouldAnimate,stillFrame,weatherWindow,type Activity,type RoundScript} from './scene/director';
import {toolFootprint} from './scene/layout';
import {loadCards,type CardName} from './scene/art';
import {buildVegetation} from './scene/vegetation';
import {buildScenery,swayCards} from './scene/scenery';
import {Tags} from './scene/tags';
import {Governor,type Level} from './scene/quality';
export interface IslandProps {
 snapshot:Snapshot;previous:Snapshot|null;sources:number[];
 speed:1|2|4;playing:boolean;
 tool:Tool|null;planning:boolean;view:number;
 onCell:(id:number)=>void;onInspect:(text:string)=>void;
}
const ACTIVITY:Record<Activity,string>={graze:'正在吃草',browse:'正在啃灌木',drink:'正在喝水',chase:'正在追捕',startle:'刚刚受惊逃开',newborn:'刚出生',idle:'在休息'};
const VIEWS:[number,number,number][]=[[40,44,50],[20,8,25]];// 俯瞰、近地
// 三种天气的光照、雾、天空渐变与水面色调（tint 是海水/池塘显示值上的乘数）；雨季整体暗约 15%
// 天空渐变 bg 的上、中、下三档按 haze 的比例偏向雾色，让远处海面和天空在地平线处接上；晴天 haze 为 0，保持原渐变
interface Look {sun:T.Color;sunI:number;sky:T.Color;ground:T.Color;hemiI:number;fog:T.Color;near:number;tint:T.Vector3;rain:number;bg:T.Color[]}
const look=(sun:string,sunI:number,sky:string,ground:string,hemiI:number,fog:string,near:number,tint:[number,number,number],rain:number,haze:[number,number,number]):Look=>
 ({sun:new T.Color(sun),sunI,sky:new T.Color(sky),ground:new T.Color(ground),hemiI,fog:new T.Color(fog),near,tint:new T.Vector3(...tint),rain,bg:SKY.map((c,i)=>new T.Color(c).lerp(new T.Color(fog),haze[i]))});
const LOOKS:Record<Snapshot['weather'],Look>={
 sun:look('#fff0cb',3.4,'#fffae7','#476957',2.5,'#cdeae6',60,[1,1,1],0,[0,0,0]),
 drought:look('#ffd9a0',3.4,'#fff4dc','#857a45',2.5,'#e6dcc0',60,[1.04,1,.9],0,[.9,1,1]),
 rain:look('#dce8f4',2.9,'#e2edf3','#3f5c58',2.1,'#bfd0d4',40,[.84,.88,.92],1,[.75,.95,1]),
};
/** 把 a、b 两种天气按 k 混合写进 out（原地改写，不新建对象）；mixLook(out,x,x,0) 就是复制 x。 */
function mixLook(out:Look,a:Look,b:Look,k:number):Look{const mix=(x:number,y:number)=>x+(y-x)*k;
 out.sun.lerpColors(a.sun,b.sun,k);out.sunI=mix(a.sunI,b.sunI);out.sky.lerpColors(a.sky,b.sky,k);out.ground.lerpColors(a.ground,b.ground,k);out.hemiI=mix(a.hemiI,b.hemiI);
 out.fog.lerpColors(a.fog,b.fog,k);out.near=mix(a.near,b.near);out.tint.lerpVectors(a.tint,b.tint,k);out.rain=mix(a.rain,b.rain);out.bg.forEach((c,i)=>c.lerpColors(a.bg[i],b.bg[i],k));return out;}
const blankLook=():Look=>mixLook({sun:new T.Color(),sunI:0,sky:new T.Color(),ground:new T.Color(),hemiI:0,fog:new T.Color(),near:0,tint:new T.Vector3(),rain:0,bg:SKY.map(()=>new T.Color())},LOOKS.sun,LOOKS.sun,0);
export default function Island(props:IslandProps){
 const mount=useRef<HTMLDivElement>(null),current=useRef(props);current.current=props;
 const [status,setStatus]=useState('正在搭建岛屿…');
 useEffect(()=>{
  const host=mount.current!;const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches||(import.meta.env.DEV&&new URLSearchParams(location.search).has('reduced'));let renderer:T.WebGLRenderer;
  try{renderer=new T.WebGLRenderer({antialias:true,alpha:false});}catch{setStatus('无法启动三维场景。请在支持 WebGL 的浏览器中打开，并启用硬件加速。');return;}
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;host.append(renderer.domElement);
  const scene=new T.Scene();const sky=buildSky(scene);
  const camera=new T.PerspectiveCamera(42,1,.1,500);camera.position.set(...VIEWS[0]);
  const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,0,0);controls.enableDamping=true;controls.minDistance=10;controls.maxDistance=100;controls.maxPolarAngle=Math.PI*.47;
  const hemi=new T.HemisphereLight('#fffae7','#476957',2.5);scene.add(hemi);const sun=new T.DirectionalLight('#fff0cb',3.4);sun.position.set(-15,30,10);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-34,right:34,top:34,bottom:-34,near:1,far:100});sun.shadow.bias=-.001;scene.add(sun);
  const fibre=paperFibre();
  const terrain=buildTerrain(fibre);scene.add(terrain.group);const discs=terrain.cellDiscs;
  const sea=buildSea(camera);scene.add(sea.mesh);
  const ponds=buildPonds();scene.add(ponds.group);
  const tags=new Tags(host,scene,reduced);
  const loader=new GLTFLoader();let disposed=false,actors:Actors|null=null,templates:GLTF[]=[];
  const asset=(name:string)=>loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}`);
  Promise.all([asset('Deer.gltf'),asset('Wolf.gltf')]).then(([deer,wolf])=>{templates=[deer,wolf];if(disposed)return;actors=new Actors(scene,{deer,wolf},reduced);setStatus('');}).catch(()=>{if(!disposed)setStatus('动物模型未能载入。请检查本地模型文件，然后刷新页面。');});
  const governor=new Governor();// 自动降级，见下方 degrade
  // 卡片贴图载入后再建植被和布景；卸载早于载入完成时只释放贴图
  let cards:Record<CardName,T.Texture>|null=null,vegetation:ReturnType<typeof buildVegetation>|null=null,scenery:ReturnType<typeof buildScenery>|null=null;
  loadCards().then(c=>{if(disposed){Object.values(c).forEach(t=>t.dispose());return;}
   cards=c;vegetation=buildVegetation(c,current.current.snapshot.cells);scenery=buildScenery(c,fibre);scene.add(vegetation.group,scenery.group);ponds.addReeds(c);
   if(governor.level>=3)vegetation.setDensityScale(.5);// 载入前已降到第 3 级：补上草丛减半
   swayCards(vegetation.group,.06);scenery.setRain(rainNow);// 草丛、灌木、小树苗的上半部分随风摇摆；布景晚到时补上当前雨量
  }).catch(e=>console.error('纸板卡片未能载入',e));
  let lastShown:Snapshot|null=null,lastView=-1,lastGrass:Snapshot|null=null,lastPonds:string|null=null,lastSky:Snapshot['weather']|null=null,lastMeadow:Snapshot|null=null;
  // 正在演的一轮：植被跟着它的时间表先被吃、再长回；grassBuf 每帧复用
  let round:{script:RoundScript;start:number;quick:boolean}|null=null;const grassBuf:number[]=[];
  // 天气：演出时在一轮的 .85–1 段从上一轮的天气过渡到这一轮；切镜（或模型未载入）时直接到位
  // cur 是此刻画面上的天气；from 是这次过渡的起点（开始过渡时从 cur 复制，所以上一段没走完也能接着过渡，不会跳）
  const fog=scene.fog as T.Fog,atmo={fog:fog.color,near:fog.near,far:fog.far,tint:new T.Vector3()};
  const cur=blankLook(),from=blankLook();
  let wTo:Snapshot['weather']='sun',wT0=0,wT1=0,wSnap:Snapshot|null=null,wK=-1,rainNow=0;
  function apply(l:Look){
   sun.color.copy(l.sun);sun.intensity=l.sunI;hemi.color.copy(l.sky);hemi.groundColor.copy(l.ground);hemi.intensity=l.hemiI;
   fog.color.copy(l.fog);fog.near=atmo.near=l.near;atmo.tint.copy(l.tint);sea.setAtmosphere(atmo);ponds.setTint(atmo.tint);
   rainNow=l.rain;sea.setRain(rainNow);ponds.setRain(rainNow);scenery?.setRain(rainNow);sky.setSky(l.bg[0],l.bg[1],l.bg[2]);}
  function weather(now:number,s:Snapshot,prev:Snapshot|null){
   if(wSnap!==s){wSnap=s;const r=round&&round.start===now&&prev?round.script:null;// 本帧刚开演的一轮
    // 只有天气真的变了（或上一段过渡还没走完）才在 .85–1 段过渡；天气没变就什么都不做；切镜直接到位
    const w=weatherWindow(r&&{start:now,durationMs:r.durationMs},prev?.weather??s.weather,s.weather,wT1);
    if(w){mixLook(from,cur,cur,0);[wT0,wT1]=w;wK=-1;}
    else if(wTo!==s.weather||wK!==1){wT0=wT1=0;wK=-1;}
    wTo=s.weather;}
   const k=wT1>wT0?T.MathUtils.smoothstep(now,wT0,wT1):1;if(k===wK)return;wK=k;apply(mixLook(cur,from,LOOKS[wTo],k));}
  function sync(now:number){const p=current.current,s=p.snapshot;
   ponds.set(p.sources,s.cells);
   if(vegetation){const k=p.sources.join(',');if(k!==lastPonds){lastPonds=k;vegetation.setPonds(p.sources);}}// 水源点地块上的花草挪到池塘外圈
   if(scenery&&lastSky!==s.weather){lastSky=s.weather;scenery.setWeather(s.weather,reduced);}
   if(scenery&&lastMeadow!==s){lastMeadow=s;scenery.setMeadows(s);}// 蝴蝶每轮按快照换地块
   if(actors&&lastShown!==s){// 模型载入前不记 lastShown，载入后的第一帧直接摆出当前轮
    const o={speed:p.speed,reduced,sources:p.sources};
    tags.release(now);// 上一张静止画面留着的纸签开始淡出
    if(p.previous&&shouldAnimate(lastShown,p.previous,s)){const script=directRound(p.previous,s,o);actors.play(script,p.previous,s,now);round={script,start:now,quick:p.speed===4||reduced};tags.show(script.tags,s.cells,now,script.durationMs);}
    else{const still=stillFrame(p.previous,s,o);actors.jump(still,s,now,p.previous);round=null;lastGrass=null;
     tags.clear();tags.show(still.tags.map(t=>({...t,t:0})),s.cells,now,still.durationMs,true);}// 切镜（含回看跳转）：当轮纸签立即出现，一直留到画面换到别的快照
    lastShown=s;
   }
   weather(now,s,p.previous);
   if(!vegetation)return;
   if(round){const t=Math.min(1,(now-round.start)/round.script.durationMs);
    for(const g of round.script.grass)grassBuf[g.cell]=g.before===g.after&&g.regrown===g.after?g.after:grassAt(g,t,round.quick);
    vegetation.setGrass(grassBuf,s.weather);lastGrass=s;if(t>=1)round=null;}
   else if(lastGrass!==s){lastGrass=s;vegetation.setGrass(s.cells.map(c=>c.grass),s.weather);}
  }
  // 悬停高亮：记下悬停的地块，每帧按当前工具和阶段刷新，换工具或离开规划阶段时自动清掉
  let hover=-1,lit='';
  function highlight(){const p=current.current;const ids=p.planning&&p.tool&&hover>=0?toolFootprint(p.snapshot.cells,hover,p.tool):[];const key=ids.join(',');if(key===lit)return;lit=key;const on=new Set(ids);
   discs.forEach((d,i)=>{(d.material as T.MeshBasicMaterial).opacity=on.has(i)?.45:0;d.children[0].visible=on.has(i);});}
  const ray=new T.Raycaster(),pointer=new T.Vector2();let down={x:0,y:0};
  function cast(e:PointerEvent,objects:T.Object3D[]){const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);ray.setFromCamera(pointer,camera);return ray.intersectObjects(objects,true);}
  const cellAt=(e:PointerEvent)=>{const h=cast(e,discs)[0];return h?h.object.userData.cell as number:-1;};
  const onDown=(e:PointerEvent)=>{down={x:e.clientX,y:e.clientY};};
  const onMove=(e:PointerEvent)=>{const p=current.current;hover=p.planning&&p.tool?cellAt(e):-1;};
  const onLeave=()=>{hover=-1;};
  const onUp=(e:PointerEvent)=>{if(e.button!==0||Math.hypot(e.clientX-down.x,e.clientY-down.y)>6)return;const p=current.current;
   if(p.planning&&p.tool){p.onCell(cellAt(e));return;}
   if(actors){const h=cast(e,actors.objects())[0];const id=h?actors.animalAt(h.object):undefined;const a=id===undefined?undefined:p.snapshot.animals.find(a=>a.id===id);
    if(a){const act=actors.activity(a.id);p.onInspect(`${a.species==='deer'?'鹿':'狼'} #${a.id+1} · 能量 ${a.energy.toFixed(1)} · 位于地块 ${a.cell+1} · ${ACTIVITY[act]}${a.energy<1.5?' · 能量不足':''}${act==='drink'?' · 喝水只是画面表现，不影响实验结果':''}`);return;}}
   const cell=cellAt(e);if(cell>=0){const c=p.snapshot.cells[cell];p.onInspect(`地块 ${c.id+1} · 草地覆盖 ${Math.round(c.grass*100)}%${c.water?' · 水源覆盖区':''}`);}
  };
  renderer.domElement.addEventListener('pointerdown',onDown);renderer.domElement.addEventListener('pointermove',onMove);renderer.domElement.addEventListener('pointerleave',onLeave);renderer.domElement.addEventListener('pointerup',onUp);
  const resize=()=>{renderer.setSize(host.clientWidth,host.clientHeight);tags.setSize(host.clientWidth,host.clientHeight);camera.aspect=host.clientWidth/Math.max(1,host.clientHeight);camera.updateProjectionMatrix();};const observer=new ResizeObserver(resize);observer.observe(host);resize();
  // 自动降级：帧时持续超预算就依次降分辨率、关阴影、草丛减半、简化海面（只降不升）
  function degrade(level:Level){console.info(`[quality] level ${level}`);
   if(level===1)renderer.setPixelRatio(Math.min(devicePixelRatio,1.7)*.75);// 与启动时同一上限，第 1 级真正降到 .75
   else if(level===2){renderer.shadowMap.enabled=false;scene.traverse(o=>{if(!(o instanceof T.Mesh||o instanceof T.Points||o instanceof T.Line))return;
    for(const m of Array.isArray(o.material)?o.material:[o.material])m.needsUpdate=true;if(o instanceof T.Mesh&&o.customDepthMaterial)o.customDepthMaterial.needsUpdate=true;});}
   else if(level===3)vegetation?.setDensityScale(.5);
   else if(level===4)sea.setSimple(true);}
  let frame=0,lastFrame=performance.now(),time=0;
  // 从后台切回前台：重新开始降级统计窗口，并把上一帧时间设为现在，免得第一帧拿到一个过时的 60 毫秒
  const onVisible=()=>{if(document.hidden)return;const now=performance.now();governor.reset(now);lastFrame=now;};document.addEventListener('visibilitychange',onVisible);
  const tick=()=>{frame=requestAnimationFrame(tick);const now=performance.now(),dt=Math.min((now-lastFrame)/1000,.06);lastFrame=now;if(document.hidden)return;
   const level=governor.sample(dt*1000,now);if(level!==null)degrade(level);// 后台时不采样
   const p=current.current;
   actors?.update(now,dt,{allowDrink:!p.playing&&p.speed===1,sources:p.sources,snapshot:p.snapshot});// 先 update：让 actors 拿到本帧的水源点，再由 sync 摆位置
   sync(now);highlight();
   if(lastView!==p.view){lastView=p.view;camera.position.set(...VIEWS[lastView%2]);controls.target.set(0,0,0);}
   if(!reduced)time+=dt;sea.update(time);ponds.update(time);scenery?.update(time,dt,reduced);
   controls.update();renderer.render(scene,camera);tags.render(camera,now);
  };tick();
  return()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();controls.dispose();document.removeEventListener('visibilitychange',onVisible);
   renderer.domElement.removeEventListener('pointerdown',onDown);renderer.domElement.removeEventListener('pointermove',onMove);renderer.domElement.removeEventListener('pointerleave',onLeave);renderer.domElement.removeEventListener('pointerup',onUp);
   const gs=new Set<T.BufferGeometry>(),ms=new Set<T.Material>();
   const collect=(root:T.Object3D)=>root.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Points||o instanceof T.Line){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);}
    if(o instanceof T.Mesh&&o.customDepthMaterial)ms.add(o.customDepthMaterial);if(o instanceof T.InstancedMesh)o.dispose();});
   collect(scene);for(const g of templates)collect(g.scene);// 模板与克隆共用几何体；模板自带的原始材质也一并释放
   tags.dispose();actors?.dispose();sea.dispose();ponds.dispose();
   gs.forEach(g=>g.dispose());ms.forEach(m=>{Object.values(m).forEach(v=>{if(v instanceof T.Texture)v.dispose();});m.dispose();});
   if(cards)Object.values(cards).forEach(t=>t.dispose());
   fibre.dispose();if(scene.background instanceof T.Texture)scene.background.dispose();
   renderer.dispose();host.replaceChildren();};
 },[]);
 return <><div className="island" ref={mount} aria-label="可旋转、缩放和点击地块的三维生态岛"/>{status&&<div className="scene-status" role="status">{status}</div>}</>;
}
