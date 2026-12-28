import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Box,
  LayoutGrid,
  LocateFixed,
  ShieldAlert,
} from 'lucide-react';
import type {
  AgentDNA,
  StationId,
  TaskRecord,
} from '../types/trustnet';
import { AgentAvatar } from './AgentAvatar';
import { loadCampusAssets, buildAssetCampus, buildAssetCharacter, type CampusAssets } from './voxel/AgentverseModelAssets';
import { buildCharacterRig, type CharacterRig } from './voxel/VoxelCharacterBuilder';
import {
  buildCampusEnvironment,
  getHqCollabSlot,
  getIdleOrQuarantinePosition,
  HQ_COLLAB_CENTER,
  ISLAND_COORDS,
  VISUAL_ISLAND_COORDS,
  visualStationFor,
  type VisualStationId,
} from './voxel/VoxelCampusBuilder';

interface Props {
  agents: AgentDNA[];
  activeTask: TaskRecord | null;
  reducedMotion: boolean;
  teleportFlashStation: StationId | null;
  onSelectAgent: (agentId: string) => void;
  onSelectStation?: (stationId: StationId) => void;
}

interface StationMeta {
  id: StationId;
  label: string;
  color: string;
}

interface AgentMotionState {
  lastStation: VisualStationId;
  phase: 'idle' | 'walk-to-portal' | 'portal-flash' | 'walk-to-target';
  fromStation: VisualStationId;
  toStation: VisualStationId;
  originPortal: THREE.Vector3;
  destPortal: THREE.Vector3;
  pauseUntil: number;
}

const STATIONS: StationMeta[] = [
  { id: 'paradox-hq', label: 'PARADOX HQ', color: '#F5FF00' },
  { id: 'research-lab', label: 'RESEARCH LAB', color: '#00E5F0' },
  { id: 'analytics-center', label: 'ANALYTICS CENTER', color: '#F5FF00' },
  { id: 'security-lab', label: 'SECURITY LAB', color: '#FF77BD' },
];

// More elevated, diagonal isometric view, rather than the flat frontal view.
const ISO_DIRECTION = new THREE.Vector3(5.5, 25.0, 30.0).normalize();

function collectCampusPoints(scene: THREE.Scene, expanded=false): THREE.Vector3[] {
  scene.updateMatrixWorld(true);
  const points: THREE.Vector3[] = [];
  scene.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    // Fit each actual mesh, not the enclosing AABB's many empty corners.
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    const box = obj.geometry.boundingBox;
    if (!box || box.isEmpty()) return;
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z])
          points.push(new THREE.Vector3(x,y,z).applyMatrix4(obj.matrixWorld));
  });
  // Reserve room for the four standing full-body avatars, even during initial loading.
  for (const station of Object.values(expanded ? VISUAL_ISLAND_COORDS : ISLAND_COORDS)) {
    for (const dx of [-.64,.64])
      for (const dz of [-.5,.5])
        for (const dy of [0,2.55])
          points.push(station.idlePos.clone().add(new THREE.Vector3(dx,dy,dz)));
  }
  // Reserve headroom for all HQ collaboration slots on the expanded plaza.
  for (const hqPt of [new THREE.Vector3(-2.1, 0, -1.2), new THREE.Vector3(2.1, 0, 0.7), new THREE.Vector3(0, 2.55, -2.5)]) {
    points.push(hqPt);
  }
  return points;
}

function fitCampus(camera: THREE.OrthographicCamera, points: THREE.Vector3[], w: number, h: number) {
  const aspect = Math.max(.25,w/Math.max(1,h));
  const center = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
  camera.position.copy(center).addScaledVector(ISO_DIRECTION,45);
  camera.lookAt(center);
  camera.updateMatrixWorld(true);
  const projected = new THREE.Box3();
  const tmp = new THREE.Vector3();
  for(const point of points) projected.expandByPoint(tmp.copy(point).applyMatrix4(camera.matrixWorldInverse));
  const size=projected.getSize(new THREE.Vector3());
  const mid=projected.getCenter(new THREE.Vector3());
  // Reserve 7% only at the bottom for the toolbar; model itself uses nearly all remaining space.
  const fillX=.965, fillY=.91;
  const halfH=Math.max(size.x/(2*aspect*fillX),size.y/(2*fillY));
  const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0);
  const up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
  // Move composition slightly upward to keep its lower edges away from the pills.
  const offset=right.multiplyScalar(mid.x).addScaledVector(up,mid.y-halfH*.035);
  center.add(offset);camera.position.add(offset);camera.lookAt(center);
  camera.left=-halfH*aspect;camera.right=halfH*aspect;camera.top=halfH;camera.bottom=-halfH;
  camera.zoom=1;
  camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
  return center;
}

export const VoxelCampusScene: React.FC<Props> = ({
  agents,
  activeTask,
  reducedMotion,
  teleportFlashStation,
  onSelectAgent,
  onSelectStation,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const hqOverlayRef = useRef<HTMLDivElement>(null);
  const portalOverlayRef = useRef<HTMLDivElement>(null);
  const [webglError, setWebglError] = useState(false);
  const [assets, setAssets] = useState<CampusAssets | null>(null);
  const [assetsReady, setAssetsReady] = useState(false);
  useEffect(()=>{
    let active=true;
    loadCampusAssets().then(models=>{if(active)setAssets(models);})
      .catch(err=>console.warn('GLB pack unavailable; using existing procedural world',err))
      .finally(()=>{if(active)setAssetsReady(true);});
    return ()=>{active=false;};
  },[]);
  const [force2d, setForce2d] = useState(false);
  const [hoveredName, setHoveredName] = useState<string | null>(null);

  // Expanded campus: every genuine registered agent appears; synthetic probes only during their scenario.
  const expanded = Boolean(assets);
  const campusAgents = useMemo(() => {
    if(expanded){
      const selected=new Set(activeTask?.selectedAgentIds||[]);
      return agents.filter(a=>!a.isSyntheticAdversary || a.isQuarantined || selected.has(a.id) && activeTask?.status==='running' || a.currentStation==='paradox-hq');
    }
    const keepIds = new Set<string>(['agent-paradox']);
    const selectedIds = activeTask?.selectedAgentIds || [];
    if (selectedIds.length > 0) {
      for (const id of selectedIds) keepIds.add(id);
    } else {
      for (const id of ['agent-atlas-research', 'agent-quanta-calc', 'agent-sentinel-verify']) {
        if (agents.some((a) => a.id === id)) keepIds.add(id);
      }
    }
    for (const a of agents) {
      if (a.isQuarantined) keepIds.add(a.id);
    }
    return agents.filter((a) => keepIds.has(a.id));
  }, [agents, activeTask, expanded]);

  const campusAgentsRef = useRef(campusAgents);
  campusAgentsRef.current = campusAgents;

  const activeTaskRef = useRef(activeTask);
  activeTaskRef.current = activeTask;

  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const pointsRef = useRef<THREE.Vector3[] | null>(null);
  // Parent callbacks are inline; using refs prevents scene recreation on every SSE update.
  const onSelectAgentRef = useRef(onSelectAgent);
  onSelectAgentRef.current = onSelectAgent;
  const onSelectStationRef = useRef(onSelectStation);
  onSelectStationRef.current = onSelectStation;
  const portalFlashUntilRef = useRef<Map<VisualStationId, number>>(new Map());

  useEffect(() => {
    if (teleportFlashStation) {
      portalFlashUntilRef.current.set(teleportFlashStation, Date.now() + 1450);
      portalFlashUntilRef.current.set('paradox-hq', Date.now() + 1450);
    }
  }, [teleportFlashStation]);

  const use2dFallback = webglError || force2d;

  useEffect(() => {
    if (use2dFallback || !assetsReady) return;
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' });
    } catch {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 480;
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = null;
    renderer.setClearColor('#FAF8E6', 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = 1.0;

    // Clean Orthographic Isometric Camera fitted automatically to all 4 floating islands
    const camera = new THREE.OrthographicCamera(-12, 12, 7, -7, 0.1, 140);
    camera.position.copy(ISO_DIRECTION.clone().multiplyScalar(45));
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0,0,0);
    controls.minPolarAngle = 0.36;
    controls.maxPolarAngle = Math.PI / 2.28;
    controls.minZoom = 0.65;
    controls.maxZoom = 2.4;
    controls.update();
    controlsRef.current = controls;

    // Warm sunlit isometric illumination
    const hemi = new THREE.HemisphereLight('#FFF8ED', '#A2B1C9', 1.18);
    const dir = new THREE.DirectionalLight('#FFF1D7', 1.83);
    dir.position.set(-10, 22, 13);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 2;
    dir.shadow.camera.far = 58;
    dir.shadow.camera.left = -15;
    dir.shadow.camera.right = 15;
    dir.shadow.camera.top = 15;
    dir.shadow.camera.bottom = -15;
    dir.shadow.bias = -0.00012;
    dir.shadow.normalBias = .035;
    dir.shadow.radius = 3;
    scene.add(hemi, dir, new THREE.AmbientLight('#FFFFFF', .24));

    const env = assets ? buildAssetCampus(scene,assets) : buildCampusEnvironment(scene);
    const points = collectCampusPoints(scene,expanded);
    pointsRef.current = points;
    controls.target.copy(fitCampus(camera,points,width,height));
    controls.update();
    const rigs = new Map<string, CharacterRig>();
    const motions = new Map<string, AgentMotionState>();

    const syncCharacters = () => {
      const currentList = campusAgentsRef.current;
      const activeIds = new Set(currentList.map((a) => a.id));

      for (const [id, rig] of rigs.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(rig.root);
          const disposed = new Set<THREE.Material>();
          rig.root.traverse(obj=>{
            if(!(obj instanceof THREE.Mesh))return;
            obj.geometry.dispose();
            for(const m of Array.isArray(obj.material)?obj.material:[obj.material]){
              if(disposed.has(m))continue;
              disposed.add(m);m.dispose();
            }
          });
          rigs.delete(id);
          motions.delete(id);
        }
      }

      for (const ag of currentList) {
        let rig = rigs.get(ag.id);
        const targetStation = visualStationFor(ag,ag.isQuarantined?'security-lab':ag.currentStation,expanded);

        if (!rig) {
          rig = (assets && buildAssetCharacter(ag,assets)) || buildCharacterRig(ag);
          rig.root.scale.setScalar(ag.id === 'agent-paradox' ? 1.08 : 1.0);
          const initPos =
            targetStation === 'paradox-hq' && ag.id !== 'agent-paradox'
              ? getHqCollabSlot(ag, currentList)
              : getIdleOrQuarantinePosition(ag, currentList, expanded);
          rig.root.position.copy(initPos);
          rig.root.position.y += .055;
          rig.root.rotation.y = VISUAL_ISLAND_COORDS[targetStation].facingAngle;
          rigs.set(ag.id, rig);
          scene.add(rig.root);
          motions.set(ag.id, {
            lastStation: targetStation,
            phase: 'idle',
            fromStation: targetStation,
            toStation: targetStation,
            originPortal: VISUAL_ISLAND_COORDS[targetStation].portalPos.clone(),
            destPortal: VISUAL_ISLAND_COORDS[targetStation].portalPos.clone(),
            pauseUntil: 0,
          });
        }

        const motion = motions.get(ag.id)!;
        if (motion.lastStation !== targetStation && ag.id !== 'agent-paradox' && !ag.isQuarantined) {
          // Real backend station change -> walk to origin portal, flash & teleport, walk to target!
          const fromSt = motion.lastStation;
          motion.fromStation = fromSt;
          motion.toStation = targetStation;
          motion.lastStation = targetStation;
          motion.originPortal = VISUAL_ISLAND_COORDS[fromSt].portalPos.clone().add(new THREE.Vector3(0,.12,0));
          motion.destPortal = VISUAL_ISLAND_COORDS[targetStation].portalPos.clone().add(new THREE.Vector3(0,.12,0));
          motion.phase = reducedMotionRef.current ? 'walk-to-target' : 'walk-to-portal';
          portalFlashUntilRef.current.set(fromSt, Date.now() + 1400);
        } else if (motion.lastStation !== targetStation) {
          motion.lastStation = targetStation;
          motion.phase = 'idle';
        }
      }
    };

    syncCharacters();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const getHitObject = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const targets: THREE.Object3D[] = [
        ...Array.from(rigs.values()).map((r) => r.root),
        ...Array.from(env.stationGroups.values()),
      ];
      return raycaster.intersectObjects(targets, true);
    };

    const findUserData = (obj: THREE.Object3D | null, key: string): string | null => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (typeof cur.userData?.[key] === 'string') return cur.userData[key] as string;
        cur = cur.parent;
      }
      return null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (dist > 7) return;
      const hits = getHitObject(ev);
      for (const hit of hits) {
        const agentId = findUserData(hit.object, 'agentId');
        if (agentId) {
          onSelectAgentRef.current(agentId);
          return;
        }
        const stationId = findUserData(hit.object, 'stationId') as StationId | null;
        if (stationId && onSelectStationRef.current) {
          onSelectStationRef.current(stationId);
          return;
        }
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      const hits = getHitObject(ev);
      let found: string | null = null;
      for (const hit of hits) {
        const agentId = findUserData(hit.object, 'agentId');
        if (agentId) {
          const a = campusAgentsRef.current.find((x) => x.id === agentId);
          if (a) {
            found = `${a.name} (${a.agentClass} • ${a.workflowState.toUpperCase()})`;
            break;
          }
        }
      }
      setHoveredName(found);
      renderer.domElement.style.cursor = found ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 480;
      controls.target.copy(fitCampus(camera,points,w,h));
      controls.update();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();
    const tmpPrevPos = new THREE.Vector3();

    const projectAnchor = (
      el: HTMLDivElement | null,
      worldPos: [number, number, number],
      baseW: number,
      baseH: number,
    ) => {
      if (!el || !container) return;
      projVec.set(worldPos[0], worldPos[1], worldPos[2]).project(camera);
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      const scale = Math.max(0.55, Math.min(1, cw / 720));
      const boxW = Math.round(baseW * scale);
      const boxH = Math.round(baseH * scale);
      const sx = (projVec.x * 0.5 + 0.5) * cw;
      const sy = (-projVec.y * 0.5 + 0.5) * ch;
      el.style.left = `${Math.max(8, Math.min(cw - boxW - 8, sx - boxW / 2))}px`;
      el.style.top = `${Math.max(8, Math.min(ch - boxH - 8, sy - boxH / 2))}px`;
      el.style.width = `${boxW}px`;
      el.style.height = `${boxH}px`;
    };

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      syncCharacters();
      const dt = Math.min(clock.getDelta(), 0.14);
      const stepAlpha = Math.min(1, 1 - Math.exp(-10 * dt));
      const t = clock.elapsedTime;
      const rm = reducedMotionRef.current;
      const currentList = campusAgentsRef.current;
      const task = activeTaskRef.current;
      const nowMs = Date.now();

      for (const ag of currentList) {
        const rig = rigs.get(ag.id);
        const motion = motions.get(ag.id);
        if (!rig || !motion) continue;

        tmpPrevPos.copy(rig.root.position);

        const destTarget =
          !ag.isQuarantined && ag.id !== 'agent-paradox' && ag.currentStation === 'paradox-hq'
            ? getHqCollabSlot(ag, currentList)
            : getIdleOrQuarantinePosition(ag, currentList, expanded);

        destTarget.y += .055;
        if (rm || ag.isQuarantined) {
          rig.root.position.copy(destTarget);
          motion.phase = 'idle';
        } else if (motion.phase === 'walk-to-portal') {
          rig.root.position.lerp(motion.originPortal, stepAlpha);
          if (rig.root.position.distanceTo(motion.originPortal) < 0.28) {
            motion.phase = 'portal-flash';
            motion.pauseUntil = nowMs + 160;
            portalFlashUntilRef.current.set(motion.fromStation, nowMs + 1200);
            portalFlashUntilRef.current.set(motion.toStation, nowMs + 1400);
            rig.root.position.copy(motion.destPortal);
          }
        } else if (motion.phase === 'portal-flash') {
          rig.root.position.copy(motion.destPortal);
          if (nowMs >= motion.pauseUntil) {
            motion.phase = 'walk-to-target';
          }
        } else if (motion.phase === 'walk-to-target') {
          rig.root.position.lerp(destTarget, stepAlpha);
          if (rig.root.position.distanceTo(destTarget) < 0.16) {
            rig.root.position.copy(destTarget);
            motion.phase = 'idle';
          }
        } else {
          // Normal state-driven positioning (e.g. Paradox walking between desk and table)
          rig.root.position.lerp(destTarget, Math.min(1, dt * 8));
        }

        const stepDist = tmpPrevPos.distanceTo(rig.root.position);
        const isWalking = !rm && stepDist > 0.014 && !ag.isQuarantined;

        // Character rotation (faces walk path while moving; faces desk/table/camera when stationed)
        if (isWalking) {
          const dx = rig.root.position.x - tmpPrevPos.x;
          const dz = rig.root.position.z - tmpPrevPos.z;
          rig.root.rotation.y = Math.atan2(dx, dz);
        } else if (ag.id === 'agent-paradox' && ag.workflowState === 'analyzing') {
          rig.root.rotation.y = Math.PI * 0.85;
        } else if (!ag.isQuarantined && ag.currentStation === 'paradox-hq') {
          if (ag.id === 'agent-paradox') {
            const anySummoned = currentList.some(
              (a) => a.id !== 'agent-paradox' && !a.isQuarantined && a.currentStation === 'paradox-hq',
            );
            rig.root.rotation.y = anySummoned ? 0 : ISLAND_COORDS['paradox-hq'].facingAngle;
          } else {
            const angle = Math.atan2(
              HQ_COLLAB_CENTER.x - rig.root.position.x,
              HQ_COLLAB_CENTER.z - rig.root.position.z,
            );
            rig.root.rotation.y = Math.max(-0.7, Math.min(0.9, angle));
          }
        } else {
          rig.root.rotation.y = VISUAL_ISLAND_COORDS[visualStationFor(ag,ag.homeStation,expanded)].facingAngle;
        }

        // Quarantine visual feedback
        rig.cage.visible = ag.isQuarantined;
        for (const mat of rig.bodyMatList) {
          if (ag.isQuarantined) {
            mat.emissive.set('#FF3B5C');
            mat.emissiveIntensity = 0.56;
          } else {
            mat.emissive.set('#000000');
            mat.emissiveIntensity = 0;
          }
        }

        const ringMat = rig.statusRing.material as THREE.MeshBasicMaterial;
        ringMat.color.set(
          ag.isQuarantined
            ? '#FF3B5C'
            : ag.workflowState === 'verifying'
              ? '#7BFFB1'
              : ag.workflowState === 'analyzing' || ag.workflowState === 'searching'
                ? '#F5FF00'
                : ag.availability === 'busy'
                  ? '#00E5F0'
                  : '#22C55E',
        );

        // Articulated legs, arms, blinking & subtle bounce
        if (!rm) {
          const blinkCycle = (t + ag.name.length * 0.7) % 4.2;
          const eyeScaleY = blinkCycle > 4.05 ? 0.15 : 1;
          rig.eyeL.scale.y = eyeScaleY;
          rig.eyeR.scale.y = eyeScaleY;

          if (isWalking) {
            const stride = Math.sin(t * 15);
            rig.leftLeg.rotation.x = stride * 0.65;
            rig.rightLeg.rotation.x = -stride * 0.65;
            rig.leftArm.rotation.x = -stride * 0.52;
            rig.rightArm.rotation.x = stride * 0.52;
            rig.head.position.y = (rig.head.userData.restY ?? 1.33) + Math.abs(stride) * 0.035;
          } else {
            rig.leftLeg.rotation.x *= 0.8;
            rig.rightLeg.rotation.x *= 0.8;
            if (ag.workflowState === 'analyzing' || ag.workflowState === 'working') {
              rig.leftArm.rotation.x = Math.sin(t * 9) * 0.42 - 0.48;
              rig.rightArm.rotation.x = Math.cos(t * 9) * 0.42 - 0.48;
              rig.head.rotation.y = Math.sin(t * 2.4) * 0.14;
            } else if (ag.workflowState === 'verifying') {
              rig.rightArm.rotation.x = -0.85 + Math.sin(t * 5) * 0.18;
              rig.leftArm.rotation.x = 0.06;
              rig.head.rotation.y = Math.sin(t * 3) * 0.18;
            } else {
              rig.leftArm.rotation.x = Math.sin(t * 2 + ag.name.length) * 0.06;
              rig.rightArm.rotation.x = -Math.sin(t * 2 + ag.name.length) * 0.06;
              rig.head.rotation.y = Math.sin(t * 1.1 + ag.name.length) * 0.09;
              rig.head.position.y = (rig.head.userData.restY ?? 1.33) + Math.sin(t * 2.5 + ag.name.length) * 0.016;
            }
          }
        } else {
          rig.leftLeg.rotation.set(0,0,0); rig.rightLeg.rotation.set(0,0,0);
          rig.leftArm.rotation.set(0,0,0); rig.rightArm.rotation.set(0,0,0);
          rig.head.position.y=rig.head.userData.restY ?? 1.33; rig.head.rotation.set(0,0,0);
          rig.eyeL.scale.y=1; rig.eyeR.scale.y=1;
        }
      }

      // Teleport portals pulse & sparkles
      for (const [stId, beam] of env.portalBeams.entries()) {
        const flashEnd = portalFlashUntilRef.current.get(stId) || 0;
        const mat = beam.material as THREE.MeshBasicMaterial;
        const ring = env.portalRings.get(stId);
        const hoverRing = env.portalHoverRings.get(stId);
        if (flashEnd > nowMs) {
          mat.opacity = 0.52;
          beam.scale.set(1.26, 1.22, 1.26);
          if (ring) ring.scale.setScalar(1.16);
          if (hoverRing && !rm) {
            hoverRing.position.y = 0.38 + ((t * 1.4) % 1.15);
            hoverRing.scale.setScalar(1.15);
          }
        } else {
          mat.opacity = 0.16;
          beam.scale.set(1, 1, 1);
          if (ring && !rm) ring.scale.setScalar(1 + Math.sin(t * 3) * 0.04);
          if (hoverRing && !rm) {
            hoverRing.position.y = 0.65 + Math.sin(t * 2.5 + stId.length) * 0.28;
            hoverRing.scale.setScalar(1);
          }
        }
      }

      if (!rm) {
        for (const sp of env.portalSparkles) {
          sp.mesh.position.y = sp.basePos.y + Math.sin(t * 3.1 + sp.phase) * 0.28;
          sp.mesh.rotation.y += 0.04;
        }
      }

      if (env.hqCollabRing) {
        const cMat = env.hqCollabRing.material as THREE.MeshStandardMaterial;
        const isActive =
          task && ['forming_team', 'running', 'awaiting_approval'].includes(task.status);
        cMat.emissiveIntensity = isActive ? 0.95 + Math.sin(t * 5) * 0.35 : 0.45;
      }

      controls.update();
      renderer.render(scene, camera);

      // Projected guided-tour anchors
      projectAnchor(hqOverlayRef.current, [0, 1.35, -1.85], 240, 160);
      const hp = ISLAND_COORDS['paradox-hq'].portalPos;
      projectAnchor(portalOverlayRef.current, [hp.x, hp.y + 0.8, hp.z], 105, 105);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      controls.dispose();
      const disposed = new Set<THREE.Material>();
      scene.traverse(obj => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.geometry.dispose();
        for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
          if (disposed.has(m)) continue;
          disposed.add(m);
          const textured = m as THREE.MeshBasicMaterial;
          textured.map?.dispose();
          m.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
      cameraRef.current = null;
      controlsRef.current = null;
      pointsRef.current = null;
    };
  }, [use2dFallback, assetsReady, assets]);

  const handleResetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      const cw = containerRef.current?.clientWidth || 800;
      const ch = containerRef.current?.clientHeight || 480;
      if (!pointsRef.current) return;
      controlsRef.current.target.copy(fitCampus(cameraRef.current,pointsRef.current,cw,ch));
      controlsRef.current.update();
    }
  };

  const quarantinedCount = useMemo(
    () => agents.filter((a) => a.isQuarantined).length,
    [agents],
  );

  return (
    <div data-tour-id="world-map" className="nb-card overflow-hidden bg-[#FFFDF4]">
      {/* Compact Top Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[#0A0A0A] bg-[#0A0A0A] px-3 py-1.5 text-[#FAF8E6]">
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-extrabold">
          <span className="border border-[#0A0A0A] bg-[#FF77BD] px-2 py-0.5 text-[10px] text-[#0A0A0A] -rotate-2">
            THE AGENT ARCHIPELAGO
          </span>
          <span className="text-[#F5FF00]">
            {activeTask
              ? `PHASE: ${(['paused', 'stopped', 'failed'].includes(activeTask.status)
                  ? activeTask.status
                  : activeTask.missionPhase
                ).toUpperCase()}`
              : 'CAMPUS_IDLE'}
          </span>
          {expanded && <span className="bg-[#7BFFB1] px-2 py-0.5 text-[10px] text-[#0A0A0A]">{campusAgents.filter(a=>!a.isSyntheticAdversary).length} AGENTS · 7 ISLANDS</span>}
          {hoveredName && (
            <span className="border border-[#00E5F0] bg-[#14161D] px-2 py-0.5 text-[10px] text-[#00E5F0]">
              {hoveredName}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold">
          {quarantinedCount > 0 && (
            <span className="inline-flex items-center gap-1 bg-[#FF4D6D] px-2 py-0.5 text-[#0A0A0A]">
              <ShieldAlert className="h-3 w-3" /> {quarantinedCount} QUARANTINED
            </span>
          )}
          {!use2dFallback && (
            <button
              onClick={handleResetCamera}
              className="inline-flex items-center gap-1 border border-[#FAF8E6]/60 bg-[#1B1E28] px-2 py-0.5 text-[#FAF8E6] hover:bg-[#00E5F0] hover:text-[#0A0A0A]"
              title="Reset isometric camera"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">RESET CAM</span>
            </button>
          )}
          <button
            onClick={() => setForce2d((v) => !v)}
            className="inline-flex items-center gap-1 border border-[#FAF8E6]/60 bg-[#1B1E28] px-2 py-0.5 text-[#F5FF00] hover:bg-[#F5FF00] hover:text-[#0A0A0A]"
          >
            {use2dFallback ? <Box className="h-3.5 w-3.5" /> : <LayoutGrid className="h-3.5 w-3.5" />}
            <span>{use2dFallback ? '3D VOXEL' : '2D MAP'}</span>
          </button>
        </div>
      </div>

      {/* 3D Orthographic Voxel Canvas OR Accessible 2D Blueprint Map */}
      {!use2dFallback ? (
        <div className="agentverse-viewport relative w-full">
          <div ref={containerRef} className="h-full w-full touch-none" />
          {!assetsReady && <div className="absolute inset-0 flex items-center justify-center bg-[#FAF8E6] font-mono text-sm font-bold">LOADING 3D ASSETS…</div>}


          {/* Screen-space projected tour anchor boxes */}
          <div
            ref={hqOverlayRef}
            data-tour-id="station-paradox-hq"
            className="pointer-events-none absolute"
            aria-hidden="true"
          />
          <div
            ref={portalOverlayRef}
            data-tour-id="teleport-portals"
            className="pointer-events-none absolute"
            aria-hidden="true"
          />

          {/* Compact Station Quick Pills Overlay sitting cleanly inside bottom margin */}
          <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 flex items-center justify-center gap-1.5">
            <div className="pointer-events-auto grid max-w-full grid-cols-2 gap-1 sm:flex sm:gap-1.5">
              {STATIONS.map((st) => (
                <button
                  key={st.id}
                  onClick={() => onSelectStation && onSelectStation(st.id)}
                  style={{ backgroundColor: st.color }}
                  className="nb-btn-sm shrink-0 px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase text-[#0A0A0A] sm:px-2.5 sm:py-0.5 sm:text-[10px]"
                >
                  {st.label}
                </button>
              ))}
            </div>
            <span className="sr-only">
              DRAG TO ORBIT • PINCH/SCROLL TO ZOOM • CLICK AGENT FOR PASSPORT
            </span>
          </div>
        </div>
      ) : (
        <div className="nb-graph-bg grid gap-4 p-4 sm:grid-cols-2">
          <div
            data-tour-id="teleport-portals"
            className="col-span-full flex items-center justify-between border-2 border-[#0A0A0A] bg-[#00E5F0] px-3 py-1.5 font-mono text-[11px] font-extrabold uppercase"
          >
            <span>2D PORTAL RELAY // ACTIVE SQUAD TELEPORTS BETWEEN STATIONS &amp; HQ</span>
          </div>
          {STATIONS.map((st) => {
            const stationed = campusAgents.filter(
              (a) => (a.isQuarantined ? 'security-lab' : a.currentStation) === st.id,
            );
            return (
              <div
                key={st.id}
                data-tour-id={st.id === 'paradox-hq' ? 'station-paradox-hq' : undefined}
                className="nb-card-sm bg-[#FFFDF4]"
              >
                <div
                  className="flex items-center justify-between border-b-2 border-[#0A0A0A] px-3 py-2 font-mono text-xs font-extrabold uppercase"
                  style={{ backgroundColor: st.color }}
                >
                  <span>{st.label}</span>
                  <span>{stationed.length} UNITS</span>
                </div>
                <div className="space-y-2 p-3">
                  {stationed.map((ag) => (
                    <button
                      key={ag.id}
                      onClick={() => onSelectAgent(ag.id)}
                      className="nb-btn-sm flex w-full items-center justify-between bg-[#FAF8E6] p-2 text-left"
                    >
                      <div className="flex items-center gap-2.5">
                        <AgentAvatar agent={ag} size={36} />
                        <div>
                          <div className="font-display text-xs font-bold uppercase">
                            {ag.name}
                          </div>
                          <div className="font-mono text-[10px] font-bold">
                            {ag.agentClass} • {ag.workflowState.toUpperCase()}
                            {expanded ? ` (${visualStationFor(ag, ag.isQuarantined ? 'security-lab' : ag.currentStation, true).replace('-island', '').replace('-', ' ')})` : ''}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`border border-[#0A0A0A] px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${
                          ag.isQuarantined ? 'bg-[#FF77BD]' : 'bg-[#7BFFB1]'
                        }`}
                      >
                        TR:{ag.reputation.toFixed(0)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

