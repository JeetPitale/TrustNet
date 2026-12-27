import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AgentDNA, StationId } from '../../types/trustnet';
import type { CharacterRig } from './VoxelCharacterBuilder';
import { ISLAND_COORDS, type CampusEnvironment } from './VoxelCampusBuilder';

const REQUIRED = [
  'paradox','atlas_research','quanta_calc','sentinel_verify','paradox_hq',
  'research_lab','analytics_center','security_lab','island_hq','island_specialist',
  'bridge','portal_gold','portal_cyan'
] as const;
const OPTIONAL = ['oak_tree','sakura_tree','lantern','flower_patch','waterfall','collaboration_table','optional_lyra','optional_orion','optional_build_studio','workstation','chair','stone_steps'] as const;
export type AssetName = typeof REQUIRED[number] | typeof OPTIONAL[number];
export type CampusAssets = Map<AssetName, THREE.Group>;

let preload: Promise<CampusAssets> | undefined;
export function loadCampusAssets(): Promise<CampusAssets> {
  if (preload) return preload;
  const loader = new GLTFLoader();
  const assets: CampusAssets = new Map();
  const load = async (name: AssetName) => {
    const result = await loader.loadAsync('/3D_Model/' + name + '.glb');
    assets.set(name,result.scene);
  };
  preload = (async () => {
    await Promise.all(REQUIRED.map(load));
    // Missing decorative files must not prevent the functional campus.
    await Promise.allSettled(OPTIONAL.map(load));
    return assets;
  })().catch(err => { preload=undefined; throw err; });
  return preload;
}

// Static buildings and terrain contain many small voxels. Merge by material to
// keep the GPU draw-call count manageable. This only applies to static assets.
const mergedCache = new WeakMap<THREE.Group, THREE.Group>();
function staticTemplate(master: THREE.Group): THREE.Group {
  const cached = mergedCache.get(master);
  if (cached) return cached;
  master.updateMatrixWorld(true);
  const out = new THREE.Group();
  const bins = new Map<string,{material:THREE.Material,geometries:THREE.BufferGeometry[]}>();
  const reverse = master.matrixWorld.clone().invert();
  master.traverse(o => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(reverse.clone().multiply(o.matrixWorld));
    // Model materials are self-contained color materials; standardize attributes.
    for(const attr of Object.keys(g.attributes)) if(!['position','normal'].includes(attr))g.deleteAttribute(attr);
    if(!g.getAttribute('normal'))g.computeVertexNormals();
    const key=o.material.uuid;
    if(!bins.has(key))bins.set(key,{material:o.material,geometries:[]});
    bins.get(key)!.geometries.push(g);
  });
  for(const {material,geometries} of bins.values()){
    const g=mergeGeometries(geometries,false);
    if(g){
      const m=new THREE.Mesh(g,material.clone());
      m.castShadow=true;m.receiveShadow=true;out.add(m);
    }
    geometries.forEach(g=>g.dispose());
  }
  mergedCache.set(master,out);return out;
}
// Clone geometry and material so disposing the current Scene never destroys a cached template.
function instance(master:THREE.Group,staticMesh=false):THREE.Group {
  const out=(staticMesh?staticTemplate(master):master).clone(true);
  const clonedMaterials=new Map<THREE.Material,THREE.Material>();
  out.traverse(o=>{
    if(o instanceof THREE.Mesh){
      o.geometry=o.geometry.clone();
      const copy=(m:THREE.Material)=>{
        let n=clonedMaterials.get(m);if(!n){n=m.clone();clonedMaterials.set(m,n);}return n;
      };
      o.material=Array.isArray(o.material)?o.material.map(copy):copy(o.material);
      o.castShadow=true;o.receiveShadow=true;
    }
  });
  return out;
}

function addAsset(parent:THREE.Object3D,assets:CampusAssets,name:AssetName,position:THREE.Vector3,scale=1,angle=0,staticMesh=true){
  const master=assets.get(name);if(!master)return null;
  const obj=instance(master,staticMesh);obj.name=name;obj.position.copy(position);obj.scale.setScalar(scale);obj.rotation.y=angle;parent.add(obj);return obj;
}
const v=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
export function buildAssetCampus(scene:THREE.Scene,assets:CampusAssets):CampusEnvironment {
  const stationGroups = new Map<StationId,THREE.Group>();
  const portalBeams = new Map<StationId,THREE.Mesh>();
  const portalRings = new Map<StationId,THREE.Mesh>();
  const portalHoverRings = new Map<StationId,THREE.Mesh>();
  const portalSparkles:CampusEnvironment['portalSparkles']=[];
  const floor=.044;
  // Terrain roots are entirely separate, and the bridge meshes alone span the gaps.
  addAsset(scene,assets,'island_hq',v(0,0,-1.02));
  addAsset(scene,assets,'island_specialist',v(-7.4,0,-2.25));
  addAsset(scene,assets,'island_specialist',v(7.4,0,-2.25));
  addAsset(scene,assets,'island_specialist',v(5.05,0,4.82),1.05);
  for (const [id,name,pos] of [
    ['paradox-hq','paradox_hq',v(0,floor,-3.05)],
    ['research-lab','research_lab',v(-7.45,floor,-3.34)],
    ['analytics-center','analytics_center',v(7.45,floor,-3.34)],
    ['security-lab','security_lab',v(5.05,floor,3.62)],
  ] as const) {
    const g=new THREE.Group();g.userData.stationId=id;scene.add(g);
    addAsset(g,assets,name,pos,id==='paradox-hq'?1:.91);
    stationGroups.set(id,g);
  }
  function bridge(a:THREE.Vector3,b:THREE.Vector3){
    const d=b.clone().sub(a);
    const obj=addAsset(scene,assets,'bridge',a.clone().add(b).multiplyScalar(.5),.93,Math.atan2(d.x,d.z));
    if(obj)obj.scale.z=d.length()/2.54;
  }
  bridge(v(-5.0,.04,-1.80),v(-3.23,.04,-1.0));
  bridge(v(3.23,.04,-1.0),v(5.0,.04,-1.8));
  bridge(v(2.05,.04,1.78),v(3.70,.04,2.68));
  for (const [name,pos,scale] of [
    ['oak_tree',v(-9.25,floor,-3.83),.72],
    ['sakura_tree',v(9.25,floor,-3.83),.72],
    ['sakura_tree',v(-2.64,floor,-3.1),.72],
    ['oak_tree',v(2.64,floor,-3.1),.72],
    ['sakura_tree',v(6.96,floor,3.5),.65],
    ['lantern',v(-2.1,floor,.78),.75],
    ['lantern',v(2.2,floor,.80),.75],
    ['flower_patch',v(-2.72,floor,1.20),.78],
    ['flower_patch',v(-9.2,floor,-.45),.7],
    ['flower_patch',v(9.1,floor,-.5),.7],
    ['flower_patch',v(7.16,floor,6.0),.65],
    ['waterfall',v(-2.3,0,1.82),1],
    ['collaboration_table',v(0,floor,-1.52),.88],
  ] as const) addAsset(scene,assets,name,pos,scale);
  for(const id of Object.keys(ISLAND_COORDS) as StationId[]){
    const color=id==='paradox-hq'?'#F7E51C':'#00E5F0';
    const p=ISLAND_COORDS[id].portalPos.clone().add(v(0,.04,0));
    addAsset(scene,assets,id==='paradox-hq'?'portal_gold':'portal_cyan',p,.89);
    // GLB portal is the physical art asset. Existing animation targets remain
    // intentionally separate overlays, so a real SSE flash still drives them.
    const beam=new THREE.Mesh(new THREE.CylinderGeometry(.38,.38,1.3,24,1,true),
      new THREE.MeshBasicMaterial({color,transparent:true,opacity:.12,depthWrite:false,side:THREE.DoubleSide}));
    beam.position.copy(p).add(v(0,.76,0));scene.add(beam);portalBeams.set(id,beam);
    const pad=new THREE.Mesh(new THREE.TorusGeometry(.43,.03,8,30),new THREE.MeshBasicMaterial({color}));
    pad.rotation.x=-Math.PI/2;pad.position.copy(p).add(v(0,.22,0));scene.add(pad);portalRings.set(id,pad);
    // Moving ring uses a local y pivot exactly as expected by the animation loop.
    const g=new THREE.Group();g.position.copy(p);scene.add(g);
    const hover=new THREE.Mesh(new THREE.TorusGeometry(.39,.022,8,24),new THREE.MeshBasicMaterial({color}));
    hover.rotation.x=-Math.PI/2;hover.position.y=.75;g.add(hover);portalHoverRings.set(id,hover);
    for(let i=0;i<3;i++){
      const sp=new THREE.Mesh(new THREE.BoxGeometry(.06,.06,.06),new THREE.MeshBasicMaterial({color}));
      const b=p.clone().add(v(Math.cos(i*2.09)*.38,.35+i*.24,Math.sin(i*2.09)*.38));
      sp.position.copy(b);scene.add(sp);portalSparkles.push({mesh:sp,basePos:b,phase:i*1.6});
    }
  }
  const ring=new THREE.Mesh(new THREE.TorusGeometry(.76,.028,8,32),
    new THREE.MeshStandardMaterial({color:'#00E5F0',emissive:'#00E5F0',emissiveIntensity:.50}));
  ring.rotation.x=-Math.PI/2;ring.position.set(0,.58,-1.52);scene.add(ring);
  return {stationGroups,portalBeams,portalRings,portalHoverRings,portalSparkles,hqCollabRing:ring};
}
const byId:Record<string,AssetName> = {
  'agent-paradox':'paradox','agent-atlas-research':'atlas_research',
  'agent-quanta-calc':'quanta_calc','agent-sentinel-verify':'sentinel_verify',
  'agent-lyra-arch':'optional_lyra','agent-nova-scout':'optional_orion',
};
function wrapperForEye(parent:THREE.Object3D,eye:THREE.Object3D|undefined) {
  const w=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({visible:false}));
  if(eye?.parent){
    const p=eye.parent;w.position.copy(eye.position);p.add(w);eye.position.set(0,0,0);w.add(eye);
  }else parent.add(w);
  return w;
}
export function buildAssetCharacter(agent:AgentDNA,assets:CampusAssets):CharacterRig|null {
  const name=byId[agent.id];
  const original=name&&assets.get(name); if(!original)return null;
  const root=instance(original);root.userData.agentId=agent.id;
  // glTF loader may sanitize Blender suffixes. Prefer exact normalized pivot names.
  const find=(k:string)=>root.getObjectByName(k)??root.getObjectByProperty('name',k);
  const head=find('head'),leftArm=find('leftArm'),rightArm=find('rightArm'),leftLeg=find('leftLeg'),rightLeg=find('rightLeg');
  if(!head||!leftArm||!rightArm||!leftLeg||!rightLeg)return null;
  head.userData.restY=head.position.y;
  const pupils:THREE.Object3D[]=[];
  head.traverse(o=>{if(o.name.startsWith('Pupil'))pupils.push(o);});
  const eyes=[wrapperForEye(head,pupils[0]),wrapperForEye(head,pupils[1])];
  const bodyMatList:THREE.MeshStandardMaterial[]=[];
  const seen=new Set<THREE.Material>();
  root.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(m instanceof THREE.MeshStandardMaterial&&!seen.has(m)){seen.add(m);bodyMatList.push(m);}
    }
  });
  const statusRing=new THREE.Mesh(new THREE.RingGeometry(.43,.50,32),
    new THREE.MeshBasicMaterial({color:'#22C55E',side:THREE.DoubleSide}));
  statusRing.rotation.x=-Math.PI/2;statusRing.position.y=.015;root.add(statusRing);
  const cage=new THREE.Mesh(new THREE.BoxGeometry(1.12,2.25,1.12),
    new THREE.MeshBasicMaterial({color:'#FF3B5C',wireframe:true,transparent:true,opacity:.9}));
  cage.position.y=1.125;cage.visible=agent.isQuarantined;root.add(cage);
  return {root,head:head as THREE.Group,leftArm:leftArm as THREE.Group,rightArm:rightArm as THREE.Group,
    leftLeg:leftLeg as THREE.Group,rightLeg:rightLeg as THREE.Group,eyeL:eyes[0],eyeR:eyes[1],statusRing,cage,bodyMatList};
}

