import * as THREE from 'three';
import type { AgentDNA, StationId } from '../../types/trustnet';
import { drawTrustNetCube } from '../TrustNetLogo';

export interface PortalSparkle {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  phase: number;
}

export type VisualStationId = StationId | 'strategy-island' | 'build-island' | 'audit-island';

export interface CampusEnvironment {
  stationGroups: Map<VisualStationId, THREE.Group>;
  portalBeams: Map<VisualStationId, THREE.Mesh>;
  portalRings: Map<VisualStationId, THREE.Mesh>;
  portalHoverRings: Map<VisualStationId, THREE.Mesh>;
  portalSparkles: PortalSparkle[];
  hqCollabRing: THREE.Mesh | null;
}

/**
 * Exact platform surface Y height per island and uncluttered world waypoints
 * so characters always stand visibly on solid ground outside signs and walls.
 */
export const ISLAND_COORDS: Record<StationId, {
  surfaceY: number;
  portalPos: THREE.Vector3;
  idlePos: THREE.Vector3;
  facingAngle: number;
}> = {
  'paradox-hq': {
    surfaceY: 0,
    portalPos: new THREE.Vector3(-3.28, 0, 1.35),
    idlePos: new THREE.Vector3(-0.20, 0, 0.72),
    facingAngle: 0.22,
  },
  'research-lab': {
    surfaceY: 0,
    portalPos: new THREE.Vector3(-6.87, 0, -2.42),
    idlePos: new THREE.Vector3(-8.43, 0, -0.70),
    facingAngle: 0.22,
  },
  'analytics-center': {
    surfaceY: 0,
    portalPos: new THREE.Vector3(6.80, 0, -2.42),
    idlePos: new THREE.Vector3(7.92, 0, -0.70),
    facingAngle: 0.22,
  },
  'security-lab': {
    surfaceY: 0,
    portalPos: new THREE.Vector3(4.35, 0, 6.03),
    idlePos: new THREE.Vector3(6.10, 0, 6.63),
    facingAngle: 0.22,
  },
};

// Visual satellite locations do not change backend station IDs or access control.
export const VISUAL_ISLAND_COORDS: Record<VisualStationId, (typeof ISLAND_COORDS)[StationId]> = {
  ...ISLAND_COORDS,
  'strategy-island': {surfaceY:0,portalPos:new THREE.Vector3(4.15,0,-6.98),idlePos:new THREE.Vector3(5.03,0,-7.60),facingAngle:.22},
  'build-island': {surfaceY:0,portalPos:new THREE.Vector3(-4.40,0,6.03),idlePos:new THREE.Vector3(-6.15,0,6.63),facingAngle:.22},
  'audit-island': {surfaceY:0,portalPos:new THREE.Vector3(10.48,0,5.63),idlePos:new THREE.Vector3(11.75,0,5.85),facingAngle:.22},
};

export function visualStationFor(agent: AgentDNA, station: StationId, expanded=false): VisualStationId {
  if(!expanded)return station;
  if(agent.isQuarantined)return 'audit-island';
  if(station!==agent.homeStation)return station;
  if(agent.id==='agent-nova-scout'||agent.id==='agent-lyra-arch')return 'strategy-island';
  if(agent.id==='agent-forge-core')return 'build-island';
  if(agent.id==='agent-aegis-audit')return 'audit-island';
  return station;
}

export const HQ_COLLAB_CENTER = new THREE.Vector3(0, 0, -1.15);
export const PARADOX_ANALYZING_POS = new THREE.Vector3(0.35, 0, -2.85);
export const PARADOX_SUPERVISING_POS = new THREE.Vector3(0, 0, -2.28);

export function getHqCollabSlot(agent: AgentDNA, allAgents: AgentDNA[]): THREE.Vector3 {
  const collaborators = allAgents.filter(a => a.id !== 'agent-paradox' &&
    !a.isQuarantined && a.currentStation === 'paradox-hq').map(a => a.id).sort();
  const idx = Math.max(0, collaborators.indexOf(agent.id));
  const slots = [
    new THREE.Vector3(-1.90, 0, -1.05),
    new THREE.Vector3(1.90, 0, -1.05),
    new THREE.Vector3(-1.35, 0, 0.48),
    new THREE.Vector3(1.35, 0, 0.48),
  ];
  if (idx < slots.length) {
    return slots[idx].clone();
  }
  const angle = ((idx - slots.length) / Math.max(1, collaborators.length - slots.length)) * Math.PI * 2;
  return new THREE.Vector3(Math.cos(angle) * 2.25, 0, -1.05 + Math.sin(angle) * 1.85);
}

export function getIdleOrQuarantinePosition(agent: AgentDNA, allAgents: AgentDNA[], expanded=false): THREE.Vector3 {
  if (agent.isQuarantined) {
    const quarantined = allAgents.filter(a => a.isQuarantined);
    const idx = Math.max(0, quarantined.findIndex(a => a.id === agent.id));
    // Dedicated containment pad on Audit Outpost in expanded mode, Security Lab in fallback.
    return expanded
      ? new THREE.Vector3(12.85 + (idx % 2) * .65, 0, 5.70 - Math.floor(idx / 2) * .9)
      : new THREE.Vector3(7.65 + (idx % 2) * 0.75, 0, 6.53 - Math.floor(idx / 2) * 0.75);
  }
  if (agent.id === 'agent-paradox' && agent.workflowState === 'analyzing')
    return PARADOX_ANALYZING_POS.clone();
  if (agent.id === 'agent-paradox') {
    const anySummoned = allAgents.some(
      (a) => a.id !== 'agent-paradox' && !a.isQuarantined && a.currentStation === 'paradox-hq',
    );
    if (anySummoned) {
      return PARADOX_SUPERVISING_POS.clone();
    }
  }
  if(expanded){
    // Separate, non-overlapping standing locations for every existing citizen.
    if(agent.id==='agent-lyra-arch')return new THREE.Vector3(6.47,0,-7.60);
    if(agent.id==='agent-ledger-prime')return new THREE.Vector3(9.52,0,-0.72);
    return VISUAL_ISLAND_COORDS[visualStationFor(agent,agent.homeStation,true)].idlePos.clone();
  }
  // Fallback view can still show selected replacement agents without stacking them.
  const peers = allAgents.filter(a=>!a.isQuarantined&&a.homeStation===agent.homeStation&&a.currentStation===a.homeStation).map(a=>a.id).sort();
  const idx=Math.max(0,peers.indexOf(agent.id));
  return ISLAND_COORDS[agent.homeStation].idlePos.clone().add(new THREE.Vector3((idx%2)*.92,0,-Math.floor(idx/2)*.75));
}

function createSignTexture(
  title: string,
  bgHex: string,
  iconType: 'cube' | 'microscope' | 'chart' | 'shield',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#0A0A0A';
  ctx.lineWidth = 13;
  ctx.strokeRect(7, 7, canvas.width - 14, canvas.height - 14);

  ctx.fillStyle = '#0A0A0A';
  if (iconType === 'microscope') {
    ctx.fillRect(42, 28, 12, 42);
    ctx.fillRect(32, 70, 38, 10);
    ctx.fillRect(50, 26, 20, 11);
  } else if (iconType === 'chart') {
    ctx.fillRect(34, 60, 11, 24);
    ctx.fillRect(50, 42, 11, 42);
    ctx.fillRect(66, 28, 11, 56);
  } else if (iconType === 'shield') {
    ctx.beginPath();
    ctx.moveTo(56, 24);
    ctx.lineTo(78, 34);
    ctx.lineTo(73, 64);
    ctx.lineTo(56, 84);
    ctx.lineTo(39, 64);
    ctx.lineTo(34, 34);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#0A0A0A';
  ctx.font = 'bold 42px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, iconType === 'cube' ? 256 : 290, 58);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLogoPlaqueTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1E2430';
  ctx.fillRect(0, 0, 160, 160);
  drawTrustNetCube(ctx, 80, 80, 56);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createScreenTexture(kind: 'hq' | 'dna' | 'analytics' | 'security'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#091426';
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = kind === 'security' ? '#FF77BD' : '#00E5F0';
  ctx.lineWidth = 7;
  ctx.strokeRect(4, 4, 248, 152);

  if (kind === 'hq') {
    ctx.strokeStyle = '#00E5F0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(128, 80, 40, 0, Math.PI * 2);
    ctx.stroke();
    drawTrustNetCube(ctx, 128, 80, 26);
    ctx.fillStyle = '#7BFFB1';
    ctx.fillRect(22, 22, 42, 9);
    ctx.fillRect(190, 126, 44, 11);
  } else if (kind === 'dna') {
    ctx.strokeStyle = '#00E5F0';
    ctx.lineWidth = 4;
    for (let x = 32; x <= 224; x += 24) {
      const y1 = 80 + Math.sin(x * 0.06) * 32;
      const y2 = 80 - Math.sin(x * 0.06) * 32;
      ctx.beginPath();
      ctx.moveTo(x, y1);
      ctx.lineTo(x, y2);
      ctx.stroke();
      ctx.fillStyle = x % 48 === 0 ? '#FF77BD' : '#F5FF00';
      ctx.beginPath();
      ctx.arc(x, y1, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y2, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'analytics') {
    const heights = [45, 86, 62, 108, 76, 120];
    heights.forEach((h, i) => {
      ctx.fillStyle = i % 2 === 0 ? '#00E5F0' : '#F5FF00';
      ctx.fillRect(24 + i * 26, 134 - h, 18, h);
    });
    ctx.fillStyle = '#7BFFB1';
    ctx.beginPath();
    ctx.arc(210, 62, 25, 0, Math.PI * 1.45);
    ctx.lineTo(210, 62);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.strokeStyle = '#00E5F0';
    ctx.lineWidth = 5;
    ctx.strokeRect(36, 26, 184, 108);
    ctx.fillStyle = '#FF4D6D';
    ctx.beginPath();
    ctx.moveTo(128, 42);
    ctx.lineTo(156, 56);
    ctx.lineTo(150, 92);
    ctx.lineTo(128, 114);
    ctx.lineTo(106, 92);
    ctx.lineTo(100, 56);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addBlock(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

/** Four truly separate terrain meshes, with visible gaps and individual stations. */
export function buildCampusEnvironment(scene: THREE.Scene): CampusEnvironment {
  const stationGroups = new Map<VisualStationId, THREE.Group>();
  const portalBeams = new Map<VisualStationId, THREE.Mesh>();
  const portalRings = new Map<VisualStationId, THREE.Mesh>();
  const portalHoverRings = new Map<VisualStationId, THREE.Mesh>();
  const portalSparkles: PortalSparkle[] = [];
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (c: string) => {
    let m = mats.get(c);
    if (!m) { m = new THREE.MeshStandardMaterial({color:c, roughness:0.82}); mats.set(c,m); }
    return m;
  };
  const b = (g:THREE.Object3D,w:number,h:number,d:number,x:number,y:number,z:number,c:string,shadow=true) =>
    addBlock(g,w,h,d,x,y,z,mat(c),shadow,true);
  const light = (c:string) => new THREE.MeshBasicMaterial({color:c});
  const turf = '#43AE45', stone = '#8797AE', dark = '#4E5C76', cream = '#D6DEE7', wood = '#956943';

  // Irregular silhouette formed by a large core and stepped rock/grass edges.
  function island(id:StationId, x:number,z:number,w:number,d:number) {
    const g = new THREE.Group(); g.name='island-'+id; g.position.set(x,0,z);
    const bevel=.48;
    b(g,w-bevel,.24,d,0,-.12,0,turf,false);
    b(g,w,.24,d-bevel,0,-.12,0,turf,false);
    b(g,w-.18,.28,d-.18,0,-.36,0,'#7C5737');
    b(g,w-.55,.70,d-.55,0,-.82,0,stone);
    b(g,w-1.3,.68,d-1.3,0,-1.43,0,dark);
    // Edge detailing: staggered individual voxel strata instead of a single smooth cliff.
    const n=Math.floor((w-.8)/.64);
    for(let i=0;i<n;i++){
      const vx=(i-(n-1)/2)*.64;
      const h=.48+((i*5)%4)*.20;
      b(g,.61,h,.52,vx,-.47-h/2,d/2-.28,i%3===0?'#B0B9C8':'#77849A');
      if(i%3===1)b(g,.59,.17,.52,vx,-.125,d/2-.25,'#7AC752',false);
      if(i%4===0)b(g,.60,.20,.43,vx,.07,d/2-.20,'#65C54C',false);
      if(i>0&&i<n-1)b(g,.61,.52,.36,vx,-.83,-d/2+.16,'#68758D');
    }
    for(const side of [-1,1]){
      const m=Math.floor((d-.8)/.64);
      for(let j=0;j<m;j++){
        const vz=(j-(m-1)/2)*.64;
        const h=.44+(j%3)*.16;
        b(g,.46,h,.60,side*(w/2-.23),-.40-h/2,vz,j%2?'#93A1B6':'#78879D');
      }
    }
    scene.add(g); return g;
  }
  function tree(g:THREE.Object3D,x:number,z:number,pink=false,scale=.76) {
    const t=new THREE.Group(); t.position.set(x,0,z); t.scale.setScalar(scale);
    b(t,.29,1.1,.29,0,.55,0,'#815A36');
    const colors=pink?['#DC579B','#F480B4','#FFADD1']:['#27783C','#45A34D','#77CF59'];
    // A few individual leaf clusters, not a stacked pyramid.
    for(const [i,dx,dy,dz] of [[0,-.36,1.34,0],[1,.34,1.38,.05],[1,0,1.34,-.37],[2,-.08,1.82,-.02],[0,0,1.14,.29]])
      b(t,.84,.59,.80,dx,dy,dz,colors[i]);
    for(const [i,dx,dy,dz] of [[0,-.48,1.10,.22],[1,.42,1.13,-.15],[2,.14,2.03,.04],[2,-.36,1.63,.40],[1,.40,1.56,.32]])
      b(t,.44,.40,.43,dx,dy,dz,colors[i]);
    g.add(t);
  }
  function path(g:THREE.Object3D,x:number,z:number,w:number,d:number) {
    b(g,w,.045,d,x,.0225,z,cream,false);
    const cols=Math.max(1,Math.floor(w/.63)), rows=Math.max(1,Math.floor(d/.63));
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      if((i+j)%4===0) b(g,w/cols-.035,.015,d/rows-.035,x-w/2+(i+.5)*w/cols,.052,z-d/2+(j+.5)*d/rows,'#C7CDD6',false);
    }
  }
  function lamp(g:THREE.Object3D,x:number,z:number) {
    b(g,.13,.58,.13,x,.29,z,'#354051');
    addBlock(g,.24,.21,.24,x,.68,z,light('#FFF2A3'),false,false);
    b(g,.29,.075,.29,x,.82,z,'#354051');
  }
  function bridge(a:THREE.Vector3,c:THREE.Vector3) {
    const g=new THREE.Group(),mid=a.clone().add(c).multiplyScalar(.5),len=a.distanceTo(c);
    g.position.copy(mid); g.rotation.y=Math.atan2(c.x-a.x,c.z-a.z);
    const count=Math.ceil(len/.23),span=len/count;
    for(let i=0;i<count;i++)
      b(g,.91,.13,span-.022,0,-.065,-len/2+(i+.5)*span,i%3?'#AD8056':'#BF9164');
    for(const side of [-1,1]){
      b(g,.11,.12,len,side*.46,.08,0,'#744D35');
      for(let i=0;i<3;i++) b(g,.095,.25,.095,side*.46,.125,-len*.44+i*len*.44,'#744D35');
    }
    scene.add(g);
  }
  function portal(id:StationId, color:string) {
    const pos=ISLAND_COORDS[id].portalPos;
    const g=new THREE.Group();g.position.copy(pos);g.name='portal-'+id;scene.add(g);
    b(g,1.05,.09,1.05,0,.045,0,'#344053');
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.43,.05,8,32),light(color));
    ring.rotation.x=-Math.PI/2;ring.position.y=.10;g.add(ring);
    const beam=new THREE.Mesh(new THREE.CylinderGeometry(.39,.39,1.42,24,1,true),
      new THREE.MeshBasicMaterial({color,transparent:true,opacity:.12,depthWrite:false,side:THREE.DoubleSide}));
    beam.position.y=.76;g.add(beam);
    const rim=new THREE.Mesh(new THREE.TorusGeometry(.40,.035,8,30),light(color));
    rim.rotation.x=-Math.PI/2;rim.position.y=.8;g.add(rim);
    portalRings.set(id,ring);portalBeams.set(id,beam);portalHoverRings.set(id,rim);
    for(let i=0;i<3;i++){
      const sparkle=new THREE.Mesh(new THREE.BoxGeometry(.065,.065,.065),light(color));
      const basePos=pos.clone().add(new THREE.Vector3(Math.cos(i*2.09)*.38,.35+i*.27,Math.sin(i*2.09)*.38));
      sparkle.position.copy(basePos);scene.add(sparkle);portalSparkles.push({mesh:sparkle,basePos,phase:i*1.6});
    }
  }
  function sign(g:THREE.Object3D,text:string,c:string,icon:'cube'|'microscope'|'chart'|'shield',x:number,y:number,z:number,w:number) {
    b(g,w+.07,.52,.12,x,y,z-.07,'#10131B');
    const m=new THREE.Mesh(new THREE.PlaneGeometry(w,.46),new THREE.MeshBasicMaterial({map:createSignTexture(text,c,icon)}));
    m.position.set(x,y,z);g.add(m);
  }
  function screen(g:THREE.Object3D,kind:'hq'|'dna'|'analytics'|'security',x:number,y:number,z:number,w=1.05,rotation=0){
    const f=new THREE.Group();f.position.set(x,y,z);f.rotation.y=rotation;
    b(f,w+.09,.71,.10,0,0,0,'#1E2738');
    const m=new THREE.Mesh(new THREE.PlaneGeometry(w,.62),new THREE.MeshBasicMaterial({map:createScreenTexture(kind)}));
    m.position.z=.057;f.add(m);g.add(f);
  }
  function desk(g:THREE.Object3D,x:number,z:number,w=1.55){
    b(g,w,.1,.6,x,.56,z,'#E2E6EA');
    for(const a of [-1,1])for(const d of [-1,1])b(g,.085,.51,.085,x+a*(w/2-.08),.255,z+d*.23,'#566274');
  }
  function station(id:StationId,x:number,z:number,c:string,darker:string,label:string,kind:'dna'|'analytics'|'security',icon:'microscope'|'chart'|'shield'){
    const g=new THREE.Group();g.userData.stationId=id;g.position.set(x,0,z);
    // Open-front bay, back wall + side posts, no tall front wall to occlude agents.
    b(g,2.95,.14,1.7,0,.07,0,'#A5AFBE');
    b(g,2.80,1.65,.22,0,.83,-.66,c);
    b(g,.24,1.78,.22,-1.25,.89,.61,darker);
    b(g,.24,1.78,.22,1.25,.89,.61,darker);
    b(g,2.99,.17,1.52,0,1.87,-.04,c);
    // Layered ridge, window mullions, lintels and roof trim.
    for(const a of [-1,1]){
      b(g,.35,.15,.32,a*1.25,.20,.58,'#748398');
      b(g,.34,.12,.32,a*1.25,1.66,.58,'#E3ECF0');
      b(g,.12,1.42,.10,a*1.02,.87,-.48,'#44566E');
      b(g,.18,.12,1.47,a*1.38,1.90,-.04,'#DCE6ED');
    }
    b(g,2.86,.07,.09,0,1.97,.70,'#FBFBEB');
    b(g,2.54,.09,.63,0,2.14,-.28,darker);
    b(g,.12,.42,.12,-.84,2.22,-.42,'#35465C');
    b(g,.22,.10,.22,-.84,2.46,-.42,c);
    b(g,2.72,.10,1.25,0,2.0,-.08,darker);
    b(g,1.60,.13,.75,.22,2.12,-.23,c);
    for(const a of [-1,1])b(g,.11,.10,1.25,a*1.36,1.99,-.05,'#E7EDF0');
    sign(g,label,c,icon,0,1.79,.80,2.38);
    screen(g,kind,0,1.04,-.51,1.35);
    desk(g,0,-.25,1.68);
    if(kind==='dna'){
      for(let i=0;i<3;i++)b(g,.15,.20+i*.055,.15,-.60+i*.24,.66+i*.025,-.15,i%2?'#F8A6D0':'#20DCEB');
    }else{
      b(g,.55,.06,.28,0,.64,-.19,'#2B3545');
      for(let i=0;i<4;i++)b(g,.12,.025,.08,-.21+i*.14,.69,-.13,'#88E5EE',false);
    }
    scene.add(g);stationGroups.set(id,g);
  }

  const hq=island('paradox-hq',0,-0.78,8.45,7.40);
  path(hq,0,0.15,6.8,5.8);
  tree(hq,-3.48,-3.1,true,.68);tree(hq,3.48,-3.1,false,.68);
  lamp(hq,-2.35,2.25);lamp(hq,2.35,2.25);
  // A miniature waterfall on the outer cliff, away from standing space.
  const water=new THREE.MeshStandardMaterial({color:'#2DC6E6',roughness:.28,emissive:'#1084C7',emissiveIntensity:.12});
  addBlock(hq,.78,.045,.65,-2.95,.028,2.85,water,false,true);
  addBlock(hq,.76,1.22,.13,-2.95,-.62,3.70,water,false,false);
  for(let i=0;i<3;i++)addBlock(hq,.16,1.18-i*.12,.14,-3.2+i*.23,-.61,3.77,mat(i%2?'#30B8DF':'#6BD8EA'),false,false);
  addBlock(hq,.87,.10,.28,-2.95,-1.20,3.80,mat('#A9F3F4'),false,false);
  const HQ=new THREE.Group();HQ.userData.stationId='paradox-hq';
  const gray='#6C788D', hdark='#404E65', yellow='#F5DE27';
  // Command centre anchored toward the north of the expanded island; plaza opens south.
  b(HQ,4.4,.15,1.4,0,.075,-3.50,'#A8B4C4');
  b(HQ,4.3,1.62,.25,0,.81,-4.10,gray);
  for(let i=0;i<5;i++)b(HQ,.12,1.48,.12,-1.72+i*.86,.76,-3.94,'#8696AA');
  b(HQ,.42,1.86,.34,-2.02,.93,-3.7,hdark);
  b(HQ,.42,1.86,.34,2.02,.93,-3.7,hdark);
  for(const a of [-1,1]){
    b(HQ,.58,.16,.48,a*2.02,.19,-3.65,'#A1AEC4');
    b(HQ,.58,.14,.48,a*2.02,1.87,-3.65,'#A1AEC4');
    b(HQ,.52,.44,.48,a*1.78,2.02,-4.00,'#536780');
    b(HQ,.64,.13,.62,a*1.78,2.30,-4.00,yellow);
    b(HQ,.22,.54,.11,a*2.02,1.14,-3.49,'#19BFCE');
  }
  b(HQ,2.55,1.15,.72,0,2.16,-4.05,gray);
  b(HQ,2.78,.15,.85,0,2.78,-4.05,yellow);
  b(HQ,2.36,.11,.70,0,2.91,-4.05,'#BFC8D5');
  b(HQ,.11,.51,.11,-.9,3.21,-4.05,hdark);
  b(HQ,.20,.12,.20,-.9,3.51,-4.05,yellow);
  const logo=new THREE.Mesh(new THREE.BoxGeometry(.64,.64,.10),new THREE.MeshBasicMaterial({map:createLogoPlaqueTexture()}));
  logo.scale.setScalar(.82);logo.position.set(0,2.44,-3.60);HQ.add(logo);
  sign(HQ,'PARADOX HQ','#F5FF00','cube',0,1.90,-3.55,2.78);
  screen(HQ,'hq',-1.31,.97,-3.88,1.06,.16);
  screen(HQ,'hq',0,.97,-3.87,1.06);
  screen(HQ,'analytics',1.31,.97,-3.88,1.06,-.16);
  desk(HQ,0,-3.52,2.2);
  // Open-legged low table centered in the expanded collaboration plaza.
  const collabTop=new THREE.Mesh(new THREE.CylinderGeometry(.81,.81,.11,24),mat('#B6C1D0'));
  collabTop.position.set(0,.49,-1.15);collabTop.castShadow=true;HQ.add(collabTop);
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+Math.PI/4;b(HQ,.13,.44,.13,Math.cos(a)*.57,.22,-1.15+Math.sin(a)*.57,hdark);
  }
  const hqCollabRing=new THREE.Mesh(new THREE.TorusGeometry(.81,.033,8,32),new THREE.MeshStandardMaterial({color:'#00E5F0',emissive:'#00E5F0',emissiveIntensity:.55}));
  hqCollabRing.rotation.x=-Math.PI/2;hqCollabRing.position.set(0,.55,-1.15);HQ.add(hqCollabRing);
  b(HQ,.34,.03,.24,0,.58,-1.15,'#1D2939');
  b(HQ,.34,.23,.035,0,.70,-1.27,'#33AACE');
  scene.add(HQ);stationGroups.set('paradox-hq',HQ);

  const research=island('research-lab',-8.45,-2.15,4.8,4.4);
  path(research,.10,.25,3.9,3.25);tree(research,-1.75,-1.6,false,.68);
  lamp(research,-1.55,1.56);
  station('research-lab',-8.55,-3.25,'#41C8DD','#237B91','RESEARCH LAB','dna','microscope');

  const analytics=island('analytics-center',8.45,-2.15,4.8,4.4);
  path(analytics,-.10,.25,3.9,3.25);tree(analytics,1.75,-1.6,true,.68);
  lamp(analytics,1.55,1.56);
  station('analytics-center',8.55,-3.25,'#FFDA36','#B68D22','ANALYTICS','analytics','chart');

  const security=island('security-lab',5.95,5.75,5.1,4.25);
  path(security,0,.15,4.25,3.25);tree(security,1.80,-1.48,true,.63);
  lamp(security,-1.68,1.55);
  station('security-lab',5.98,4.58,'#F78CB8','#B84D83','SECURITY LAB','security','shield');

  // Connections end cleanly at expanded platform edges, with air gaps still visible.
  bridge(new THREE.Vector3(-6.05,0,-1.70),new THREE.Vector3(-4.22,0,-0.95));
  bridge(new THREE.Vector3(4.22,0,-0.95),new THREE.Vector3(6.05,0,-1.70));
  bridge(new THREE.Vector3(2.55,0,2.75),new THREE.Vector3(4.45,0,3.65));
  portal('paradox-hq','#F7E51C');portal('research-lab','#00E5F0');portal('analytics-center','#00E5F0');portal('security-lab','#00E5F0');

  return {stationGroups,portalBeams,portalRings,portalHoverRings,portalSparkles,hqCollabRing};
}

