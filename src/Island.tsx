import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {type Snapshot,type Tool,random} from './simulation';
export interface IslandProps {snapshot:Snapshot;tool:Tool|null;planning:boolean;view:number;onCell:(id:number)=>void;onInspect:(text:string)=>void}
const height=(x:number,z:number)=>.75+Math.sin(x*.29)*.23+Math.cos(z*.35)*.23;
export default function Island(props:IslandProps){
 const mount=useRef<HTMLDivElement>(null),current=useRef(props);current.current=props;
 const [status,setStatus]=useState('正在搭建岛屿…');
 useEffect(()=>{
  const host=mount.current!;const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;let renderer:T.WebGLRenderer;
  try{renderer=new T.WebGLRenderer({antialias:true,alpha:false});}catch{setStatus('无法启动三维场景。请在支持 WebGL 的浏览器中打开，并启用硬件加速。');return;}
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;renderer.setClearColor('#6bafad');host.append(renderer.domElement);
  const scene=new T.Scene();scene.fog=new T.Fog('#6bafad',45,110);
  const camera=new T.PerspectiveCamera(42,1,.1,180);camera.position.set(27,30,34);
  const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,0,0);controls.enableDamping=true;controls.minDistance=9;controls.maxDistance=65;controls.maxPolarAngle=Math.PI*.47;
  scene.add(new T.HemisphereLight('#fffae7','#476957',2.5));const sun=new T.DirectionalLight('#fff0cb',3.4);sun.position.set(-15,30,10);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-25,right:25,top:25,bottom:-25,near:1,far:80});sun.shadow.bias=-.001;scene.add(sun);
  const mesh=(g:T.BufferGeometry,color:string,parent:T.Object3D=scene)=>{const m=new T.Mesh(g,new T.MeshStandardMaterial({color,roughness:.9,flatShading:true}));m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
  const sea=mesh(new T.PlaneGeometry(250,250),'#6caeae');sea.rotation.x=-Math.PI/2;sea.position.y=-.22;sea.castShadow=false;
  const coast=mesh(new T.CylinderGeometry(13.7,15,1.25,15),'#dec79d');coast.position.y=-.05;
  const groundGeo=new T.CircleGeometry(12.3,48);groundGeo.rotateX(-Math.PI/2);const pos=groundGeo.attributes.position;for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i);pos.setY(i,height(x,z));}groundGeo.computeVertexNormals();const ground=mesh(groundGeo,'#9daa6c');ground.userData.land=true;
  const patches:T.Mesh[]=[];for(const c of props.snapshot.cells){const p=mesh(new T.CircleGeometry(1.62,6),'#91a85b');p.rotation.x=-Math.PI/2;p.position.set(c.x*2.7,height(c.x*2.7,c.z*2.7)+.025,c.z*2.7);p.userData.cell=c.id;patches.push(p);}
  const waters=new T.Group();scene.add(waters);
  const ring=mesh(new T.RingGeometry(1.25,1.39,40),'#fff8cf');ring.rotation.x=-Math.PI/2;ring.visible=false;ring.castShadow=false;
  const pier=mesh(new T.BoxGeometry(2,.25,5),'#997857');pier.position.set(1,.28,13.6);
  const tent=new T.Group();scene.add(tent);const cloth=mesh(new T.ConeGeometry(1.8,2.3,3),'#e6a252',tent);cloth.rotation.y=Math.PI/2;cloth.position.y=1.15;tent.position.set(-8,height(-8,5),5);const door=mesh(new T.PlaneGeometry(.7,1.2),'#493f33',tent);door.position.set(.05,.7,.91);
  const loader=new GLTFLoader();let disposed=false;const mixers=new Map<number,T.AnimationMixer>();const actors=new Map<number,T.Group>();const targets=new Map<number,T.Vector3>();let templates:Record<string,{scene:T.Group;animations:T.AnimationClip[]}>={};
  const normalize=(obj:T.Object3D,size:number)=>{const box=new T.Box3().setFromObject(obj),s=box.getSize(new T.Vector3());obj.scale.multiplyScalar(size/Math.max(s.y,.001));const b=new T.Box3().setFromObject(obj);obj.position.y-=b.min.y;obj.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=true;o.receiveShadow=true;}});};
  const asset=(name:string)=>loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}`);
  Promise.all([asset('Deer.gltf'),asset('Wolf.gltf')]).then(([deer,wolf])=>{if(disposed)return;templates={deer,wolf};last=undefined;setStatus('');sync();}).catch(()=>setStatus('动物模型未能载入。请检查本地模型文件，然后刷新页面。'));
  const scenery=[['tree_oak.glb',3.3],['tree_pineRoundA.glb',3.7],['rock_largeA.glb',1.5],['plant_bush.glb',.6]] as const;
  scenery.forEach(([file,size],k)=>asset(file).then(g=>{if(disposed)return;for(let i=0;i<(k<2?8:7);i++){const angle=(i/(k<2?8:7)*Math.PI*2)+k*.32;const r=k<2?10.8:11.7;const obj=g.scene.clone(true);normalize(obj,size*(.75+random(2,k,i)*.5));obj.position.add(new T.Vector3(Math.cos(angle)*r,height(Math.cos(angle)*r,Math.sin(angle)*r),Math.sin(angle)*r));obj.rotation.y=i*1.7;scene.add(obj);}}).catch(()=>{}));
  asset('canoe.glb').then(g=>{if(disposed)return;normalize(g.scene,.6);g.scene.position.add(new T.Vector3(3,-.1,14.3));scene.add(g.scene);}).catch(()=>{});
  let last:Snapshot|undefined,lastView=-1;
  function sync(){const s=current.current.snapshot;if(last===s)return;last=s;
   patches.forEach((p,i)=>{(p.material as T.MeshStandardMaterial).color.set('#b5a276').lerp(new T.Color('#779a4f'),s.cells[i].grass);});
   waters.children.slice().forEach(o=>{waters.remove(o);if(o instanceof T.Mesh){o.geometry.dispose();(o.material as T.Material).dispose();}});
   for(const c of s.cells.filter(c=>c.water)){const p=mesh(new T.CircleGeometry(.43,16),'#63c7ca',waters);p.rotation.x=-Math.PI/2;p.position.set(c.x*2.7,height(c.x*2.7,c.z*2.7)+.05,c.z*2.7);}
   const ids=new Set(s.animals.map(a=>a.id));for(const [id,obj]of actors)if(!ids.has(id)){scene.remove(obj);mixers.get(id)?.stopAllAction();mixers.delete(id);actors.delete(id);targets.delete(id);}
   for(const a of s.animals){if(!templates[a.species])continue;const c=s.cells[a.cell],x=c.x*2.7+(random(1,0,a.id)-.5)*1.6,z=c.z*2.7+(random(1,1,a.id)-.5)*1.6;const target=new T.Vector3(x,height(x,z)+.06,z);targets.set(a.id,target);
    if(!actors.has(a.id)){const root=new T.Group(),model=clone(templates[a.species].scene);normalize(model,a.species==='deer'?1.25:.8);root.add(model);root.position.copy(target);root.userData.animal=a.id;scene.add(root);actors.set(a.id,root);const mixer=new T.AnimationMixer(model);const clip=templates[a.species].animations.find(c=>c.name==='Walk');if(clip)mixer.clipAction(clip).play();mixers.set(a.id,mixer);}
   }
   sun.color.set(s.weather==='drought'?'#ffd79c':s.weather==='rain'?'#ddeafa':'#fff0cb');sun.intensity=s.weather==='rain'?2:3.4;
  }
  const rainGeo=new T.BufferGeometry(),rainPos=new Float32Array(450*3);for(let i=0;i<450;i++){rainPos[i*3]=(random(4,0,i)-.5)*30;rainPos[i*3+1]=random(4,1,i)*18;rainPos[i*3+2]=(random(4,2,i)-.5)*30;}rainGeo.setAttribute('position',new T.BufferAttribute(rainPos,3));const rain=new T.Points(rainGeo,new T.PointsMaterial({color:'#dbf4f4',size:.06,transparent:true,opacity:.65}));scene.add(rain);
  const ray=new T.Raycaster(),pointer=new T.Vector2();let down={x:0,y:0};
  function hit(e:PointerEvent){const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);ray.setFromCamera(pointer,camera);return ray.intersectObjects([...patches,...actors.values(),ground],true);}
  const onDown=(e:PointerEvent)=>{down={x:e.clientX,y:e.clientY};};
  const onMove=(e:PointerEvent)=>{if(!current.current.planning||!current.current.tool){ring.visible=false;return;}const h=hit(e).find(h=>h.object.userData.cell!==undefined);ring.visible=!!h;if(h)ring.position.copy(h.object.position).add(new T.Vector3(0,.07,0));};
  const onUp=(e:PointerEvent)=>{if(e.button!==0||Math.hypot(e.clientX-down.x,e.clientY-down.y)>6)return;const hits=hit(e);if(current.current.planning&&current.current.tool){const h=hits.find(h=>h.object.userData.cell!==undefined);current.current.onCell(h?h.object.userData.cell:-1);return;}
   for(const h of hits){let o:T.Object3D|null=h.object;while(o&&o.userData.animal===undefined)o=o.parent;if(o){const a=current.current.snapshot.animals.find(a=>a.id===o!.userData.animal);if(a){current.current.onInspect(`${a.species==='deer'?'鹿':'狼'} #${a.id+1} · 能量 ${a.energy.toFixed(1)} · 位于地块 ${a.cell+1}`);return;}}if(h.object.userData.cell!==undefined){const c=current.current.snapshot.cells[h.object.userData.cell];current.current.onInspect(`地块 ${c.id+1} · 草地覆盖 ${Math.round(c.grass*100)}%${c.water?' · 水源覆盖区':''}`);return;}}
  };
  renderer.domElement.addEventListener('pointerdown',onDown);renderer.domElement.addEventListener('pointermove',onMove);renderer.domElement.addEventListener('pointerup',onUp);
  const resize=()=>{renderer.setSize(host.clientWidth,host.clientHeight);camera.aspect=host.clientWidth/Math.max(1,host.clientHeight);camera.updateProjectionMatrix();};const observer=new ResizeObserver(resize);observer.observe(host);resize();let frame=0,lastFrame=performance.now();
  const tick=()=>{frame=requestAnimationFrame(tick);const now=performance.now(),dt=Math.min((now-lastFrame)/1000,.06);lastFrame=now;if(document.hidden)return;sync();if(lastView!==current.current.view){lastView=current.current.view;camera.position.set(...(lastView%2===0?[27,30,34]:[14,6,17]) as [number,number,number]);controls.target.set(0,0,0);}
   for(const [id,obj]of actors){const target=targets.get(id)!;const d=obj.position.distanceTo(target);if(d>.04){const angle=Math.atan2(target.x-obj.position.x,target.z-obj.position.z);obj.rotation.y=angle;obj.position.lerp(target,reduced?1:Math.min(1,dt*2.7));}if(!reduced)mixers.get(id)?.update(dt*(d>.04?1:.12));}
   rain.visible=!reduced&&current.current.snapshot.weather==='rain';if(rain.visible){for(let i=0;i<450;i++){rainPos[i*3+1]-=dt*9;if(rainPos[i*3+1]<0)rainPos[i*3+1]=18;}rainGeo.attributes.position.needsUpdate=true;}controls.update();renderer.render(scene,camera);
  };tick();
  return()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();controls.dispose();renderer.domElement.removeEventListener('pointerdown',onDown);renderer.domElement.removeEventListener('pointermove',onMove);renderer.domElement.removeEventListener('pointerup',onUp);mixers.forEach(m=>m.stopAllAction());const gs=new Set<T.BufferGeometry>(),ms=new Set<T.Material>();scene.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Points){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);}});gs.forEach(g=>g.dispose());ms.forEach(m=>{Object.values(m).forEach(v=>{if(v instanceof T.Texture)v.dispose();});m.dispose();});renderer.dispose();host.replaceChildren();};
 },[]);
 return <><div className="island" ref={mount} aria-label="可旋转、缩放和点击地块的三维生态岛"/>{status&&<div className="scene-status" role="status">{status}</div>}</>;
}
