import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { modelLibrary, parse, disposeScene } from './model-library.js?v=3';
const $=id=>document.getElementById(id);
const dialog=$('assembly'), root=new THREE.Group(), parts=[];
const fields=['x','y','z','rx','ry','rz'];
let renderer,camera,orbit,observer,frame,scene,busy=false;
const say=s=>$('as-status').textContent=s;
const current=()=>parts.find(p=>p.id===$('as-parts').value);
function sync(id=current()?.id){
  $('as-parts').replaceChildren(...parts.map(p=>new Option(p.name,p.id)));
  if(parts.some(p=>p.id===id))$('as-parts').value=id;
  const p=current();
  $('as-transform').disabled=!p||busy;
  for(const [i,k] of fields.entries())$('as-'+k).value=p?(i<3?p.node.position.toArray()[i]:THREE.MathUtils.radToDeg(p.node.rotation.toArray()[i])):'';
  $('as-remove').disabled=busy||!p;
  $('as-add').disabled=busy||!$('as-model').value;
  for(const k of ['new','save','export','file','model','parts','close'])$('as-'+k).disabled=busy;
  $('as-export').disabled=busy||!parts.length;
}
async function run(fn){if(busy)return;busy=true;sync();try{await fn();}catch(e){say(e.message||String(e));}finally{busy=false;sync();}}
async function models(){const records=await modelLibrary.list();$('as-model').replaceChildren(...records.sort((a,b)=>a.name.localeCompare(b.name,'sv')).map(r=>new Option(r.name,r.id)));sync();}
function fit(){
  if(!camera)return;
  const b=new THREE.Box3().setFromObject(root), c=b.isEmpty()?new THREE.Vector3():b.getCenter(new THREE.Vector3()), s=b.isEmpty()?1:Math.max(b.getSize(new THREE.Vector3()).length(),.01);
  orbit.target.copy(c);camera.position.copy(c).add(new THREE.Vector3(1,.7,1).normalize().multiplyScalar(s*2));camera.near=Math.max(s/10000,.00001);camera.far=Math.max(s*100,10);camera.updateProjectionMatrix();orbit.update();
}
function start(){
  const host=$('as-preview');scene=new THREE.Scene();scene.background=new THREE.Color('#101e18');scene.add(root);
  scene.add(new THREE.HemisphereLight(0xffffff,0x555555,2));
  const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(3,5,4);scene.add(light);
  camera=new THREE.PerspectiveCamera(45,1,.001,1000);renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));host.appendChild(renderer.domElement);
  orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=true;
  const resize=()=>{const w=Math.max(host.clientWidth,1),h=Math.max(host.clientHeight,1);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};observer=new ResizeObserver(resize);observer.observe(host);resize();fit();
  function draw(){orbit.update();renderer.render(scene,camera);frame=requestAnimationFrame(draw);}draw();
}
function stop(){cancelAnimationFrame(frame);observer?.disconnect();orbit?.dispose();renderer?.dispose();renderer?.domElement.remove();scene?.remove(root);renderer=null;camera=null;orbit=null;}
async function load(modelId,position=[0,0,0],rotation=[0,0,0]){
  const record=await modelLibrary.get(modelId);if(!record)throw Error('En modell saknas i det lokala biblioteket: '+modelId);
  const gltf=await parse(await record.blob.arrayBuffer()),node=new THREE.Group();node.name=record.name;node.add(gltf.scene);node.position.fromArray(position);node.rotation.set(...rotation);
  return {id:crypto.randomUUID(),modelId,name:record.name,node};
}
function clear(){for(const p of parts){root.remove(p.node);disposeScene(p.node);}parts.length=0;sync();}
function download(data,name,type){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function name(){return $('as-name').value.trim().replace(/[\\/:*?"<>|]/g,'_')||'sammansatt-modell';}
$('open-assembly').addEventListener('click',()=>{if(dialog.open)return;dialog.showModal();run(async()=>{start();await models();say('Välj en modell från biblioteket.');});});
$('as-close').addEventListener('click',()=>dialog.close());
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
dialog.addEventListener('close',stop);
$('as-model').addEventListener('change',()=>sync());
$('as-parts').addEventListener('change',()=>sync());
$('as-add').addEventListener('click',()=>run(async()=>{const p=await load($('as-model').value);parts.push(p);root.add(p.node);sync(p.id);fit();say('Modellen har lagts till.');}));
$('as-remove').addEventListener('click',()=>{const p=current();if(!p)return;root.remove(p.node);disposeScene(p.node);parts.splice(parts.indexOf(p),1);sync();});
for(const [i,k] of fields.entries())$('as-'+k).addEventListener('change',e=>{const p=current(),v=e.target.valueAsNumber;if(!p||!Number.isFinite(v)){sync();return;}if(i<3)p.node.position.setComponent(i,v);else p.node.rotation[['x','y','z'][i-3]]=THREE.MathUtils.degToRad(v);});
$('as-fit').addEventListener('click',fit);
$('as-new').addEventListener('click',()=>{if(!parts.length||confirm('Töm arbetsytan?')){clear();fit();say('Nytt projekt.');}});
$('as-save').addEventListener('click',()=>{download(JSON.stringify({version:1,name:$('as-name').value,parts:parts.map(p=>({modelId:p.modelId,position:p.node.position.toArray(),rotation:p.node.rotation.toArray().slice(0,3)}))},null,2),name()+'.json','application/json');say('Projektfil sparad.');});
$('as-file').addEventListener('change',e=>{const file=e.target.files[0];e.target.value='';if(!file)return;run(async()=>{const data=JSON.parse(await file.text());const valid=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);if(data.version!==1||!Array.isArray(data.parts)||data.parts.length>100||!data.parts.every(p=>typeof p.modelId==='string'&&valid(p.position)&&valid(p.rotation)))throw Error('Ogiltig projektfil.');const staged=[];try{for(const p of data.parts)staged.push(await load(p.modelId,p.position,p.rotation));}catch(e){for(const p of staged)disposeScene(p.node);throw e;}clear();for(const p of staged){parts.push(p);root.add(p.node);}$('as-name').value=typeof data.name==='string'?data.name.slice(0,120):'sammansatt-modell';sync();fit();say('Projekt öppnat.');});});
$('as-export').addEventListener('click',()=>run(async()=>{const binary=await new GLTFExporter().parseAsync(root,{binary:true});download(binary,name()+'.glb','model/gltf-binary');say('GLB exporterad.');}));
sync();
