import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {type Snapshot,type Tool,random} from './simulation';
import {buildPonds,buildSea,buildSky,buildTerrain,paperFibre} from './scene/terrain';
import {Actors} from './scene/actors';
import {directRound,grassAt,shouldAnimate,stillFrame,type Activity,type RoundScript} from './scene/director';
import {toolFootprint} from './scene/layout';
import {loadCards,type CardName} from './scene/art';
import {buildVegetation} from './scene/vegetation';
import {buildScenery} from './scene/scenery';
export interface IslandProps {
 snapshot:Snapshot;previous:Snapshot|null;sources:number[];
 speed:1|2|4;playing:boolean;
 tool:Tool|null;planning:boolean;view:number;
 onCell:(id:number)=>void;onInspect:(text:string)=>void;
}
const ACTIVITY:Record<Activity,string>={graze:'正在吃草',browse:'正在啃灌木',drink:'正在喝水',chase:'正在追捕',startle:'刚刚受惊逃开',newborn:'刚出生',idle:'在休息'};
const VIEWS:[number,number,number][]=[[40,44,50],[20,8,25]];// 俯瞰、近地
export default function Island(props:IslandProps){
 const mount=useRef<HTMLDivElement>(null),current=useRef(props);current.current=props;
 const [status,setStatus]=useState('正在搭建岛屿…');
 useEffect(()=>{
  const host=mount.current!;const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;let renderer:T.WebGLRenderer;
  try{renderer=new T.WebGLRenderer({antialias:true,alpha:false});}catch{setStatus('无法启动三维场景。请在支持 WebGL 的浏览器中打开，并启用硬件加速。');return;}
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;host.append(renderer.domElement);
  const scene=new T.Scene();buildSky(scene);
  const camera=new T.PerspectiveCamera(42,1,.1,500);camera.position.set(...VIEWS[0]);
  const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,0,0);controls.enableDamping=true;controls.minDistance=10;controls.maxDistance=100;controls.maxPolarAngle=Math.PI*.47;
  scene.add(new T.HemisphereLight('#fffae7','#476957',2.5));const sun=new T.DirectionalLight('#fff0cb',3.4);sun.position.set(-15,30,10);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-34,right:34,top:34,bottom:-34,near:1,far:100});sun.shadow.bias=-.001;scene.add(sun);
  const fibre=paperFibre();
  const terrain=buildTerrain(fibre);scene.add(terrain.group);const discs=terrain.cellDiscs;
  const sea=buildSea(camera);scene.add(sea.mesh);
  const ponds=buildPonds();scene.add(ponds.group);
  const loader=new GLTFLoader();let disposed=false,actors:Actors|null=null,templates:GLTF[]=[];
  const asset=(name:string)=>loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}`);
  Promise.all([asset('Deer.gltf'),asset('Wolf.gltf')]).then(([deer,wolf])=>{templates=[deer,wolf];if(disposed)return;actors=new Actors(scene,{deer,wolf},reduced);setStatus('');}).catch(()=>{if(!disposed)setStatus('动物模型未能载入。请检查本地模型文件，然后刷新页面。');});
  // 卡片贴图载入后再建植被和布景；卸载早于载入完成时只释放贴图
  let cards:Record<CardName,T.Texture>|null=null,vegetation:ReturnType<typeof buildVegetation>|null=null,scenery:ReturnType<typeof buildScenery>|null=null;
  loadCards().then(c=>{if(disposed){Object.values(c).forEach(t=>t.dispose());return;}
   cards=c;vegetation=buildVegetation(c,current.current.snapshot.cells);scenery=buildScenery(c,fibre);scene.add(vegetation.group,scenery.group);ponds.addReeds(c);
  }).catch(e=>console.error('纸板卡片未能载入',e));
  let lastShown:Snapshot|null=null,lastWeather:Snapshot|null=null,lastView=-1,lastGrass:Snapshot|null=null,lastPonds:string|null=null,lastSky:Snapshot['weather']|null=null;
  // 正在演的一轮：植被跟着它的时间表先被吃、再长回；grassBuf 每帧复用
  let round:{script:RoundScript;start:number;quick:boolean}|null=null;const grassBuf:number[]=[];
  function sync(now:number){const p=current.current,s=p.snapshot;
   ponds.set(p.sources,s.cells);
   if(lastWeather!==s){lastWeather=s;sun.color.set(s.weather==='drought'?'#ffd79c':s.weather==='rain'?'#ddeafa':'#fff0cb');sun.intensity=s.weather==='rain'?2:3.4;}
   if(vegetation){const k=p.sources.join(',');if(k!==lastPonds){lastPonds=k;vegetation.setPonds(p.sources);}}// 水源点地块上的花草挪到池塘外圈
   if(scenery&&lastSky!==s.weather){lastSky=s.weather;scenery.setWeather(s.weather,reduced);}
   if(actors&&lastShown!==s){// 模型载入前不记 lastShown，载入后的第一帧直接摆出当前轮
    const o={speed:p.speed,reduced,sources:p.sources};
    if(p.previous&&shouldAnimate(lastShown,p.previous,s)){const script=directRound(p.previous,s,o);actors.play(script,p.previous,s,now);round={script,start:now,quick:p.speed===4||reduced};}
    else{actors.jump(stillFrame(p.previous,s,o),s,now,p.previous);round=null;lastGrass=null;}
    lastShown=s;
   }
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
  const rainCount=900,rainGeo=new T.BufferGeometry(),rainPos=new Float32Array(rainCount*3);for(let i=0;i<rainCount;i++){rainPos[i*3]=(random(4,0,i)-.5)*60;rainPos[i*3+1]=random(4,1,i)*18;rainPos[i*3+2]=(random(4,2,i)-.5)*60;}rainGeo.setAttribute('position',new T.BufferAttribute(rainPos,3));const rain=new T.Points(rainGeo,new T.PointsMaterial({color:'#dbf4f4',size:.06,transparent:true,opacity:.65}));scene.add(rain);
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
  const resize=()=>{renderer.setSize(host.clientWidth,host.clientHeight);camera.aspect=host.clientWidth/Math.max(1,host.clientHeight);camera.updateProjectionMatrix();};const observer=new ResizeObserver(resize);observer.observe(host);resize();
  let frame=0,lastFrame=performance.now(),time=0;
  const tick=()=>{frame=requestAnimationFrame(tick);const now=performance.now(),dt=Math.min((now-lastFrame)/1000,.06);lastFrame=now;if(document.hidden)return;
   const p=current.current;
   actors?.update(now,dt,{allowDrink:!p.playing&&p.speed===1,sources:p.sources,snapshot:p.snapshot});// 先 update：让 actors 拿到本帧的水源点，再由 sync 摆位置
   sync(now);highlight();
   if(lastView!==p.view){lastView=p.view;camera.position.set(...VIEWS[lastView%2]);controls.target.set(0,0,0);}
   if(!reduced)time+=dt;sea.update(time);ponds.update(time);scenery?.update(time,dt,reduced);
   rain.visible=!reduced&&p.snapshot.weather==='rain';if(rain.visible){for(let i=0;i<rainCount;i++){rainPos[i*3+1]-=dt*9;if(rainPos[i*3+1]<0)rainPos[i*3+1]=18;}rainGeo.attributes.position.needsUpdate=true;}
   controls.update();renderer.render(scene,camera);
  };tick();
  return()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();controls.dispose();
   renderer.domElement.removeEventListener('pointerdown',onDown);renderer.domElement.removeEventListener('pointermove',onMove);renderer.domElement.removeEventListener('pointerleave',onLeave);renderer.domElement.removeEventListener('pointerup',onUp);
   const gs=new Set<T.BufferGeometry>(),ms=new Set<T.Material>();
   const collect=(root:T.Object3D)=>root.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Points){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);}
    if(o instanceof T.Mesh&&o.customDepthMaterial)ms.add(o.customDepthMaterial);if(o instanceof T.InstancedMesh)o.dispose();});
   collect(scene);for(const g of templates)collect(g.scene);// 模板与克隆共用几何体；模板自带的原始材质也一并释放
   actors?.dispose();sea.dispose();ponds.dispose();
   gs.forEach(g=>g.dispose());ms.forEach(m=>{Object.values(m).forEach(v=>{if(v instanceof T.Texture)v.dispose();});m.dispose();});
   if(cards)Object.values(cards).forEach(t=>t.dispose());
   fibre.dispose();if(scene.background instanceof T.Texture)scene.background.dispose();
   renderer.dispose();host.replaceChildren();};
 },[]);
 return <><div className="island" ref={mount} aria-label="可旋转、缩放和点击地块的三维生态岛"/>{status&&<div className="scene-status" role="status">{status}</div>}</>;
}
