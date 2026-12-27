import * as THREE from 'three';
import type { AgentDNA, StationId } from '../../types/trustnet';
import { drawTrustNetCube } from '../TrustNetLogo';

export interface PortalSparkle {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  phase: number;
}

export interface CampusEnvironment {
  stationGroups: Map<StationId, THREE.Group>;
  portalBeams: Map<StationId, THREE.Mesh>;
  portalRings: Map<StationId, THREE.Mesh>;
  portalHoverRings: Map<StationId, THREE.Mesh>;
  portalSparkles: PortalSparkle[];
  hqCollabRing: THREE.Mesh | null;
}

/**
 * Exact platform surface Y height per island and uncluttered world waypoints
 * so characters always stand visibly on solid ground outside signs and walls.
 */
export const ISLAND_COORDS: Record<
  StationId,
  {
    surfaceY: number;
    portalPos: THREE.Vector3;
    idlePos: THREE.Vector3;
    facingAngle: number;
  }
> = {
  'paradox-hq': {
    surfaceY: 0.0,
    portalPos: new THREE.Vector3(-2.35, 0.0, 0.25),
    idlePos: new THREE.Vector3(0.45, 0.0, -0.55),
    facingAngle: 0.2,
  },
  'research-lab': {
    surfaceY: 0.35,
    portalPos: new THREE.Vector3(-8.45, 0.35, -2.55),
    idlePos: new THREE.Vector3(-6.45, 0.35, -2.75),
    facingAngle: 0.42,
  },
  'analytics-center': {
    surfaceY: 0.35,
    portalPos: new THREE.Vector3(8.45, 0.35, -2.55),
    idlePos: new THREE.Vector3(6.45, 0.35, -2.75),
    facingAngle: -0.42,
  },
  'security-lab': {
    surfaceY: -0.15,
    portalPos: new THREE.Vector3(4.35, -0.15, 3.95),
    idlePos: new THREE.Vector3(5.65, -0.15, 4.05),
    facingAngle: 0.38,
  },
};

export const HQ_COLLAB_CENTER = new THREE.Vector3(0.0, 0.0, -1.55);
export const PARADOX_ANALYZING_POS = new THREE.Vector3(0.0, 0.0, -2.65);

export function getHqCollabSlot(agent: AgentDNA, allAgents: AgentDNA[]): THREE.Vector3 {
  const collaborators = allAgents
    .filter((a) => a.id !== 'agent-paradox' && !a.isQuarantined && a.currentStation === 'paradox-hq')
    .map((a) => a.id)
    .sort();
  const idx = Math.max(0, collaborators.indexOf(agent.id));
  const slots = [
    new THREE.Vector3(-1.48, 0.0, -1.25),
    new THREE.Vector3(1.48, 0.0, -1.25),
    new THREE.Vector3(0.0, 0.0, -0.15),
  ];
  return slots[idx % slots.length].clone();
}

export function getIdleOrQuarantinePosition(agent: AgentDNA, allAgents: AgentDNA[]): THREE.Vector3 {
  if (agent.isQuarantined) {
    const quarantined = allAgents.filter((a) => a.isQuarantined);
    const qIdx = Math.max(
      0,
      quarantined.findIndex((a) => a.id === agent.id),
    );
    return new THREE.Vector3(7.35 + qIdx * 0.9, -0.15, 4.15);
  }
  if (agent.id === 'agent-paradox') {
    if (agent.workflowState === 'analyzing') {
      return PARADOX_ANALYZING_POS.clone();
    }
    const anySummoned = allAgents.some(
      (a) => a.id !== 'agent-paradox' && !a.isQuarantined && a.currentStation === 'paradox-hq',
    );
    return anySummoned
      ? new THREE.Vector3(0.0, 0.0, -2.42)
      : ISLAND_COORDS['paradox-hq'].idlePos.clone();
  }
  return ISLAND_COORDS[agent.homeStation].idlePos.clone();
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

export function buildCampusEnvironment(scene: THREE.Scene): CampusEnvironment {
  const stationGroups = new Map<StationId, THREE.Group>();
  const portalBeams = new Map<StationId, THREE.Mesh>();
  const portalRings = new Map<StationId, THREE.Mesh>();
  const portalHoverRings = new Map<StationId, THREE.Mesh>();
  const portalSparkles: PortalSparkle[] = [];

  // Harmonious pastel-crisp materials matching benchmark archipelago
  const grassBright = new THREE.MeshStandardMaterial({ color: '#61D468', roughness: 0.85 });
  const grassTrim = new THREE.MeshStandardMaterial({ color: '#4CBF55', roughness: 0.86 });
  const dirtMat = new THREE.MeshStandardMaterial({ color: '#946B45', roughness: 0.9 });
  const cliffLight = new THREE.MeshStandardMaterial({ color: '#8893A6', roughness: 0.92 });
  const cliffDark = new THREE.MeshStandardMaterial({ color: '#586276', roughness: 0.94 });
  const pathStone = new THREE.MeshStandardMaterial({ color: '#DCE1EA', roughness: 0.78 });
  const woodDeck = new THREE.MeshStandardMaterial({ color: '#A47148', roughness: 0.82 });
  const woodRail = new THREE.MeshStandardMaterial({ color: '#784E2D', roughness: 0.84 });
  const slateMat = new THREE.MeshStandardMaterial({ color: '#394050', roughness: 0.62 });
  const darkSlateMat = new THREE.MeshStandardMaterial({ color: '#1F242E', roughness: 0.54 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#F5FF00', roughness: 0.35 });
  const inkMat = new THREE.MeshBasicMaterial({ color: '#0A0A0A' });
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#22D3EE',
    emissive: '#0891B2',
    emissiveIntensity: 0.25,
    roughness: 0.16,
    transparent: true,
    opacity: 0.88,
  });
  const foamMat = new THREE.MeshStandardMaterial({
    color: '#ECFEFF',
    emissive: '#A5F3FC',
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  const sakuraMat = new THREE.MeshStandardMaterial({ color: '#FF7EB6', roughness: 0.72 });
  const sakuraTopMat = new THREE.MeshStandardMaterial({ color: '#FFA8D2', roughness: 0.72 });
  const oakDarkMat = new THREE.MeshStandardMaterial({ color: '#2F9E44', roughness: 0.78 });
  const oakTopMat = new THREE.MeshStandardMaterial({ color: '#51CF66', roughness: 0.76 });

  // Helper to sculpt a self-contained floating island with grass cap + dirt lip + tapered rock strata
  const buildFloatingIslandSlab = (
    cx: number,
    topY: number,
    cz: number,
    w: number,
    d: number,
    depthScale = 1,
  ) => {
    const island = new THREE.Group();
    island.position.set(cx, topY, cz);
    // Main top grass terrace (top surface rests strictly at local y = 0.0 -> world topY!)
    addBlock(island, w, 0.36, d, 0, -0.18, 0, grassBright, false, true);
    // Chamfered corner terrace accent
    addBlock(island, w + 0.35, 0.24, d - 0.8, 0, -0.18, 0, grassTrim, false, true);
    // Soil layer underneath
    addBlock(island, w - 0.15, 0.32, d - 0.15, 0, -0.52, 0, dirtMat, false, true);
    // Upper rock cliff strata
    addBlock(island, w - 0.65, 0.72 * depthScale, d - 0.65, 0, -1.04 * depthScale, 0, cliffLight, false, true);
    // Lower tapered floating rock underside
    addBlock(island, w - 1.5, 0.65 * depthScale, d - 1.5, 0, -1.70 * depthScale, 0, cliffDark, false, false);
    scene.add(island);
    return island;
  };

  // Helper for restrained sculpted voxel trees (no excess props)
  const buildTree = (x: number, y: number, z: number, kind: 'sakura' | 'oak', scale = 0.82) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(scale);
    addBlock(g, 0.42, 1.15, 0.42, 0, 0.57, 0, woodRail);
    const m1 = kind === 'sakura' ? sakuraMat : oakDarkMat;
    const m2 = kind === 'sakura' ? sakuraTopMat : oakTopMat;
    addBlock(g, 1.65, 0.62, 1.65, 0, 1.32, 0, m1);
    addBlock(g, 1.12, 0.48, 1.12, 0.12, 1.82, -0.08, m2);
    scene.add(g);
  };

  // Helper for narrow connecting sky/water bridge between two world coordinates
  const buildBridge = (p1: [number, number, number], p2: [number, number, number]) => {
    const v1 = new THREE.Vector3(...p1);
    const v2 = new THREE.Vector3(...p2);
    const mid = v1.clone().add(v2).multiplyScalar(0.5);
    const len = v1.distanceTo(v2);
    const yaw = Math.atan2(v2.x - v1.x, v2.z - v1.z);

    const bGroup = new THREE.Group();
    bGroup.position.copy(mid);
    bGroup.rotation.y = yaw;
    // Narrow wooden walkway + side curbs + small stone end piers
    addBlock(bGroup, 0.96, 0.14, len, 0, -0.07, 0, woodDeck, true, true);
    addBlock(bGroup, 0.10, 0.24, len, -0.44, 0.10, 0, woodRail, true, true);
    addBlock(bGroup, 0.10, 0.24, len, 0.44, 0.10, 0, woodRail, true, true);
    addBlock(bGroup, 1.04, 0.22, 0.28, 0, 0.08, -len * 0.46, cliffLight, true, true);
    addBlock(bGroup, 1.04, 0.22, 0.28, 0, 0.08, len * 0.46, cliffLight, true, true);
    scene.add(bGroup);
  };

  // Helper to place ONE cleanly scaled Teleport Portal beside each island's pathway
  const buildPortal = (
    parent: THREE.Object3D,
    stationId: StationId,
    pos: THREE.Vector3,
    hex: string,
  ) => {
    const pGroup = new THREE.Group();
    pGroup.position.copy(pos);

    addBlock(pGroup, 1.25, 0.10, 1.25, 0, 0.05, 0, darkSlateMat, true, true);
    const padRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.54, 0.62, 0.12, 20),
      new THREE.MeshBasicMaterial({ color: hex }),
    );
    padRing.position.y = 0.09;

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.50, 1.55, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.y = 0.88;

    const hoverRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.50, 0.038, 8, 22),
      new THREE.MeshBasicMaterial({ color: hex }),
    );
    hoverRing.rotation.x = Math.PI / 2;
    hoverRing.position.y = 0.78;

    pGroup.add(padRing, beam, hoverRing);
    parent.add(pGroup);

    portalBeams.set(stationId, beam);
    portalRings.set(stationId, padRing);
    portalHoverRings.set(stationId, hoverRing);

    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.09, 0.09),
        new THREE.MeshBasicMaterial({ color: hex }),
      );
      const bx = pos.x + Math.cos(i * 2.09) * 0.44;
      const by = pos.y + 0.45 + i * 0.28;
      const bz = pos.z + Math.sin(i * 2.09) * 0.44;
      sp.position.set(bx, by, bz);
      parent.add(sp);
      portalSparkles.push({ mesh: sp, basePos: new THREE.Vector3(bx, by, bz), phase: i * 1.6 });
    }
  };

  // Helper for subtle island street lantern + flowers
  const addLantern = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    addBlock(parent, 0.13, 0.68, 0.13, x, y + 0.34, z, darkSlateMat);
    addBlock(
      parent,
      0.24,
      0.24,
      0.24,
      x,
      y + 0.75,
      z,
      new THREE.MeshBasicMaterial({ color: '#FFF380' }),
      false,
      false,
    );
    addBlock(parent, 0.28, 0.07, 0.28, x, y + 0.90, z, slateMat);
  };

  // =========================================================================
  // ISLAND 1 (CENTRAL): PARADOX HQ — Open-Air Cutaway Command Plaza
  // =========================================================================
  buildFloatingIslandSlab(0, 0.0, -1.65, 7.2, 6.2, 1.15);

  // Clean stone courtyard paths linking Collaboration Plaza & 3 bridges
  addBlock(scene, 4.6, 0.06, 4.1, 0, 0.03, -1.45, pathStone, false, true);
  // Front scenic water channel rim + micro-waterfall along HQ's front edge
  addBlock(scene, 3.0, 0.14, 0.75, 0.2, 0.02, 1.15, waterMat, false, true);
  addBlock(scene, 0.95, 1.35, 0.32, 0.2, -0.68, 1.55, waterMat, false, false);
  addBlock(scene, 1.35, 0.24, 0.55, 0.2, -1.38, 1.62, foamMat, false, false);

  const hqGroup = new THREE.Group();
  hqGroup.userData.stationId = 'paradox-hq';
  // Recessed rear cutaway wall (`z = -4.2`) leaving entire front & middle workspace OPEN!
  addBlock(hqGroup, 5.2, 1.85, 0.42, 0, 0.92, -4.15, slateMat);
  // High rooftop crown + TrustNet cube emblem well above Paradox's head (y = 2.0..3.1)
  addBlock(hqGroup, 2.7, 0.95, 0.75, 0, 2.30, -4.05, slateMat);
  addBlock(hqGroup, 2.85, 0.22, 0.85, 0, 2.86, -4.05, goldMat);

  const hqEmblem = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.68, 0.12),
    new THREE.MeshBasicMaterial({ map: createLogoPlaqueTexture() }),
  );
  hqEmblem.position.set(0, 2.34, -3.62);
  hqGroup.add(hqEmblem);

  // Small sleek satellite dish on back parapet
  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.12, 0.16, 14),
    new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.35 }),
  );
  dish.position.set(1.85, 2.25, -4.0);
  dish.rotation.set(0.6, -0.35, -0.25);
  hqGroup.add(dish);

  // Clean angled header sign perched ABOVE the monitors, never obscuring Paradox or team!
  const hqSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 0.56),
    new THREE.MeshBasicMaterial({ map: createSignTexture('PARADOX HQ', '#F5FF00', 'cube') }),
  );
  hqSign.position.set(0, 1.72, -3.88);
  hqGroup.add(hqSign);

  // 3 Wide Cyan Monitors along rear cutaway wall
  const hqScreenMat = new THREE.MeshBasicMaterial({ map: createScreenTexture('hq') });
  for (const [sx, sy, sz, ry] of [
    [-1.42, 0.96, -3.76, 0.18],
    [0, 0.96, -3.88, 0],
    [1.42, 0.96, -3.76, -0.18],
  ]) {
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.66), hqScreenMat);
    scr.position.set(sx, sy, sz);
    scr.rotation.y = ry;
    hqGroup.add(scr);
  }

  // Paradox Computer Desk (rear-center, slim & low so Paradox's body & legs stay clearly visible)
  addBlock(hqGroup, 1.45, 0.48, 0.52, 0, 0.24, -3.15, darkSlateMat);
  addBlock(hqGroup, 0.44, 0.04, 0.30, 0, 0.50, -3.12, inkMat, false, false);
  addBlock(hqGroup, 0.44, 0.26, 0.04, 0, 0.62, -3.26, new THREE.MeshBasicMaterial({ color: '#00E5F0' }), false, false);

  // Low Open Collaboration Table (y=0.0..0.46) centered cleanly in open HQ courtyard
  const collabBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.82, 0.90, 0.36, 20),
    slateMat,
  );
  collabBase.position.set(0, 0.18, -1.35);
  collabBase.castShadow = true;
  const collabTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.96, 0.96, 0.10, 24),
    new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.32 }),
  );
  collabTop.position.set(0, 0.41, -1.35);
  const hqCollabRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.96, 0.055, 10, 32),
    new THREE.MeshStandardMaterial({
      color: '#00E5F0',
      emissive: '#00E5F0',
      emissiveIntensity: 0.6,
    }),
  );
  hqCollabRing.rotation.x = Math.PI / 2;
  hqCollabRing.position.set(0, 0.41, -1.35);
  hqGroup.add(collabBase, collabTop, hqCollabRing);

  // HQ Portal off to left plaza beside bridge approach (never in front of Paradox)
  buildPortal(scene, 'paradox-hq', ISLAND_COORDS['paradox-hq'].portalPos, '#F5FF00');
  addLantern(scene, -2.55, 0.0, -2.45);
  addLantern(scene, 2.55, 0.0, -2.45);
  buildTree(-2.7, 0.0, -4.1, 'sakura', 0.78);
  buildTree(2.7, 0.0, -4.1, 'oak', 0.78);
  scene.add(hqGroup);
  stationGroups.set('paradox-hq', hqGroup);

  // =========================================================================
  // ISLAND 2 (UPPER-LEFT): RESEARCH LAB — Separate Island + Cutaway Pavilion
  // =========================================================================
  buildFloatingIslandSlab(-7.7, 0.35, -3.7, 4.9, 4.3, 1.0);
  addBlock(scene, 2.8, 0.05, 2.4, -7.25, 0.38, -3.05, pathStone, false, true);

  const resGroup = new THREE.Group();
  resGroup.userData.stationId = 'research-lab';
  resGroup.position.set(-8.35, 0.35, -4.75);
  resGroup.rotation.y = 0.28;

  const cyanBody = new THREE.MeshStandardMaterial({ color: '#22D3EE', roughness: 0.5 });
  const cyanDark = new THREE.MeshStandardMaterial({ color: '#0891B2', roughness: 0.58 });
  // Compact cutaway L-shape pushed back on island so avatar stands completely open in front
  addBlock(resGroup, 3.1, 1.75, 0.36, 0, 0.87, -0.55, cyanBody);
  addBlock(resGroup, 0.36, 1.75, 1.75, -1.37, 0.87, 0.15, cyanDark);
  addBlock(resGroup, 3.25, 0.22, 1.15, 0, 1.85, -0.22, slateMat);
  addBlock(resGroup, 0.08, 0.55, 0.08, -0.8, 2.22, -0.3, inkMat);

  const resSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 0.50),
    new THREE.MeshBasicMaterial({ map: createSignTexture('RESEARCH LAB', '#00E5F0', 'microscope') }),
  );
  resSign.position.set(0, 1.72, 0.42);
  resGroup.add(resSign);

  const dnaScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.32, 0.78),
    new THREE.MeshBasicMaterial({ map: createScreenTexture('dna') }),
  );
  dnaScreen.position.set(-0.2, 1.05, -0.33);
  resGroup.add(dnaScreen);

  addBlock(resGroup, 1.65, 0.45, 0.55, 0.15, 0.22, 0.02, pathStone);
  addBlock(resGroup, 0.15, 0.26, 0.15, -0.35, 0.58, 0.04, sakuraMat, false, false);
  addBlock(resGroup, 0.15, 0.32, 0.15, -0.10, 0.61, 0.04, cyanBody, false, false);

  scene.add(resGroup);
  stationGroups.set('research-lab', resGroup);
  buildPortal(scene, 'research-lab', ISLAND_COORDS['research-lab'].portalPos, '#00E5F0');
  buildTree(-9.4, 0.35, -4.9, 'oak', 0.76);

  // =========================================================================
  // ISLAND 3 (UPPER-RIGHT): ANALYTICS CENTER — Separate Island + Cutaway Pavilion
  // =========================================================================
  buildFloatingIslandSlab(7.7, 0.35, -3.7, 4.9, 4.3, 1.0);
  addBlock(scene, 2.8, 0.05, 2.4, 7.25, 0.38, -3.05, pathStone, false, true);

  const anaGroup = new THREE.Group();
  anaGroup.userData.stationId = 'analytics-center';
  anaGroup.position.set(8.35, 0.35, -4.75);
  anaGroup.rotation.y = -0.28;

  const yellowWall = new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.48 });
  const yellowDark = new THREE.MeshStandardMaterial({ color: '#CA8A04', roughness: 0.58 });
  addBlock(anaGroup, 3.1, 1.75, 0.36, 0, 0.87, -0.55, yellowWall);
  addBlock(anaGroup, 0.36, 1.75, 1.75, 1.37, 0.87, 0.15, yellowDark);
  addBlock(anaGroup, 3.25, 0.22, 1.15, 0, 1.85, -0.22, slateMat);

  const anaSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 0.50),
    new THREE.MeshBasicMaterial({ map: createSignTexture('ANALYTICS', '#F5FF00', 'chart') }),
  );
  anaSign.position.set(0, 1.72, 0.42);
  anaGroup.add(anaSign);

  const anaScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 0.80),
    new THREE.MeshBasicMaterial({ map: createScreenTexture('analytics') }),
  );
  anaScreen.position.set(0.15, 1.05, -0.33);
  anaGroup.add(anaScreen);

  addBlock(anaGroup, 1.65, 0.45, 0.55, -0.15, 0.22, 0.02, pathStone);
  addBlock(anaGroup, 0.42, 0.07, 0.28, -0.3, 0.48, 0.04, darkSlateMat);

  scene.add(anaGroup);
  stationGroups.set('analytics-center', anaGroup);
  buildPortal(scene, 'analytics-center', ISLAND_COORDS['analytics-center'].portalPos, '#00E5F0');
  buildTree(9.4, 0.35, -4.9, 'sakura', 0.76);

  // =========================================================================
  // ISLAND 4 (LOWER-RIGHT): SECURITY LAB — Rear Cutaway Console + Open Front Plaza
  // Wall tucked on the back edge (z = 2.05) so Sentinel-Verify & cage stand 100% open in front!
  // =========================================================================
  buildFloatingIslandSlab(6.1, -0.15, 3.35, 5.1, 4.5, 0.95);
  addBlock(scene, 3.5, 0.05, 2.5, 5.95, -0.12, 3.65, pathStone, false, true);

  const secGroup = new THREE.Group();
  secGroup.userData.stationId = 'security-lab';
  secGroup.position.set(6.75, -0.15, 2.15);
  secGroup.rotation.y = -0.25;

  const pinkMain = new THREE.MeshStandardMaterial({ color: '#FF77BD', roughness: 0.48 });
  const pinkDark = new THREE.MeshStandardMaterial({ color: '#DB2777', roughness: 0.58 });
  addBlock(secGroup, 2.8, 1.50, 0.32, 0, 0.75, -0.40, pinkMain);
  addBlock(secGroup, 0.32, 1.50, 1.25, 1.24, 0.75, 0.08, pinkDark);
  addBlock(secGroup, 2.95, 0.18, 0.88, 0, 1.58, -0.15, slateMat);

  const secSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.15, 0.44),
    new THREE.MeshBasicMaterial({ map: createSignTexture('SECURITY LAB', '#FF77BD', 'shield') }),
  );
  secSign.position.set(0, 1.46, 0.32);
  secGroup.add(secSign);

  const secScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.28, 0.68),
    new THREE.MeshBasicMaterial({ map: createScreenTexture('security') }),
  );
  secScreen.position.set(0.05, 0.92, -0.22);
  secGroup.add(secScreen);

  addBlock(secGroup, 1.35, 0.40, 0.46, -0.1, 0.20, 0.04, darkSlateMat);

  scene.add(secGroup);
  stationGroups.set('security-lab', secGroup);
  buildPortal(scene, 'security-lab', ISLAND_COORDS['security-lab'].portalPos, '#00E5F0');
  buildTree(7.85, -0.15, 1.9, 'sakura', 0.72);

  // =========================================================================
  // 3 NARROW INTER-ISLAND BRIDGES OVER VISIBLE OPEN AIR / WATER GAPS
  // =========================================================================
  // Research Lab Island <-> Central HQ Island
  buildBridge([-5.25, 0.35, -3.15], [-3.55, 0.0, -2.45]);
  // Analytics Center Island <-> Central HQ Island
  buildBridge([5.25, 0.35, -3.15], [3.55, 0.0, -2.45]);
  // Security Lab Island <-> Central HQ Island
  buildBridge([4.45, -0.15, 1.85], [2.85, 0.0, 0.45]);

  return {
    stationGroups,
    portalBeams,
    portalRings,
    portalHoverRings,
    portalSparkles,
    hqCollabRing,
  };
}
