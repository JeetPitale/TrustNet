import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { AgentDNA } from '../../types/trustnet';

export interface CharacterRig {
  root: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  eyeL: THREE.Mesh;
  eyeR: THREE.Mesh;
  statusRing: THREE.Mesh;
  cage: THREE.Mesh;
  bodyMatList: THREE.MeshStandardMaterial[];
}

interface CharacterPalette {
  hairMain: string;
  hairShade: string;
  skin: string;
  jacket: string;
  jacketDark: string;
  shirt: string;
  pants: string;
  shoes: string;
  accessory: 'round-glasses' | 'goggles' | 'square-glasses' | 'headband' | 'visor';
  accessoryHex: string;
  hairKind: 'paradox-fluffy' | 'swept-explorer' | 'bob-analyst' | 'spiky-guardian';
}

function getCharacterPalette(agent: AgentDNA): CharacterPalette {
  if (agent.id === 'agent-paradox') {
    return {
      hairMain: '#FFFFFF',
      hairShade: '#DCE5F0',
      skin: '#FFE0C4',
      jacket: '#1F6D45',
      jacketDark: '#144D30',
      shirt: '#FFFFFF',
      pants: '#2B303A',
      shoes: '#F1F5F9',
      accessory: 'round-glasses',
      accessoryHex: '#0A0A0A',
      hairKind: 'paradox-fluffy',
    };
  }
  if (agent.id === 'agent-atlas-research') {
    return {
      hairMain: '#7C3E18',
      hairShade: '#4B230D',
      skin: '#FAD4B6',
      jacket: '#D97706',
      jacketDark: '#92400E',
      shirt: '#FFFBEB',
      pants: '#292524',
      shoes: '#111827',
      accessory: 'goggles',
      accessoryHex: '#00E5F0',
      hairKind: 'swept-explorer',
    };
  }
  if (agent.id === 'agent-nova-scout') {
    return {
      hairMain: '#0284C7',
      hairShade: '#0369A1',
      skin: '#FFE0C4',
      jacket: '#0EA5E9',
      jacketDark: '#0369A1',
      shirt: '#FFFFFF',
      pants: '#1E293B',
      shoes: '#F5FF00',
      accessory: 'goggles',
      accessoryHex: '#F5FF00',
      hairKind: 'swept-explorer',
    };
  }
  if (agent.id === 'agent-lyra-arch') {
    return {
      hairMain: '#FF77BD',
      hairShade: '#DB2777',
      skin: '#FFE0C4',
      jacket: '#FFFFFF',
      jacketDark: '#E2E8F0',
      shirt: '#FF77BD',
      pants: '#334155',
      shoes: '#111827',
      accessory: 'round-glasses',
      accessoryHex: '#0A0A0A',
      hairKind: 'bob-analyst',
    };
  }
  if (agent.id === 'agent-quanta-calc') {
    return {
      hairMain: '#2563EB',
      hairShade: '#1E3A8A',
      skin: '#FAD4B6',
      jacket: '#EAB308',
      jacketDark: '#CA8A04',
      shirt: '#FFFFFF',
      pants: '#1E293B',
      shoes: '#00E5F0',
      accessory: 'square-glasses',
      accessoryHex: '#0A0A0A',
      hairKind: 'swept-explorer',
    };
  }
  if (agent.id === 'agent-ledger-prime') {
    return {
      hairMain: '#7E22CE',
      hairShade: '#581C87',
      skin: '#FFE0C4',
      jacket: '#FFFFFF',
      jacketDark: '#CBD5E1',
      shirt: '#FACC15',
      pants: '#1F2937',
      shoes: '#111827',
      accessory: 'square-glasses',
      accessoryHex: '#0A0A0A',
      hairKind: 'bob-analyst',
    };
  }
  if (agent.id === 'agent-sentinel-verify') {
    return {
      hairMain: '#18181B',
      hairShade: '#09090B',
      skin: '#FFE0C4',
      jacket: '#1F2937',
      jacketDark: '#111827',
      shirt: '#FF4D6D',
      pants: '#0F172A',
      shoes: '#111827',
      accessory: 'headband',
      accessoryHex: '#FF4D6D',
      hairKind: 'spiky-guardian',
    };
  }
  if (agent.id === 'agent-aegis-audit') {
    return {
      hairMain: '#334155',
      hairShade: '#0F172A',
      skin: '#FAD4B6',
      jacket: '#0F172A',
      jacketDark: '#020617',
      shirt: '#7BFFB1',
      pants: '#1E293B',
      shoes: '#7BFFB1',
      accessory: 'visor',
      accessoryHex: '#7BFFB1',
      hairKind: 'spiky-guardian',
    };
  }

  return {
    hairMain: '#18181B',
    hairShade: '#09090B',
    skin: agent.isSyntheticAdversary ? '#D4D4D8' : '#FFE0C4',
    jacket: agent.isSyntheticAdversary ? '#9F1239' : agent.accentHex || '#1F2937',
    jacketDark: '#0F172A',
    shirt: '#FFFFFF',
    pants: '#18181B',
    shoes: '#0A0A0A',
    accessory: agent.isSyntheticAdversary ? 'visor' : 'square-glasses',
    accessoryHex: agent.isSyntheticAdversary ? '#FF4D6D' : '#0A0A0A',
    hairKind: agent.isSyntheticAdversary ? 'spiky-guardian' : 'swept-explorer',
  };
}

function addLock(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  mat: THREE.Material,
  castShadow = true,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// Beveled voxel form keeps silhouettes blocky while softening visible face, clothing and hair edges.
function addSoftLock(parent: THREE.Object3D, w:number,h:number,d:number,
  x:number,y:number,z:number,rx:number,ry:number,rz:number,
  mat:THREE.Material, radius=.035): THREE.Mesh {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w,h,d,2,Math.min(radius,w/3,h/3,d/3)),mat);
  mesh.position.set(x,y,z);
  mesh.rotation.set(rx,ry,rz);
  mesh.castShadow=true; mesh.receiveShadow=true; parent.add(mesh);
  return mesh;
}

function addTaperedTuft(
  parent: THREE.Object3D,
  topR: number,
  botR: number,
  len: number,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  mat: THREE.Material,
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(topR, botR, len, 4);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Full-body articulated chibi-voxel character rig.
 * Feet rest at local y = 0.00 so avatars stand cleanly on platforms with full legs & shoes visible.
 */
export function buildCharacterRig(agent: AgentDNA): CharacterRig {
  const root = new THREE.Group();
  root.userData.agentId = agent.id;

  const palette = getCharacterPalette(agent);
  const bodyMatList: THREE.MeshStandardMaterial[] = [];
  const trackMat = (hex: string, roughness = 0.55) => {
    const m = new THREE.MeshStandardMaterial({ color: hex, roughness });
    bodyMatList.push(m);
    return m;
  };

  const skinMat = trackMat(palette.skin, 0.72);
  const jacketMat = trackMat(palette.jacket, 0.62);
  const jacketDarkMat = trackMat(palette.jacketDark, 0.68);
  const shirtMat = trackMat(palette.shirt, 0.52);
  const pantsMat = trackMat(palette.pants, 0.72);
  const shoeMat = trackMat(palette.shoes, 0.55);
  const soleMat = trackMat('#111827', 0.65);
  const hairMat = trackMat(palette.hairMain, 0.45);
  const hairShadeMat = trackMat(palette.hairShade, 0.55);
  const inkMat = new THREE.MeshBasicMaterial({ color: '#0A0A0A' });
  const glintMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });

  // Soft contact shadow + status ring flush on platform top
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.40, 20),
    new THREE.MeshBasicMaterial({
      color: '#0A0A0A',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  const statusRing = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.53, 28),
    new THREE.MeshBasicMaterial({ color: '#22C55E', side: THREE.DoubleSide }),
  );
  statusRing.rotation.x = -Math.PI / 2;
  statusRing.position.y = 0.025;
  root.add(statusRing);

  // Articulated Left & Right Legs + Distinct Shoes pivoting cleanly from Hip (y = 0.48)
  const buildLeg = (hipX: number) => {
    const leg = new THREE.Group();
    leg.position.set(hipX, 0.48, 0);
    // Trouser column (-0.02 to -0.34 in leg space -> world y = 0.46 down to 0.14)
    addLock(leg, 0.19, 0.33, 0.21, 0, -0.17, 0, 0, 0, 0, pantsMat);
    // Shoe upper + darker outsole resting cleanly at leg y = -0.48 (world y = 0.0)
    addLock(leg, 0.20, 0.10, 0.28, 0, -0.39, 0.03, 0, 0, 0, shoeMat);
    addLock(leg, 0.21, 0.04, 0.29, 0, -0.46, 0.03, 0, 0, 0, soleMat);
    root.add(leg);
    return leg;
  };
  const leftLeg = buildLeg(-0.13);
  const rightLeg = buildLeg(0.13);

  // Waist belt + Detailed Jacket/Hoodie Torso (y = 0.50 to 1.00)
  addLock(root, 0.48, 0.07, 0.30, 0, 0.50, 0, 0, 0, 0, jacketDarkMat);
  addSoftLock(root, 0.54, 0.48, 0.35, 0, 0.76, 0, 0, 0, 0, jacketMat);
  // Crisp inner shirt V-front
  addLock(root, 0.22, 0.44, 0.37, 0, 0.76, 0.015, 0, 0, 0, shirtMat, false);
  addLock(root, 0.13, 0.44, 0.05, -0.15, 0.76, 0.18, 0, 0, 0.08, jacketDarkMat, false);
  addLock(root, 0.13, 0.44, 0.05, 0.15, 0.76, 0.18, 0, 0, -0.08, jacketDarkMat, false);

  if (agent.id === 'agent-paradox') {
    // Open draped green hoodie back collar + front pocket + white drawstrings
    addLock(root, 0.50, 0.15, 0.20, 0, 0.98, -0.15, -0.32, 0, 0, jacketDarkMat);
    addLock(root, 0.20, 0.08, 0.08, -0.16, 1.00, 0, 0, 0, 0.18, jacketMat);
    addLock(root, 0.20, 0.08, 0.08, 0.16, 1.00, 0, 0, 0, -0.18, jacketMat);
    addLock(root, 0.032, 0.21, 0.032, -0.065, 0.81, 0.20, 0, 0, 0.04, glintMat, false);
    addLock(root, 0.032, 0.21, 0.032, 0.065, 0.81, 0.20, 0, 0, -0.04, glintMat, false);
    addLock(root, 0.32, 0.12, 0.04, 0, 0.61, 0.185, 0, 0, 0, jacketDarkMat, false);
  } else if (agent.agentClass === 'Scout') {
    addLock(root, 0.36, 0.34, 0.18, 0, 0.78, -0.24, 0, 0, 0, jacketDarkMat);
    addLock(root, 0.07, 0.49, 0.38, 0, 0.76, 0.01, 0, 0, -0.60, shoeMat, false);
  } else if (agent.agentClass === 'Guardian') {
    addLock(
      root,
      0.15,
      0.16,
      0.04,
      0.12,
      0.84,
      0.195,
      0,
      0,
      0,
      new THREE.MeshBasicMaterial({ color: palette.accessoryHex }),
      false,
    );
  } else if (agent.agentClass === 'Analyst') {
    addLock(
      root,
      0.07,
      0.26,
      0.04,
      0,
      0.79,
      0.198,
      0,
      0,
      0,
      new THREE.MeshBasicMaterial({ color: '#00E5F0' }),
      false,
    );
  }

  // Articulated Arms + Skin Hands (y = 0.96 pivot)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.35, 0.96, 0);
  addLock(leftArm, 0.17, 0.32, 0.18, 0, -0.14, 0, 0, 0, 0, jacketMat);
  addLock(leftArm, 0.13, 0.12, 0.13, 0, -0.34, 0, 0, 0, 0, skinMat);
  if (agent.agentClass === 'Guardian') {
    addLock(
      leftArm,
      0.05,
      0.20,
      0.22,
      -0.10,
      -0.24,
      0.02,
      0,
      0,
      0,
      new THREE.MeshBasicMaterial({ color: '#00E5F0', transparent: true, opacity: 0.78 }),
      false,
    );
  }
  root.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.35, 0.96, 0);
  addLock(rightArm, 0.17, 0.32, 0.18, 0, -0.14, 0, 0, 0, 0, jacketMat);
  addLock(rightArm, 0.13, 0.12, 0.13, 0, -0.34, 0, 0, 0, 0, skinMat);
  if (agent.agentClass === 'Scout' || agent.agentClass === 'Analyst') {
    addLock(
      rightArm,
      0.20,
      0.035,
      0.15,
      0,
      -0.37,
      0.13,
      0.24,
      0,
      0,
      new THREE.MeshBasicMaterial({ color: '#00E5F0' }),
      false,
    );
  }
  root.add(rightArm);

  // Expressive Head Group + Sculpted Anime Hairlines (y = 1.33 pivot)
  const head = new THREE.Group();
  head.position.set(0, 1.33, 0);
  addLock(head, 0.20, 0.12, 0.18, 0, -0.25, 0, 0, 0, 0, skinMat, false);
  addSoftLock(head, 0.54, 0.48, 0.50, 0, 0.02, 0, 0, 0, 0, skinMat, .055);
  addLock(head, 0.06, 0.13, 0.10, -0.28, -0.02, 0, 0, 0, 0, skinMat, false);
  addLock(head, 0.06, 0.13, 0.10, 0.28, -0.02, 0, 0, 0, 0, skinMat, false);

  const eyeGeo = new THREE.BoxGeometry(0.080, 0.11, 0.04);
  const eyeL = new THREE.Mesh(eyeGeo, inkMat);
  eyeL.position.set(-0.12, -0.01, 0.258);
  const eyeR = new THREE.Mesh(eyeGeo, inkMat);
  eyeR.position.set(0.12, -0.01, 0.258);
  head.add(eyeL, eyeR);

  const specGeo = new THREE.BoxGeometry(0.03, 0.034, 0.018);
  const specL = new THREE.Mesh(specGeo, glintMat);
  specL.position.set(-0.015, 0.026, 0.016);
  const specR = new THREE.Mesh(specGeo, glintMat);
  specR.position.set(-0.015, 0.026, 0.016);
  eyeL.add(specL);
  eyeR.add(specR);

  addLock(head, 0.10, 0.022, 0.024, 0, -0.14, 0.255, 0, 0, 0, inkMat, false);

  if (palette.hairKind === 'paradox-fluffy') {
    addSoftLock(head, 0.56, 0.20, 0.50, 0, 0.23, -0.02, 0.03, 0.06, -0.07, hairShadeMat, .052);
    addSoftLock(head, 0.54, 0.42, 0.17, 0, 0.03, -0.26, 0.08, 0, 0, hairShadeMat, .045);

    addTaperedTuft(head, 0.03, 0.13, 0.32, -0.21, 0.04, -0.30, -0.45, 0.2, 0.38, hairMat);
    addTaperedTuft(head, 0.03, 0.13, 0.34, 0.0, 0.05, -0.33, -0.52, 0, 0, hairMat);
    addTaperedTuft(head, 0.03, 0.13, 0.32, 0.21, 0.04, -0.30, -0.45, -0.2, -0.38, hairMat);
    addTaperedTuft(head, 0.03, 0.11, 0.26, -0.30, 0.14, -0.19, -0.2, 0.4, 0.58, hairShadeMat);
    addTaperedTuft(head, 0.03, 0.11, 0.26, 0.30, 0.14, -0.19, -0.2, -0.4, -0.58, hairShadeMat);

    addTaperedTuft(head, 0.10, 0.04, 0.30, -0.29, 0.02, 0.08, 0.18, 0, 0.22, hairMat);
    addTaperedTuft(head, 0.10, 0.04, 0.30, 0.29, 0.02, 0.08, 0.18, 0, -0.22, hairMat);
    addLock(head, 0.08, 0.20, 0.20, -0.28, 0.13, 0.04, 0, 0, 0.15, hairMat);
    addLock(head, 0.08, 0.20, 0.20, 0.28, 0.13, 0.04, 0, 0, -0.15, hairMat);

    // Swept fringe: overlapping beveled clumps with varied lengths, not a row of cones.
    addSoftLock(head,.16,.25,.17,-.19,.19,.25,.29,.08,.42,hairMat,.045);
    addSoftLock(head,.17,.29,.19,-.055,.22,.27,.29,-.04,.30,hairMat,.045);
    addSoftLock(head,.15,.25,.18,.09,.23,.26,.27,-.10,-.16,hairMat,.043);
    addSoftLock(head,.15,.20,.16,.22,.19,.23,.24,-.14,-.40,hairMat,.041);
    // Layered uneven crown clumps and a handful of outward spikes.
    addSoftLock(head,.26,.26,.27,-.13,.37,-.06,.09,.15,.24,hairMat,.052);
    addSoftLock(head,.24,.27,.25,.10,.42,-.045,-.10,.23,-.23,hairMat,.055);
    addSoftLock(head,.24,.22,.28,-.02,.37,.15,.25,-.05,.18,hairMat,.052);
    addSoftLock(head,.22,.20,.25,.19,.33,.04,.18,-.15,-.31,hairMat,.046);
    addSoftLock(head,.19,.20,.20,-.24,.30,.06,-.09,.05,.40,hairMat,.049);
    addTaperedTuft(head,.02,.10,.24,-.27,.34,-.12,-.30,.2,.66,hairMat);
    addTaperedTuft(head,.02,.11,.25,.23,.39,-.14,-.32,-.2,-.56,hairMat);
    addTaperedTuft(head,.02,.10,.22,.25,.29,.12,.16,-.1,-.77,hairMat);
    addTaperedTuft(head,.02,.09,.22,-.28,.26,.10,.20,.1,.71,hairMat);
  } else if (palette.hairKind === 'spiky-guardian') {
    addLock(head, 0.56, 0.17, 0.52, 0, 0.21, -0.02, 0, 0, 0, hairShadeMat);
    addLock(head, 0.54, 0.36, 0.14, 0, 0.05, -0.26, 0.05, 0, 0, hairShadeMat);
    addTaperedTuft(head, 0.02, 0.14, 0.31, -0.15, 0.37, 0.04, 0.15, 0.2, 0.44, hairMat);
    addTaperedTuft(head, 0.02, 0.15, 0.34, 0.02, 0.40, 0.0, -0.08, 0.4, -0.1, hairMat);
    addTaperedTuft(head, 0.02, 0.14, 0.31, 0.17, 0.37, 0.04, 0.15, -0.2, -0.44, hairMat);
    addTaperedTuft(head, 0.09, 0.02, 0.23, -0.13, 0.18, 0.27, 0.32, 0, 0.22, hairMat);
    addTaperedTuft(head, 0.09, 0.02, 0.23, 0.12, 0.18, 0.27, 0.32, 0, -0.22, hairMat);
    addLock(head, 0.08, 0.20, 0.19, -0.28, 0.09, 0.04, 0, 0, 0.1, hairMat);
    addLock(head, 0.08, 0.20, 0.19, 0.28, 0.09, 0.04, 0, 0, -0.1, hairMat);
  } else if (palette.hairKind === 'bob-analyst') {
    addLock(head, 0.59, 0.20, 0.54, 0, 0.22, -0.02, 0, 0, 0, hairMat);
    addLock(head, 0.58, 0.46, 0.17, 0, 0.0, -0.25, 0.08, 0, 0, hairShadeMat);
    addLock(head, 0.10, 0.40, 0.30, -0.28, 0.02, -0.02, 0, 0, 0.06, hairMat);
    addLock(head, 0.10, 0.40, 0.30, 0.28, 0.02, -0.02, 0, 0, -0.06, hairMat);
    addTaperedTuft(head, 0.11, 0.03, 0.21, -0.10, 0.19, 0.26, 0.25, 0, 0.18, hairMat);
    addTaperedTuft(head, 0.11, 0.03, 0.21, 0.10, 0.19, 0.26, 0.25, 0, -0.18, hairMat);
  } else {
    addLock(head, 0.58, 0.19, 0.53, 0, 0.22, -0.02, 0, 0, 0, hairMat);
    addLock(head, 0.56, 0.36, 0.16, 0, 0.06, -0.25, 0.06, 0, 0, hairShadeMat);
    addLock(head, 0.08, 0.24, 0.24, -0.28, 0.09, 0.0, 0, 0, 0.08, hairMat);
    addLock(head, 0.08, 0.24, 0.24, 0.28, 0.09, 0.0, 0, 0, -0.08, hairMat);
    addTaperedTuft(head, 0.03, 0.14, 0.26, -0.08, 0.34, 0.05, 0.2, 0, 0.45, hairMat);
    addTaperedTuft(head, 0.03, 0.13, 0.24, 0.13, 0.33, 0.05, 0.2, 0, -0.32, hairMat);
    addTaperedTuft(head, 0.10, 0.02, 0.21, -0.14, 0.17, 0.26, 0.28, 0, 0.28, hairMat);
    addTaperedTuft(head, 0.10, 0.02, 0.21, 0.14, 0.17, 0.26, 0.28, 0, -0.28, hairMat);
  }

  // GLASSES & HEAD ACCESSORIES
  if (palette.accessory === 'round-glasses') {
    const rimGeo = new THREE.TorusGeometry(0.092, 0.015, 8, 22);
    const rimL = new THREE.Mesh(rimGeo, inkMat);
    rimL.position.set(-0.128, -0.01, 0.275);
    const rimR = new THREE.Mesh(rimGeo, inkMat);
    rimR.position.set(0.128, -0.01, 0.275);
    const lensMat = new THREE.MeshBasicMaterial({
      color: '#E0F7FA',
      transparent: true,
      opacity: 0.22,
    });
    const lensGeo = new THREE.CircleGeometry(0.085, 18);
    const lensL = new THREE.Mesh(lensGeo, lensMat);
    lensL.position.set(-0.128, -0.01, 0.274);
    const lensR = new THREE.Mesh(lensGeo, lensMat);
    lensR.position.set(0.128, -0.01, 0.274);
    head.add(rimL, rimR, lensL, lensR);
    addLock(head, 0.07, 0.018, 0.018, 0, 0.0, 0.276, 0, 0, 0, inkMat, false);
    addLock(head, 0.02, 0.02, 0.23, -0.275, 0.0, 0.15, 0, 0, 0, inkMat, false);
    addLock(head, 0.02, 0.02, 0.23, 0.275, 0.0, 0.15, 0, 0, 0, inkMat, false);
  } else if (palette.accessory === 'square-glasses') {
    const gMat = new THREE.MeshBasicMaterial({ color: palette.accessoryHex });
    addLock(head, 0.14, 0.020, 0.02, -0.125, 0.05, 0.276, 0, 0, 0, gMat, false);
    addLock(head, 0.14, 0.020, 0.02, -0.125, -0.07, 0.276, 0, 0, 0, gMat, false);
    addLock(head, 0.020, 0.12, 0.02, -0.19, -0.01, 0.276, 0, 0, 0, gMat, false);
    addLock(head, 0.020, 0.12, 0.02, -0.06, -0.01, 0.276, 0, 0, 0, gMat, false);

    addLock(head, 0.14, 0.020, 0.02, 0.125, 0.05, 0.276, 0, 0, 0, gMat, false);
    addLock(head, 0.14, 0.020, 0.02, 0.125, -0.07, 0.276, 0, 0, 0, gMat, false);
    addLock(head, 0.020, 0.12, 0.02, 0.06, -0.01, 0.276, 0, 0, 0, gMat, false);
    addLock(head, 0.020, 0.12, 0.02, 0.19, -0.01, 0.276, 0, 0, 0, gMat, false);
    addLock(head, 0.09, 0.020, 0.02, 0, 0.01, 0.276, 0, 0, 0, gMat, false);
  } else if (palette.accessory === 'goggles') {
    const lensMat = new THREE.MeshBasicMaterial({ color: palette.accessoryHex });
    addLock(head, 0.59, 0.065, 0.54, 0, 0.16, 0.0, 0, 0, 0, inkMat);
    addLock(head, 0.15, 0.095, 0.055, -0.12, 0.17, 0.285, 0, 0, 0, inkMat, false);
    addLock(head, 0.15, 0.095, 0.055, 0.12, 0.17, 0.285, 0, 0, 0, inkMat, false);
    addLock(head, 0.10, 0.06, 0.03, -0.12, 0.17, 0.305, 0, 0, 0, lensMat, false);
    addLock(head, 0.10, 0.06, 0.03, 0.12, 0.17, 0.305, 0, 0, 0, lensMat, false);
  } else if (palette.accessory === 'headband') {
    const bandMat = new THREE.MeshBasicMaterial({ color: palette.accessoryHex });
    addLock(head, 0.59, 0.065, 0.54, 0, 0.13, 0, 0, 0, 0, bandMat, false);
    addLock(head, 0.065, 0.20, 0.04, 0.10, 0.07, -0.32, 0.45, 0, -0.3, bandMat, false);
  } else if (palette.accessory === 'visor') {
    const vMat = new THREE.MeshBasicMaterial({
      color: palette.accessoryHex,
      transparent: true,
      opacity: 0.9,
    });
    addLock(head, 0.48, 0.11, 0.065, 0, 0.0, 0.275, 0, 0, 0, vMat, false);
  }

  root.add(head);

  // Clean Red Quarantine Hologram Cage fitting over full standing body (y = 0 to 1.82)
  const cage = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 1.82, 1.06),
    new THREE.MeshBasicMaterial({
      color: '#FF3B5C',
      wireframe: true,
      transparent: true,
      opacity: 0.92,
    }),
  );
  cage.position.y = 0.91;
  cage.visible = agent.isQuarantined;
  root.add(cage);

  return {
    root,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    eyeL,
    eyeR,
    statusRing,
    cage,
    bodyMatList,
  };
}

