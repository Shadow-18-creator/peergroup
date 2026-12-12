import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { KnowledgeNetworkSvg } from './KnowledgeNetworkSvg';

interface KnowledgeNetwork3DProps {
  activeBeat: 0 | 1 | 2;
  reducedMotion: boolean;
}

type CameraPresetId = 'cinematic' | 'wide' | 'top';

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { pos: [number, number, number]; target: [number, number, number]; label: string }
> = {
  cinematic: { pos: [0.0, 0.55, 5.45], target: [0.0, -0.05, 0.0], label: 'Focus' },
  wide: { pos: [3.1, 1.65, 4.95], target: [0.0, -0.05, 0.0], label: 'Orbit' },
  top: { pos: [0.0, 5.45, 1.55], target: [0.0, 0.0, 0.0], label: 'Top' },
};

const BEAT_BADGE_LABELS: readonly string[] = [
  'Single Peer Hand · Drag to orbit',
  'Peer Handshake · Drag to orbit',
  '5-Hand Unity Circle · Drag to orbit',
];

interface FingerRig {
  proximal: THREE.Group;
  middle: THREE.Group;
  distal: THREE.Group;
  curlScale: number;
}

interface HandRig {
  poseGroup: THREE.Group;
  handModel: THREE.Group;
  fingers: FingerRig[];
  thumbBase: THREE.Group;
  thumbMid: THREE.Group;
  thumbTip: THREE.Group;
  cuffGlowMat: THREE.MeshStandardMaterial;
}

function createStudioFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;

    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, size / 2);
    grad.addColorStop(0, '#0D2240');
    grad.addColorStop(0.45, '#071429');
    grad.addColorStop(0.82, '#040B18');
    grad.addColorStop(1, '#030813');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(0, 217, 255, 0.11)';
    ctx.lineWidth = 1;
    for (const radius of [72, 138, 206]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(125, 211, 252, 0.05)';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 48, cy + Math.sin(a) * 48);
      ctx.lineTo(cx + Math.cos(a) * 238, cy + Math.sin(a) * 238);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      8,
      size / 2,
      size / 2,
      size / 2
    );
    grad.addColorStop(0, 'rgba(2, 6, 18, 0.62)');
    grad.addColorStop(0.55, 'rgba(2, 6, 18, 0.24)');
    grad.addColorStop(1, 'rgba(2, 6, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

function createCeramicRoughnessTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#585858';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const wave =
          Math.sin(x * 0.14 + y * 0.09) * 10 +
          Math.cos(x * 0.27 - y * 0.21) * 7 +
          Math.sin((x + y) * 0.05) * 6;
        const v = Math.max(52, Math.min(126, Math.round(86 + wave)));
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createPhalanxGeometry(
  length: number,
  baseR: number,
  tipR: number,
  isDistal: boolean,
  segments = 16
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  if (isDistal) {
    pts.push(new THREE.Vector2(baseR * 0.96, 0));
    pts.push(new THREE.Vector2(baseR * 0.94, length * 0.18));
    pts.push(new THREE.Vector2(baseR * 0.88, length * 0.52));
    pts.push(new THREE.Vector2(tipR * 0.95, length * 0.78));
    pts.push(new THREE.Vector2(tipR * 0.76, length * 0.92));
    pts.push(new THREE.Vector2(tipR * 0.42, length * 0.985));
    pts.push(new THREE.Vector2(0.001, length));
  } else {
    pts.push(new THREE.Vector2(baseR * 0.98, 0));
    pts.push(new THREE.Vector2(baseR * 0.92, length * 0.22));
    pts.push(new THREE.Vector2((baseR + tipR) * 0.46, length * 0.54));
    pts.push(new THREE.Vector2(tipR * 0.96, length * 0.84));
    pts.push(new THREE.Vector2(tipR * 0.99, length));
  }
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

function createForearmGeometry(length = 1.48, segments = 24): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -length),
    new THREE.Vector2(0.22, -length + 0.03),
    new THREE.Vector2(0.335, -length + 0.14),
    new THREE.Vector2(0.35, -length * 0.72),
    new THREE.Vector2(0.325, -length * 0.44),
    new THREE.Vector2(0.295, -length * 0.2),
    new THREE.Vector2(0.278, -0.06),
    new THREE.Vector2(0.268, 0.04),
    new THREE.Vector2(0.001, 0.08),
  ];
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.scale(1.04, 1.0, 0.72);
  geo.computeVertexNormals();
  return geo;
}

function createPalmGeometry(lowPoly = false): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.24, -0.02);
  shape.bezierCurveTo(0.39, 0.16, 0.43, 0.52, 0.39, 0.82);
  shape.bezierCurveTo(0.25, 0.91, 0.02, 0.92, -0.16, 0.86);
  shape.bezierCurveTo(-0.31, 0.81, -0.40, 0.74, -0.41, 0.60);
  shape.bezierCurveTo(-0.42, 0.38, -0.35, 0.15, -0.24, -0.02);
  shape.bezierCurveTo(-0.08, -0.08, 0.10, -0.08, 0.24, -0.02);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.10,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.055,
    bevelSegments: lowPoly ? 3 : 6,
    curveSegments: lowPoly ? 8 : 14,
  });
  geo.translate(0, 0, -0.05);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an articulated sculptural right hand in local coordinates:
 *   +X = thumb (radial), -X = pinky (ulnar), +Y = wrist->fingertips, +Z = palm (curl direction).
 */
function buildArticulatedHand(opts: {
  skinMat: THREE.MeshPhysicalMaterial;
  nailMat: THREE.MeshPhysicalMaterial;
  cuffMetalMat: THREE.MeshStandardMaterial;
  cuffGlowColor: string;
  forearmLength?: number;
  lowPoly?: boolean;
}): HandRig {
  const poseGroup = new THREE.Group();
  const handModel = new THREE.Group();
  poseGroup.add(handModel);

  const {
    skinMat,
    nailMat,
    cuffMetalMat,
    cuffGlowColor,
    forearmLength = 1.48,
    lowPoly = false,
  } = opts;
  const latheSegs = lowPoly ? 9 : 16;

  // 1. Sculpted forearm & wrist
  const forearm = new THREE.Mesh(
    createForearmGeometry(forearmLength, lowPoly ? 14 : 24),
    skinMat
  );
  forearm.castShadow = true;
  forearm.receiveShadow = true;
  handModel.add(forearm);

  // Sleek metallic wrist cuff + subtle luminous hairline accent
  const cuffGroup = new THREE.Group();
  cuffGroup.position.set(0, -0.22, 0);
  cuffGroup.scale.set(1.05, 1.0, 0.74);

  const cuffRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.304, 0.026, lowPoly ? 10 : 14, lowPoly ? 22 : 36),
    cuffMetalMat
  );
  cuffRing.rotation.x = Math.PI / 2;
  cuffGroup.add(cuffRing);

  const cuffGlowMat = new THREE.MeshStandardMaterial({
    color: cuffGlowColor,
    emissive: cuffGlowColor,
    emissiveIntensity: 0.9,
    roughness: 0.2,
    metalness: 0.3,
  });
  const cuffTrim = new THREE.Mesh(
    new THREE.TorusGeometry(0.316, 0.011, 10, lowPoly ? 22 : 36),
    cuffGlowMat
  );
  cuffTrim.rotation.x = Math.PI / 2;
  cuffTrim.position.y = 0.022;
  cuffGroup.add(cuffTrim);
  handModel.add(cuffGroup);

  // 2. Contoured palm + smoothly integrated palmar/dorsal fullness
  const palm = new THREE.Mesh(createPalmGeometry(lowPoly), skinMat);
  palm.castShadow = true;
  palm.receiveShadow = true;
  handModel.add(palm);

  const padGeo = new THREE.SphereGeometry(1, lowPoly ? 10 : 18, lowPoly ? 8 : 14);

  const thenar = new THREE.Mesh(padGeo, skinMat);
  thenar.position.set(0.20, 0.26, 0.052);
  thenar.scale.set(0.23, 0.31, 0.09);
  thenar.rotation.z = -0.16;
  handModel.add(thenar);

  const hypothenar = new THREE.Mesh(padGeo, skinMat);
  hypothenar.position.set(-0.21, 0.34, 0.046);
  hypothenar.scale.set(0.18, 0.34, 0.086);
  hypothenar.rotation.z = 0.06;
  handModel.add(hypothenar);

  const dorsalArch = new THREE.Mesh(padGeo, skinMat);
  dorsalArch.position.set(0.0, 0.44, -0.04);
  dorsalArch.scale.set(0.37, 0.42, 0.088);
  handModel.add(dorsalArch);

  const jointGeo = new THREE.SphereGeometry(1, lowPoly ? 9 : 14, lowPoly ? 7 : 12);
  const nailGeo = new THREE.SphereGeometry(1, lowPoly ? 7 : 10, lowPoly ? 5 : 8);

  // 3. Four articulated fingers (Index, Middle, Ring, Pinky)
  const fingerSpecs = [
    {
      x: 0.35,
      y: 0.84,
      z: 0.01,
      splayZ: -0.035,
      lengths: [0.42, 0.27, 0.20] as const,
      radii: [0.084, 0.075, 0.066, 0.056] as const,
      curlScale: 0.94,
    },
    {
      x: 0.11,
      y: 0.89,
      z: 0.0,
      splayZ: -0.008,
      lengths: [0.46, 0.29, 0.21] as const,
      radii: [0.088, 0.078, 0.069, 0.059] as const,
      curlScale: 1.0,
    },
    {
      x: -0.13,
      y: 0.85,
      z: 0.01,
      splayZ: 0.025,
      lengths: [0.42, 0.27, 0.20] as const,
      radii: [0.083, 0.074, 0.065, 0.055] as const,
      curlScale: 1.04,
    },
    {
      x: -0.36,
      y: 0.76,
      z: 0.022,
      splayZ: 0.07,
      lengths: [0.34, 0.22, 0.17] as const,
      radii: [0.073, 0.064, 0.056, 0.048] as const,
      curlScale: 1.1,
    },
  ];

  const fingers: FingerRig[] = [];

  for (const spec of fingerSpecs) {
    const [l1, l2, l3] = spec.lengths;
    const [r0, r1, r2, r3] = spec.radii;

    const proximal = new THREE.Group();
    proximal.position.set(spec.x, spec.y, spec.z);
    proximal.rotation.z = spec.splayZ;

    const mcp = new THREE.Mesh(jointGeo, skinMat);
    mcp.scale.set(r0 * 1.04, r0 * 1.04, r0 * 1.02);
    proximal.add(mcp);

    const seg1 = new THREE.Mesh(
      createPhalanxGeometry(l1, r0, r1, false, latheSegs),
      skinMat
    );
    seg1.castShadow = true;
    seg1.receiveShadow = true;
    proximal.add(seg1);

    const middle = new THREE.Group();
    middle.position.set(0, l1, 0);
    const pip = new THREE.Mesh(jointGeo, skinMat);
    pip.scale.set(r1 * 1.01, r1 * 1.01, r1 * 1.01);
    middle.add(pip);

    const seg2 = new THREE.Mesh(
      createPhalanxGeometry(l2, r1, r2, false, latheSegs),
      skinMat
    );
    seg2.castShadow = true;
    seg2.receiveShadow = true;
    middle.add(seg2);
    proximal.add(middle);

    const distal = new THREE.Group();
    distal.position.set(0, l2, 0);
    const dip = new THREE.Mesh(jointGeo, skinMat);
    dip.scale.set(r2 * 1.01, r2 * 1.01, r2 * 1.01);
    distal.add(dip);

    const seg3 = new THREE.Mesh(
      createPhalanxGeometry(l3, r2, r3, true, latheSegs),
      skinMat
    );
    seg3.castShadow = true;
    seg3.receiveShadow = true;
    distal.add(seg3);

    const nail = new THREE.Mesh(nailGeo, nailMat);
    nail.position.set(0, l3 * 0.68, -r3 * 0.78);
    nail.scale.set(r3 * 0.72, l3 * 0.34, r3 * 0.24);
    distal.add(nail);

    middle.add(distal);
    handModel.add(proximal);

    fingers.push({ proximal, middle, distal, curlScale: spec.curlScale });
  }

  // 4. Opposable Thumb (3 articulated segments on radial +X side)
  const thumbAnchor = new THREE.Group();
  thumbAnchor.position.set(0.32, 0.22, 0.075);
  thumbAnchor.rotation.order = 'ZYX';
  thumbAnchor.rotation.z = -0.52;
  thumbAnchor.rotation.y = -0.64;
  thumbAnchor.rotation.x = 0.24;
  handModel.add(thumbAnchor);

  const thumbBase = new THREE.Group();
  const cmcJoint = new THREE.Mesh(jointGeo, skinMat);
  cmcJoint.scale.set(0.13, 0.13, 0.12);
  thumbBase.add(cmcJoint);

  const tMetaLen = 0.31;
  const tMeta = new THREE.Mesh(
    createPhalanxGeometry(tMetaLen, 0.128, 0.11, false, latheSegs),
    skinMat
  );
  tMeta.castShadow = true;
  tMeta.receiveShadow = true;
  thumbBase.add(tMeta);
  thumbAnchor.add(thumbBase);

  const thumbMid = new THREE.Group();
  thumbMid.position.set(0, tMetaLen, 0);
  const tMcp = new THREE.Mesh(jointGeo, skinMat);
  tMcp.scale.set(0.112, 0.112, 0.108);
  thumbMid.add(tMcp);

  const tProxLen = 0.31;
  const tProx = new THREE.Mesh(
    createPhalanxGeometry(tProxLen, 0.11, 0.096, false, latheSegs),
    skinMat
  );
  tProx.castShadow = true;
  tProx.receiveShadow = true;
  thumbMid.add(tProx);
  thumbBase.add(thumbMid);

  const thumbTip = new THREE.Group();
  thumbTip.position.set(0, tProxLen, 0);
  const tIp = new THREE.Mesh(jointGeo, skinMat);
  tIp.scale.set(0.098, 0.098, 0.096);
  thumbTip.add(tIp);

  const tDistLen = 0.26;
  const tDist = new THREE.Mesh(
    createPhalanxGeometry(tDistLen, 0.096, 0.08, true, latheSegs),
    skinMat
  );
  tDist.castShadow = true;
  tDist.receiveShadow = true;
  thumbTip.add(tDist);

  const thumbNail = new THREE.Mesh(nailGeo, nailMat);
  thumbNail.position.set(0, tDistLen * 0.66, -0.064);
  thumbNail.scale.set(0.064, tDistLen * 0.34, 0.022);
  thumbTip.add(thumbNail);

  thumbMid.add(thumbTip);

  return {
    poseGroup,
    handModel,
    fingers,
    thumbBase,
    thumbMid,
    thumbTip,
    cuffGlowMat,
  };
}

function applyFingerCurl(
  hand: HandRig,
  prox: number,
  mid: number,
  dist: number,
  thumbBase: number,
  thumbMid: number,
  thumbTip: number,
  cascade = 0
) {
  for (let i = 0; i < 4; i++) {
    const f = hand.fingers[i];
    const s = f.curlScale;
    const extra = i * cascade;
    f.proximal.rotation.x = prox * s + extra;
    f.middle.rotation.x = mid * s + extra * 1.1;
    f.distal.rotation.x = dist * s + extra * 0.8;
  }
  hand.thumbBase.rotation.x = thumbBase;
  hand.thumbMid.rotation.x = thumbMid;
  hand.thumbTip.rotation.x = thumbTip;
}

export function KnowledgeNetwork3D({
  activeBeat,
  reducedMotion,
}: KnowledgeNetwork3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeBeatRef = useRef<0 | 1 | 2>(activeBeat);
  const targetCameraRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    lerping: boolean;
  }>({
    pos: new THREE.Vector3(...CAMERA_PRESETS.cinematic.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.cinematic.target),
    lerping: false,
  });

  const [webglFailed, setWebglFailed] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPresetId>('cinematic');
  const [controlsOpen, setControlsOpen] = useState(true);

  useEffect(() => {
    activeBeatRef.current = activeBeat;
  }, [activeBeat]);

  const applyCameraPreset = (presetId: CameraPresetId) => {
    setActivePreset(presetId);
    const preset = CAMERA_PRESETS[presetId];
    targetCameraRef.current.pos.set(...preset.pos);
    targetCameraRef.current.target.set(...preset.target);
    targetCameraRef.current.lerping = true;
  };

  useEffect(() => {
    if (reducedMotion) return;
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(gpuName);

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, isSoftwareGl ? 1 : 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#030A18');
    scene.fog = new THREE.FogExp2('#030A18', 0.038);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.62;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 45);
    camera.position.set(...CAMERA_PRESETS.cinematic.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 3.2;
    controls.maxDistance = 8.8;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.minPolarAngle = Math.PI * 0.14;
    controls.target.set(...CAMERA_PRESETS.cinematic.target);

    const onControlsStart = () => {
      targetCameraRef.current.lerping = false;
    };
    controls.addEventListener('start', onControlsStart);

    // 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#93C5FD', '#071329', 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF7ED', 2.25);
    keyLight.position.set(-3.2, 5.0, 4.4);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 16;
      keyLight.shadow.camera.left = -4;
      keyLight.shadow.camera.right = 4;
      keyLight.shadow.camera.top = 4;
      keyLight.shadow.camera.bottom = -4;
      keyLight.shadow.bias = -0.0004;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#00D9FF', 1.85);
    rimLight.position.set(3.8, 3.0, -3.8);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight('#3B82F6', 0.72);
    fillLight.position.set(2.2, -1.8, 3.4);
    scene.add(fillLight);

    const corePointLight = new THREE.PointLight('#38BDF8', 2.0, 5.5, 1.8);
    corePointLight.position.set(0, 0.15, 0.25);
    scene.add(corePointLight);

    // Studio floor disc + contact shadow
    const floorTex = createStudioFloorTexture();
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(6.2, 64),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.76,
        metalness: 0.14,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.78;
    floor.receiveShadow = true;
    scene.add(floor);

    const contactTex = createContactShadowTexture();
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 2.8),
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.85,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, -1.77, 0);
    scene.add(contactShadow);

    // Shared ceramic roughness map & curated PeerGroup ceramic finishes
    const ceramicRoughTex = createCeramicRoughnessTexture();

    const makeCeramicMat = (
      color: string,
      emissive: string,
      emissiveIntensity: number,
      metalness: number
    ) =>
      new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.44,
        roughnessMap: ceramicRoughTex,
        metalness,
        clearcoat: isSoftwareGl ? 0 : 0.36,
        clearcoatRoughness: 0.28,
        emissive,
        emissiveIntensity,
      });

    const pearlSkinMat = makeCeramicMat('#D8E8F8', '#0B2340', 0.12, 0.05);
    const iceSkinMat = makeCeramicMat('#8FC3EE', '#0B2B52', 0.18, 0.12);
    const skySkinMat = makeCeramicMat('#4682C9', '#09244D', 0.22, 0.16);
    const cobaltSkinMat = makeCeramicMat('#255294', '#082046', 0.28, 0.18);
    const frostSkinMat = makeCeramicMat('#B6D8F6', '#0A2548', 0.15, 0.08);

    const lightNailMat = new THREE.MeshPhysicalMaterial({
      color: '#F2F8FF',
      roughness: 0.18,
      metalness: 0.04,
      clearcoat: isSoftwareGl ? 0 : 0.7,
      clearcoatRoughness: 0.12,
    });
    const darkNailMat = new THREE.MeshPhysicalMaterial({
      color: '#639BE0',
      roughness: 0.2,
      metalness: 0.22,
      clearcoat: isSoftwareGl ? 0 : 0.75,
      clearcoatRoughness: 0.12,
    });

    const silverCuffMat = new THREE.MeshStandardMaterial({
      color: '#93B6D6',
      roughness: 0.26,
      metalness: 0.84,
    });
    const cyanCuffMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      roughness: 0.24,
      metalness: 0.82,
    });

    // =========================================================================
    // STAGE 0 — Beat 0 ("Everyone knows something."): SINGLE 3D SCULPTED HAND
    // =========================================================================
    const stageSolo = new THREE.Group();
    scene.add(stageSolo);

    const soloHand = buildArticulatedHand({
      skinMat: pearlSkinMat,
      nailMat: lightNailMat,
      cuffMetalMat: silverCuffMat,
      cuffGlowColor: '#00D9FF',
      forearmLength: 0.92,
      lowPoly: isSoftwareGl,
    });
    // Float cleanly above the bottom camera dock with balanced museum framing
    soloHand.poseGroup.position.set(0, -0.34, 0);
    soloHand.poseGroup.scale.setScalar(0.95);
    soloHand.handModel.rotation.x = -0.32;
    soloHand.handModel.rotation.y = -0.24;
    applyFingerCurl(soloHand, 0.20, 0.28, 0.18, 0.18, 0.22, 0.16, 0.055);
    stageSolo.add(soloHand.poseGroup);

    // Floating luminous electric-cyan knowledge crystal above the open palm
    const soloSparkGroup = new THREE.Group();
    soloSparkGroup.position.set(0.02, 0.56, 0.44);

    const soloPrism = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshPhysicalMaterial({
        color: '#00D9FF',
        emissive: '#00D9FF',
        emissiveIntensity: 1.05,
        roughness: 0.12,
        metalness: 0.18,
        clearcoat: isSoftwareGl ? 0 : 0.85,
      })
    );
    soloSparkGroup.add(soloPrism);

    const soloHaloRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.011, 12, 64),
      new THREE.MeshStandardMaterial({
        color: '#7DD3FC',
        emissive: '#00D9FF',
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.6,
        transparent: true,
        opacity: 0.72,
      })
    );
    soloHaloRing.rotation.x = Math.PI * 0.42;
    soloSparkGroup.add(soloHaloRing);

    const soloOuterRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.32, 0.008, 12, 84),
      new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: '#00D9FF',
        emissiveIntensity: 0.5,
        roughness: 0.25,
        metalness: 0.55,
        transparent: true,
        opacity: 0.34,
      })
    );
    soloOuterRing.rotation.x = Math.PI * 0.48;
    soloOuterRing.position.set(0, 0.12, 0);
    stageSolo.add(soloOuterRing);
    stageSolo.add(soloSparkGroup);

    // =========================================================================
    // STAGE 1 — Beat 1 ("Everyone has something to learn."): TWO HANDS SHAKING
    // =========================================================================
    const stageHandshake = new THREE.Group();
    stageHandshake.rotation.y = -0.16;
    stageHandshake.rotation.x = 0.06;
    scene.add(stageHandshake);

    const shakeLeft = buildArticulatedHand({
      skinMat: pearlSkinMat,
      nailMat: lightNailMat,
      cuffMetalMat: silverCuffMat,
      cuffGlowColor: '#7DD3FC',
      forearmLength: 1.55,
      lowPoly: isSoftwareGl,
    });
    // Left-entering right hand: palm faces -Z, fingers point +X, thumb UP
    shakeLeft.handModel.rotation.y = Math.PI;
    stageHandshake.add(shakeLeft.poseGroup);

    const shakeRight = buildArticulatedHand({
      skinMat: cobaltSkinMat,
      nailMat: darkNailMat,
      cuffMetalMat: cyanCuffMat,
      cuffGlowColor: '#00D9FF',
      forearmLength: 1.55,
      lowPoly: isSoftwareGl,
    });
    // Right-entering right hand: palm faces +Z, fingers point -X, thumb UP
    stageHandshake.add(shakeRight.poseGroup);

    // Soft atmospheric cyan energy glow + delicate ring framing the handshake
    const shakeGlowOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 16, 12),
      new THREE.MeshBasicMaterial({
        color: '#00D9FF',
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    shakeGlowOrb.position.set(0, 0.04, 0);
    stageHandshake.add(shakeGlowOrb);

    const shakeRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.52, 0.009, 12, 84),
      new THREE.MeshStandardMaterial({
        color: '#7DD3FC',
        emissive: '#00D9FF',
        emissiveIntensity: 0.72,
        roughness: 0.2,
        metalness: 0.6,
        transparent: true,
        opacity: 0.38,
      })
    );
    shakeRing.rotation.x = Math.PI * 0.36;
    shakeRing.rotation.y = 0.22;
    stageHandshake.add(shakeRing);

    // =========================================================================
    // STAGE 2 — Beat 2 ("Learning becomes powerful when it is shared."):
    // REVOLVING 3D CIRCLE OF 5 HANDS HOLDING EACH OTHER'S HAND / WRIST
    // =========================================================================
    const stageUnity = new THREE.Group();
    // Tilt unity circle toward the viewer so the full 5-hand ring reads dramatically in 3D
    stageUnity.rotation.x = 0.54;
    stageUnity.position.y = 0.18;
    scene.add(stageUnity);

    const unitySpinner = new THREE.Group();
    stageUnity.add(unitySpinner);

    const unityMaterials = [
      { skin: pearlSkinMat, nail: lightNailMat, cuff: silverCuffMat, glow: '#00D9FF' },
      { skin: cobaltSkinMat, nail: darkNailMat, cuff: cyanCuffMat, glow: '#38BDF8' },
      { skin: frostSkinMat, nail: lightNailMat, cuff: silverCuffMat, glow: '#00D9FF' },
      { skin: skySkinMat, nail: darkNailMat, cuff: cyanCuffMat, glow: '#7DD3FC' },
      { skin: iceSkinMat, nail: lightNailMat, cuff: cyanCuffMat, glow: '#00D9FF' },
    ];

    const ringRadius = 0.87;
    const handScale = 0.65;
    const unityHands: HandRig[] = [];

    // Pre-compute the 5 regular pentagon vertices in the XZ plane (counter-clockwise around +Y)
    const vertices: THREE.Vector3[] = [];
    for (let i = 0; i < 5; i++) {
      const a = -i * ((Math.PI * 2) / 5);
      vertices.push(new THREE.Vector3(Math.cos(a) * ringRadius, 0, Math.sin(a) * ringRadius));
    }

    const tmpForward = new THREE.Vector3();
    const tmpPalmDown = new THREE.Vector3();
    const tmpThumbIn = new THREE.Vector3();
    const tmpUp = new THREE.Vector3(0, 1, 0);
    const tmpDown = new THREE.Vector3(0, -1, 0);
    const tmpBasis = new THREE.Matrix4();

    for (let i = 0; i < 5; i++) {
      const spec = unityMaterials[i];
      const hand = buildArticulatedHand({
        skinMat: spec.skin,
        nailMat: spec.nail,
        cuffMetalMat: spec.cuff,
        cuffGlowColor: spec.glow,
        forearmLength: 0.96,
        lowPoly: isSoftwareGl,
      });

      const vCurr = vertices[i];
      const vNext = vertices[(i + 1) % 5];

      // Hand i's wrist sits cleanly at vertex vCurr (y = 0) and reaches along the chord to clasp vNext's wrist!
      tmpForward.subVectors(vNext, vCurr).normalize();
      // Smooth upward arch (+0.22 in Y) so each palm clears neighbor's wrist top before curling down around it
      tmpForward.addScaledVector(tmpUp, 0.22).normalize();

      // Palm (+Z_local) faces downward (-Y) orthogonal to handForward so curled fingers wrap around neighbor's wrist
      const dotDown = tmpDown.dot(tmpForward);
      tmpPalmDown.copy(tmpDown).addScaledVector(tmpForward, -dotDown).normalize();

      // Thumb (+X_local = Y_local x Z_local) points INWARD toward the glowing PeerGroup center
      tmpThumbIn.crossVectors(tmpForward, tmpPalmDown).normalize();

      tmpBasis.makeBasis(tmpThumbIn, tmpForward, tmpPalmDown);

      hand.poseGroup.position.copy(vCurr);
      hand.poseGroup.quaternion.setFromRotationMatrix(tmpBasis);
      hand.poseGroup.scale.setScalar(handScale);

      // Fingers wrap snugly over and under neighbor's wrist; thumb clasps inner edge
      applyFingerCurl(hand, 0.26, 0.98, 0.92, 0.48, 0.62, 0.48, 0.02);

      unitySpinner.add(hand.poseGroup);
      unityHands.push(hand);
    }

    // Glowing electric-cyan PeerGroup crystal & energy rings inside the 5-hand unity circle
    const unityCenterCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshPhysicalMaterial({
        color: '#00D9FF',
        emissive: '#00D9FF',
        emissiveIntensity: 1.1,
        roughness: 0.12,
        metalness: 0.22,
        clearcoat: isSoftwareGl ? 0 : 0.85,
      })
    );
    unityCenterCore.position.set(0, 0.05, 0);
    unitySpinner.add(unityCenterCore);

    const unityInnerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.90, 0.012, 12, 84),
      new THREE.MeshStandardMaterial({
        color: '#7DD3FC',
        emissive: '#00D9FF',
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.6,
        transparent: true,
        opacity: 0.55,
      })
    );
    unityInnerRing.rotation.x = Math.PI / 2;
    unityInnerRing.position.y = -0.14;
    unitySpinner.add(unityInnerRing);

    const unityOuterRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.74, 0.009, 12, 96),
      new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: '#2563EB',
        emissiveIntensity: 0.72,
        roughness: 0.24,
        metalness: 0.55,
        transparent: true,
        opacity: 0.42,
      })
    );
    unityOuterRing.rotation.x = Math.PI / 2;
    unityOuterRing.position.y = -0.08;
    unitySpinner.add(unityOuterRing);

    // Ambient floating knowledge motes (InstancedMesh — single draw call, zero GC)
    const moteCount = 26;
    const moteGeo = new THREE.OctahedronGeometry(0.032, 0);
    const moteMat = new THREE.MeshBasicMaterial({
      color: '#7DD3FC',
      transparent: true,
      opacity: 0.62,
    });
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    const moteData = Array.from({ length: moteCount }, (_, i) => {
      const golden = i * 2.3999632;
      return {
        angle: golden,
        radius: 1.55 + ((i * 37) % 100) * 0.017,
        yBase: -0.95 + ((i * 53) % 100) * 0.022,
        speed: 0.16 + ((i * 19) % 10) * 0.025,
        phase: i * 0.71,
        scale: 0.55 + ((i * 29) % 10) * 0.08,
      };
    });
    scene.add(motes);

    // Stage transition weights (initialized immediately to the active beat)
    const stageWeights: [number, number, number] = [
      activeBeatRef.current === 0 ? 1 : 0,
      activeBeatRef.current === 1 ? 1 : 0,
      activeBeatRef.current === 2 ? 1 : 0,
    ];

    const dummy = new THREE.Object3D();

    const updateStages = (elapsed: number) => {
      const [w0, w1, w2] = stageWeights;

      // --- Stage 0: Single 3D Hand ---
      stageSolo.visible = w0 > 0.015;
      if (stageSolo.visible) {
        const s0 = 0.78 + 0.22 * w0;
        stageSolo.scale.setScalar(s0);
        stageSolo.position.y = (1 - w0) * -0.45 + Math.sin(elapsed * 1.2) * 0.04;
        stageSolo.rotation.y = Math.sin(elapsed * 0.55) * 0.32;

        const breatheCurl = Math.sin(elapsed * 1.3) * 0.035;
        applyFingerCurl(
          soloHand,
          0.18 + breatheCurl,
          0.24 + breatheCurl * 1.1,
          0.16 + breatheCurl,
          0.16 + breatheCurl * 0.5,
          0.20,
          0.15,
          0.055
        );

        soloSparkGroup.position.y = 0.56 + Math.sin(elapsed * 2.1) * 0.05;
        soloPrism.rotation.y = elapsed * 0.85;
        soloPrism.rotation.x = Math.sin(elapsed * 0.7) * 0.25;
        soloHaloRing.rotation.z = elapsed * 0.65;
        soloOuterRing.rotation.z = -elapsed * 0.22;
      }

      // --- Stage 1: Two Hands Shaking ---
      stageHandshake.visible = w1 > 0.015;
      if (stageHandshake.visible) {
        const s1 = 0.80 + 0.20 * w1;
        stageHandshake.scale.setScalar(s1);

        // Smooth natural handshake cadence (up-and-down rhythmic shake!)
        const shakeWave = Math.sin(elapsed * 2.8);
        const shakeLift = shakeWave * 0.095;
        const shakePitch = shakeWave * 0.055;

        stageHandshake.position.y = (1 - w1) * -0.4 + shakeLift + 0.04;
        stageHandshake.rotation.y = -0.16 + Math.sin(elapsed * 0.45) * 0.06;

        const wristX = 1.18;
        const zOff = 0.178;
        const baseTilt = 0.16;

        shakeLeft.poseGroup.position.set(-wristX, -0.24, zOff);
        shakeLeft.poseGroup.rotation.set(0.03, 0.04, -Math.PI / 2 + baseTilt + shakePitch);

        shakeRight.poseGroup.position.set(wristX, -0.12, -zOff);
        shakeRight.poseGroup.rotation.set(-0.03, -0.04, Math.PI / 2 - baseTilt - shakePitch);

        const gripPulse = Math.sin(elapsed * 2.8 - 0.4) * 0.025;
        applyFingerCurl(
          shakeLeft,
          0.36 + gripPulse,
          0.84 + gripPulse,
          0.68 + gripPulse,
          0.35,
          0.45,
          0.35
        );
        applyFingerCurl(
          shakeRight,
          0.36 + gripPulse,
          0.84 + gripPulse,
          0.68 + gripPulse,
          0.35,
          0.45,
          0.35
        );

        shakeGlowOrb.scale.setScalar(0.95 + Math.sin(elapsed * 2.8) * 0.1);
        shakeRing.rotation.z = elapsed * 0.28;
      }

      // --- Stage 2: Revolving 5-Hand Unity Circle ---
      stageUnity.visible = w2 > 0.015;
      if (stageUnity.visible) {
        const s2 = 0.70 + 0.24 * w2;
        stageUnity.scale.setScalar(s2);
        stageUnity.position.y = 0.18 + (1 - w2) * -0.45 + Math.sin(elapsed * 1.1) * 0.035;
        // Continuous graceful 3D revolution of the 5-hand circle!
        unitySpinner.rotation.y = elapsed * 0.48;
        unityCenterCore.rotation.y = -elapsed * 1.1;
        unityCenterCore.rotation.x = elapsed * 0.65;

        const gripBreathe = Math.sin(elapsed * 1.8) * 0.025;
        for (let i = 0; i < 5; i++) {
          applyFingerCurl(
            unityHands[i],
            0.26 + gripBreathe,
            0.98 + gripBreathe,
            0.92 + gripBreathe,
            0.48,
            0.62,
            0.48,
            0.02
          );
        }
      }

      corePointLight.intensity = 1.7 * w0 + 2.0 * w1 + 2.6 * w2;
    };

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || !renderer) return;
      const w = Math.max(Math.round(entry.contentRect.width), 240);
      const h = Math.max(Math.round(entry.contentRect.height), 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const afterDraw = (fn: () => void) => {
      if (isSoftwareGl) {
        timerId = window.setTimeout(fn, 220);
      } else {
        rafId = requestAnimationFrame(fn);
      }
    };

    const tick = () => {
      if (disposed || !renderer) return;

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;
      elapsed += dt;

      const beat = activeBeatRef.current;
      const damp = 1 - Math.exp(-7.2 * dt);
      for (let i = 0; i < 3; i++) {
        const target = beat === i ? 1 : 0;
        stageWeights[i] += (target - stageWeights[i]) * damp;
      }

      updateStages(elapsed);

      // Update ambient floating knowledge motes
      const beatScaleBoost = 0.8 + beat * 0.16;
      for (let i = 0; i < moteCount; i++) {
        const m = moteData[i];
        const a = m.angle + elapsed * m.speed;
        const r = m.radius * (0.94 + Math.sin(elapsed * 0.6 + m.phase) * 0.07);
        dummy.position.set(
          Math.cos(a) * r,
          m.yBase + Math.sin(elapsed * 0.9 + m.phase) * 0.16,
          Math.sin(a) * r * 0.65
        );
        dummy.rotation.set(elapsed * 0.4 + m.phase, elapsed * 0.6, 0);
        dummy.scale.setScalar(m.scale * beatScaleBoost);
        dummy.updateMatrix();
        motes.setMatrixAt(i, dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;

      if (targetCameraRef.current.lerping) {
        const camDamp = 1 - Math.exp(-5.0 * dt);
        camera.position.lerp(targetCameraRef.current.pos, camDamp);
        controls.target.lerp(targetCameraRef.current.target, camDamp);
        if (
          camera.position.distanceTo(targetCameraRef.current.pos) < 0.015 &&
          controls.target.distanceTo(targetCameraRef.current.target) < 0.015
        ) {
          targetCameraRef.current.lerping = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
      afterDraw(tick);
    };

    // Synchronous initial frame
    updateStages(0);
    renderer.render(scene, camera);
    afterDraw(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      envRT.dispose();

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (mat) mat.dispose();
          }
        }
      });

      floorTex.dispose();
      contactTex.dispose();
      ceramicRoughTex.dispose();
      renderer?.dispose();
      if (renderer?.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [reducedMotion]);

  if (reducedMotion || webglFailed) {
    return (
      <div className="relative flex h-full w-full items-center justify-center rounded-3xl border border-white/10 bg-[#040B18]/85 p-4">
        <KnowledgeNetworkSvg activeBeat={activeBeat} reducedMotion={reducedMotion} />
      </div>
    );
  }

  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-3xl border border-white/10 bg-[#030A18] shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
      data-testid="knowledge-network-3d"
    >
      <div
        ref={containerRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        aria-label={
          activeBeat === 0
            ? 'Interactive 3D single peer hand sculpture'
            : activeBeat === 1
            ? 'Interactive 3D two peer hands shaking sculpture'
            : 'Interactive 3D revolving circle of five hands holding each other'
        }
        role="img"
      />

      {/* Dynamic corner badge per story beat */}
      <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2 rounded-lg border border-white/10 bg-[#040B18]/85 px-3 py-1.5 text-[11px] font-medium tracking-wide text-[#7DD3FC]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#00D9FF]" />
        {BEAT_BADGE_LABELS[activeBeat]}
      </div>

      {/* Collapsible bottom camera controls dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3.5 flex flex-col items-center gap-1.5 px-3">
        <button
          type="button"
          onClick={() => setControlsOpen((prev) => !prev)}
          aria-expanded={controlsOpen}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#040B18]/92 px-3 py-1 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#00D9FF]/50 hover:text-white cursor-pointer"
        >
          {controlsOpen ? (
            <>
              <ChevronDown className="h-3.5 w-3.5 text-[#00D9FF]" />
              Hide Controls
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5 text-[#00D9FF]" />
              Controls
            </>
          )}
        </button>

        {controlsOpen && (
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#040B18]/92 p-1.5 shadow-xl">
            {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((presetId) => {
              const isSelected = activePreset === presetId;
              return (
                <button
                  key={presetId}
                  type="button"
                  onClick={() => applyCameraPreset(presetId)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#00D9FF] text-[#020617] font-semibold'
                      : 'text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {CAMERA_PRESETS[presetId].label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => applyCameraPreset('cinematic')}
              aria-label="Reset 3D camera"
              title="Reset view"
              className="rounded-lg p-1.5 text-[#94A3B8] transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
