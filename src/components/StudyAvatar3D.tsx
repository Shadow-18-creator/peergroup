import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { PeerAvatar } from './PeerAvatar';

interface StudyAvatar3DProps {
  peerId: string;
  peerName: string;
  photoUrl?: string;
  isSpeaking?: boolean;
  micOn?: boolean;
  reducedMotion?: boolean;
}

type HairStyle = 'bob' | 'bun' | 'short' | 'wavy';

interface PeerAvatarTraits {
  skin: string;
  hairColor: string;
  hairStyle: HairStyle;
  hoodieColor: string;
  accentColor: string;
  mugColor: string;
  hasGlasses: boolean;
  phaseOffset: number;
}

const SKIN_PALETTE = ['#F4C7A1', '#E6B18A', '#C98960', '#965A34', '#6E3F24'];
const HAIR_PALETTE = ['#1C1917', '#3B251B', '#583722', '#172033', '#492727'];
const HOODIE_PALETTE = [
  '#0284C7',
  '#2563EB',
  '#4F46E5',
  '#0D9488',
  '#6366F1',
  '#0369A1',
];
const MUG_PALETTE = ['#38BDF8', '#F59E0B', '#A78BFA', '#34D399', '#F472B6'];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function resolvePeerTraits(peerId: string, peerName: string): PeerAvatarTraits {
  const seed = hashString(`${peerId}:${peerName}`);
  const lower = peerName.toLowerCase();

  let hairStyle: HairStyle = (['bob', 'bun', 'short', 'wavy'] as const)[
    seed % 4
  ];
  if (lower.includes('sofia') || lower.includes('riya')) {
    hairStyle = 'wavy';
  } else if (lower.includes('maya') || lower.includes('priya')) {
    hairStyle = 'bun';
  } else if (lower.includes('daniel') || lower.includes('arjun') || lower.includes('lucas')) {
    hairStyle = 'short';
  }

  return {
    skin: SKIN_PALETTE[seed % SKIN_PALETTE.length],
    hairColor: HAIR_PALETTE[(seed >> 3) % HAIR_PALETTE.length],
    hairStyle,
    hoodieColor: HOODIE_PALETTE[(seed >> 5) % HOODIE_PALETTE.length],
    accentColor: '#00D9FF',
    mugColor: MUG_PALETTE[(seed >> 7) % MUG_PALETTE.length],
    hasGlasses: ((seed >> 9) % 3) === 0,
    phaseOffset: ((seed % 100) / 100) * Math.PI * 2,
  };
}

function createLaptopScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 256, 160);
    grad.addColorStop(0, '#071B36');
    grad.addColorStop(1, '#041024');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 160);

    // Header bar
    ctx.fillStyle = '#0F294A';
    ctx.fillRect(0, 0, 256, 20);
    ctx.fillStyle = '#00D9FF';
    ctx.fillRect(10, 7, 36, 6);

    // Simulated study notes / code lines
    const lines = [
      { w: 110, c: '#38BDF8' },
      { w: 165, c: '#94A3B8' },
      { w: 140, c: '#7DD3FC' },
      { w: 92, c: '#34D399' },
      { w: 175, c: '#CBD5E1' },
      { w: 130, c: '#38BDF8' },
      { w: 150, c: '#64748B' },
    ];
    lines.forEach((line, idx) => {
      ctx.fillStyle = line.c;
      ctx.fillRect(18, 34 + idx * 16, line.w, 6);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNotebookTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, 256, 192);

    // Center spine crease
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(126, 0, 4, 192);

    // Ruled lines + handwritten study highlights
    for (let y = 24; y < 176; y += 16) {
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(12, y, 104, 2);
      ctx.fillRect(140, y, 104, 2);
    }
    ctx.fillStyle = '#0EA5E9';
    ctx.fillRect(16, 36, 74, 5);
    ctx.fillRect(16, 68, 86, 4);
    ctx.fillStyle = '#334155';
    ctx.fillRect(16, 52, 92, 4);
    ctx.fillRect(146, 36, 80, 5);
    ctx.fillRect(146, 68, 68, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Shared single-WebGLRenderer scheduler so any number of 3D avatars share 1 context
// ---------------------------------------------------------------------------
interface SharedSceneEntry {
  canvas: HTMLCanvasElement;
  ctx2d: CanvasRenderingContext2D;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
  visible: boolean;
  update: (elapsed: number, dt: number) => void;
  disposeScene: () => void;
}

let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedWebGLFailed = false;
let sharedRafId = 0;
let sharedLastT = 0;
let sharedElapsed = 0;
const sharedEntries = new Set<SharedSceneEntry>();

function getSharedRenderer(): THREE.WebGLRenderer | null {
  if (sharedWebGLFailed) return null;
  if (sharedRenderer) return sharedRenderer;
  try {
    sharedRenderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    sharedRenderer.setPixelRatio(1);
    sharedRenderer.outputColorSpace = THREE.SRGBColorSpace;
    sharedRenderer.setClearColor(0x000000, 0);
    return sharedRenderer;
  } catch {
    sharedWebGLFailed = true;
    return null;
  }
}

function tickSharedLoop(now: number) {
  if (sharedEntries.size === 0) {
    sharedRafId = 0;
    return;
  }
  sharedRafId = window.requestAnimationFrame(tickSharedLoop);
  const renderer = getSharedRenderer();
  if (!renderer) return;

  const dt = sharedLastT ? Math.min(0.05, Math.max(0, (now - sharedLastT) / 1000)) : 0.016;
  sharedLastT = now;
  sharedElapsed += dt;

  for (const entry of sharedEntries) {
    if (!entry.visible || entry.width < 2 || entry.height < 2) continue;

    if (
      renderer.domElement.width !== entry.width ||
      renderer.domElement.height !== entry.height
    ) {
      renderer.setSize(entry.width, entry.height, false);
    }

    const aspect = entry.width / entry.height;
    if (Math.abs(entry.camera.aspect - aspect) > 0.001) {
      entry.camera.aspect = aspect;
      entry.camera.updateProjectionMatrix();
    }

    entry.update(sharedElapsed, dt);
    renderer.render(entry.scene, entry.camera);
    entry.ctx2d.clearRect(0, 0, entry.width, entry.height);
    entry.ctx2d.drawImage(renderer.domElement, 0, 0, entry.width, entry.height);
  }
}

function registerSharedEntry(entry: SharedSceneEntry) {
  sharedEntries.add(entry);
  if (!sharedRafId) {
    sharedLastT = performance.now();
    sharedRafId = window.requestAnimationFrame(tickSharedLoop);
  }
}

function unregisterSharedEntry(entry: SharedSceneEntry) {
  sharedEntries.delete(entry);
  if (sharedEntries.size === 0 && sharedRafId) {
    window.cancelAnimationFrame(sharedRafId);
    sharedRafId = 0;
  }
}

function buildStudyingAvatarScene(
  traits: PeerAvatarTraits,
  options: { isSpeaking: boolean; micOn: boolean }
) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 30);
  camera.position.set(0, 0.92, 3.05);
  camera.lookAt(0, 0.25, 0);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Lighting: cool studio fill + warm desk lamp + cyan laptop screen glow
  const hemi = new THREE.HemisphereLight('#93C5FD', '#091326', 1.15);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#FFF7ED', 1.45);
  keyLight.position.set(1.8, 2.6, 2.4);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#00D9FF', 1.1);
  rimLight.position.set(-2.0, 1.5, -1.2);
  scene.add(rimLight);

  const laptopGlow = new THREE.PointLight('#38BDF8', 0.95, 2.8);
  laptopGlow.position.set(-0.08, 0.2, 0.65);
  scene.add(laptopGlow);

  const lampLight = new THREE.PointLight('#FDE68A', 0.85, 2.4);
  lampLight.position.set(-0.95, 0.55, 0.45);
  scene.add(lampLight);

  // Subtle ambient halo ring behind the character
  const haloMat = track(
    new THREE.MeshBasicMaterial({
      color: '#00D9FF',
      transparent: true,
      opacity: options.isSpeaking ? 0.35 : 0.14,
    })
  );
  const haloRing = new THREE.Mesh(track(new THREE.RingGeometry(0.78, 0.84, 48)), haloMat);
  haloRing.position.set(0, 0.45, -0.75);
  scene.add(haloRing);

  // Root study rig
  const rig = new THREE.Group();
  rig.position.set(0, -0.22, 0);
  scene.add(rig);

  // Desk
  const deskMat = track(
    new THREE.MeshStandardMaterial({
      color: '#0B172E',
      roughness: 0.45,
      metalness: 0.2,
    })
  );
  const desk = new THREE.Mesh(track(new THREE.BoxGeometry(2.5, 0.1, 1.15)), deskMat);
  desk.position.set(0, -0.14, 0.52);
  rig.add(desk);

  const deskTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#00D9FF',
      emissive: '#00D9FF',
      emissiveIntensity: 0.45,
      roughness: 0.3,
    })
  );
  const deskTrim = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.51, 0.016, 0.02)),
    deskTrimMat
  );
  deskTrim.position.set(0, -0.11, 1.1);
  rig.add(deskTrim);

  // Laptop (base + glowing angled lid)
  const laptopMetal = track(
    new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.35,
      metalness: 0.65,
    })
  );
  const laptopGroup = new THREE.Group();
  laptopGroup.position.set(-0.08, -0.075, 0.54);
  laptopGroup.rotation.y = 0.08;
  rig.add(laptopGroup);

  const laptopBase = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.68, 0.025, 0.44)),
    laptopMetal
  );
  laptopGroup.add(laptopBase);

  const laptopLidGroup = new THREE.Group();
  laptopLidGroup.position.set(0, 0.012, 0.21);
  laptopLidGroup.rotation.x = -0.34;
  laptopGroup.add(laptopLidGroup);

  const laptopLid = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.68, 0.44, 0.022)),
    laptopMetal
  );
  laptopLid.position.set(0, 0.22, 0);
  laptopLidGroup.add(laptopLid);

  const laptopTex = track(createLaptopScreenTexture());
  const screenMat = track(
    new THREE.MeshStandardMaterial({
      map: laptopTex,
      emissive: '#38BDF8',
      emissiveMap: laptopTex,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    })
  );
  const laptopScreen = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.62, 0.38)),
    screenMat
  );
  laptopScreen.position.set(0, 0.22, -0.013);
  laptopScreen.rotation.y = Math.PI;
  laptopLidGroup.add(laptopScreen);

  // Open study notebook + pen on the right side of the desk
  const notebookGroup = new THREE.Group();
  notebookGroup.position.set(0.56, -0.078, 0.52);
  notebookGroup.rotation.y = -0.26;
  rig.add(notebookGroup);

  const notebookCover = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.46, 0.016, 0.34)),
    track(new THREE.MeshStandardMaterial({ color: '#1E3A8A', roughness: 0.7 }))
  );
  notebookGroup.add(notebookCover);

  const notebookTex = track(createNotebookTexture());
  const notebookPages = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.43, 0.02, 0.31)),
    track(new THREE.MeshStandardMaterial({ map: notebookTex, roughness: 0.85 }))
  );
  notebookPages.position.y = 0.008;
  notebookGroup.add(notebookPages);

  // Desk lamp on the left
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-0.84, -0.09, 0.36);
  rig.add(lampGroup);

  const lampBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.11, 0.13, 0.03, 20)),
    laptopMetal
  );
  lampGroup.add(lampBase);

  const lampStem = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.018, 0.02, 0.56, 12)),
    laptopMetal
  );
  lampStem.position.set(0, 0.28, 0);
  lampStem.rotation.z = -0.18;
  lampGroup.add(lampStem);

  const lampArm = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.016, 0.016, 0.28, 12)),
    laptopMetal
  );
  lampArm.position.set(0.11, 0.54, 0.06);
  lampArm.rotation.z = -1.1;
  lampArm.rotation.y = 0.25;
  lampGroup.add(lampArm);

  const lampShade = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.1, 0.14, 18, 1, true)),
    track(
      new THREE.MeshStandardMaterial({
        color: '#0F172A',
        roughness: 0.4,
        metalness: 0.5,
        side: THREE.DoubleSide,
      })
    )
  );
  lampShade.position.set(0.22, 0.5, 0.1);
  lampShade.rotation.z = -0.45;
  lampGroup.add(lampShade);

  const lampBulb = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.04, 12, 12)),
    track(
      new THREE.MeshBasicMaterial({
        color: '#FEF08A',
      })
    )
  );
  lampBulb.position.set(0.22, 0.47, 0.1);
  lampGroup.add(lampBulb);

  // Coffee mug + rising steam particles
  const mugGroup = new THREE.Group();
  mugGroup.position.set(0.86, -0.02, 0.28);
  rig.add(mugGroup);

  const mugMat = track(
    new THREE.MeshStandardMaterial({
      color: traits.mugColor,
      roughness: 0.35,
      metalness: 0.1,
    })
  );
  const mugBody = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.065, 0.058, 0.13, 18)),
    mugMat
  );
  mugGroup.add(mugBody);

  const steamMat = track(
    new THREE.MeshBasicMaterial({
      color: '#E0F2FE',
      transparent: true,
      opacity: 0.35,
    })
  );
  const steamGeo = track(new THREE.SphereGeometry(0.022, 10, 10));
  const steamPuffs = [0, 1, 2].map((i) => {
    const puff = new THREE.Mesh(steamGeo, steamMat.clone());
    disposables.push(puff.material);
    puff.position.set((i - 1) * 0.015, 0.11 + i * 0.06, 0);
    mugGroup.add(puff);
    return puff;
  });

  // Character body
  const character = new THREE.Group();
  character.position.set(0, -0.05, -0.02);
  rig.add(character);

  const hoodieMat = track(
    new THREE.MeshStandardMaterial({
      color: traits.hoodieColor,
      roughness: 0.65,
      metalness: 0.05,
    })
  );
  const skinMat = track(
    new THREE.MeshStandardMaterial({
      color: traits.skin,
      roughness: 0.55,
      metalness: 0.02,
    })
  );
  const hairMat = track(
    new THREE.MeshStandardMaterial({
      color: traits.hairColor,
      roughness: 0.72,
      metalness: 0.05,
    })
  );

  const torsoGroup = new THREE.Group();
  character.add(torsoGroup);

  const torso = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(0.25, 0.32, 8, 18)),
    hoodieMat
  );
  torso.position.set(0, 0.24, 0);
  torso.scale.set(1.12, 1, 0.78);
  torsoGroup.add(torso);

  const collar = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.15, 0.042, 10, 22)),
    hoodieMat
  );
  collar.position.set(0, 0.49, 0.01);
  collar.rotation.x = Math.PI / 2 - 0.15;
  torsoGroup.add(collar);

  const neck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 14)),
    skinMat
  );
  neck.position.set(0, 0.55, 0.01);
  torsoGroup.add(neck);

  // Head group (nods, tilts, blinks, speaks)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.76, 0.03);
  torsoGroup.add(headGroup);

  const head = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.23, 24, 24)),
    skinMat
  );
  head.scale.set(0.96, 1.04, 0.98);
  headGroup.add(head);

  // Ears
  const earGeo = track(new THREE.SphereGeometry(0.045, 12, 12));
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.position.set(-0.22, -0.01, 0);
  leftEar.scale.set(0.65, 1, 0.8);
  headGroup.add(leftEar);

  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.position.set(0.22, -0.01, 0);
  rightEar.scale.set(0.65, 1, 0.8);
  headGroup.add(rightEar);

  // Eyes (with blink scaling)
  const eyeWhiteMat = track(new THREE.MeshBasicMaterial({ color: '#FFFFFF' }));
  const pupilMat = track(new THREE.MeshBasicMaterial({ color: '#0F172A' }));

  const makeEye = (x: number) => {
    const eyePivot = new THREE.Group();
    eyePivot.position.set(x, 0.02, 0.2);

    const eyeBall = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.032, 12, 12)),
      eyeWhiteMat
    );
    eyeBall.scale.set(1, 1.1, 0.6);
    eyePivot.add(eyeBall);

    const pupil = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.019, 10, 10)),
      pupilMat
    );
    pupil.position.set(0, -0.004, 0.015);
    eyePivot.add(pupil);

    headGroup.add(eyePivot);
    return eyePivot;
  };
  const leftEye = makeEye(-0.078);
  const rightEye = makeEye(0.078);

  // Eyebrows
  const browGeo = track(new THREE.BoxGeometry(0.068, 0.016, 0.016));
  const leftBrow = new THREE.Mesh(browGeo, hairMat);
  leftBrow.position.set(-0.078, 0.075, 0.21);
  leftBrow.rotation.z = 0.08;
  headGroup.add(leftBrow);

  const rightBrow = new THREE.Mesh(browGeo, hairMat);
  rightBrow.position.set(0.078, 0.075, 0.21);
  rightBrow.rotation.z = -0.08;
  headGroup.add(rightBrow);

  // Mouth (animates when speaking)
  const mouthMat = track(
    new THREE.MeshStandardMaterial({ color: '#7C2D12', roughness: 0.7 })
  );
  const mouth = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(0.012, 0.045, 6, 10)),
    mouthMat
  );
  mouth.position.set(0, -0.085, 0.205);
  mouth.rotation.z = Math.PI / 2;
  headGroup.add(mouth);

  // Optional glasses
  if (traits.hasGlasses) {
    const frameMat = track(
      new THREE.MeshStandardMaterial({
        color: '#94A3B8',
        metalness: 0.8,
        roughness: 0.2,
      })
    );
    const lensRingGeo = track(new THREE.TorusGeometry(0.046, 0.007, 8, 20));
    const lFrame = new THREE.Mesh(lensRingGeo, frameMat);
    lFrame.position.set(-0.078, 0.02, 0.225);
    headGroup.add(lFrame);

    const rFrame = new THREE.Mesh(lensRingGeo, frameMat);
    rFrame.position.set(0.078, 0.02, 0.225);
    headGroup.add(rFrame);

    const bridge = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.06, 0.008, 0.01)),
      frameMat
    );
    bridge.position.set(0, 0.025, 0.228);
    headGroup.add(bridge);
  }

  // Hair sculpted per style
  const hairCap = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.242, 22, 20, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    hairMat
  );
  hairCap.position.set(0, 0.02, -0.01);
  hairCap.rotation.x = -0.22;
  headGroup.add(hairCap);

  if (traits.hairStyle === 'bun') {
    const bun = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.11, 16, 16)),
      hairMat
    );
    bun.position.set(0, 0.21, -0.15);
    headGroup.add(bun);
  } else if (traits.hairStyle === 'wavy' || traits.hairStyle === 'bob') {
    const sideLen = traits.hairStyle === 'wavy' ? 0.26 : 0.18;
    const sideGeo = track(new THREE.CapsuleGeometry(0.07, sideLen, 6, 12));
    const leftSide = new THREE.Mesh(sideGeo, hairMat);
    leftSide.position.set(-0.19, -0.04, -0.04);
    leftSide.rotation.z = 0.14;
    headGroup.add(leftSide);

    const rightSide = new THREE.Mesh(sideGeo, hairMat);
    rightSide.position.set(0.19, -0.04, -0.04);
    rightSide.rotation.z = -0.14;
    headGroup.add(rightSide);

    const backHair = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.17, sideLen * 0.7, 6, 14)),
      hairMat
    );
    backHair.position.set(0, -0.06, -0.12);
    headGroup.add(backHair);
  } else {
    const tuft = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.14, 14, 14)),
      hairMat
    );
    tuft.position.set(0.02, 0.16, 0.07);
    tuft.scale.set(1.2, 0.55, 0.9);
    headGroup.add(tuft);
  }

  // Studying headphones (band + glowing LED earcups)
  const phoneMat = track(
    new THREE.MeshStandardMaterial({
      color: '#0F172A',
      roughness: 0.35,
      metalness: 0.55,
    })
  );
  const headband = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.245, 0.022, 10, 28, Math.PI)),
    phoneMat
  );
  headband.position.set(0, 0.03, 0);
  headGroup.add(headband);

  const cupGeo = track(new THREE.CylinderGeometry(0.068, 0.068, 0.045, 18));
  const ledRingGeo = track(new THREE.TorusGeometry(0.052, 0.008, 8, 22));
  const ledMat = track(
    new THREE.MeshStandardMaterial({
      color: options.micOn ? '#00D9FF' : '#64748B',
      emissive: options.micOn ? '#00D9FF' : '#334155',
      emissiveIntensity: options.isSpeaking ? 1.4 : options.micOn ? 0.75 : 0.2,
    })
  );

  for (const side of [-1, 1] as const) {
    const cup = new THREE.Mesh(cupGeo, phoneMat);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(side * 0.245, 0.0, 0);
    headGroup.add(cup);

    const ring = new THREE.Mesh(ledRingGeo, ledMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(side * 0.27, 0.0, 0);
    headGroup.add(ring);
  }

  // Left & Right Arms reaching toward keyboard & notebook
  const armGeo = track(new THREE.CapsuleGeometry(0.058, 0.26, 6, 12));
  const handGeo = track(new THREE.SphereGeometry(0.052, 12, 12));

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.27, 0.38, 0.04);
  torsoGroup.add(leftArmPivot);
  const leftArm = new THREE.Mesh(armGeo, hoodieMat);
  leftArm.position.set(0.06, -0.14, 0.16);
  leftArm.rotation.set(1.05, 0, -0.32);
  leftArmPivot.add(leftArm);
  const leftHand = new THREE.Mesh(handGeo, skinMat);
  leftHand.position.set(0.11, -0.34, 0.34);
  leftArmPivot.add(leftHand);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.27, 0.38, 0.04);
  torsoGroup.add(rightArmPivot);
  const rightArm = new THREE.Mesh(armGeo, hoodieMat);
  rightArm.position.set(-0.06, -0.14, 0.16);
  rightArm.rotation.set(1.05, 0, 0.32);
  rightArmPivot.add(rightArm);
  const rightHand = new THREE.Mesh(handGeo, skinMat);
  rightHand.position.set(-0.11, -0.34, 0.34);
  rightArmPivot.add(rightHand);

  // Pen in right hand area
  const pen = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.008, 0.005, 0.18, 8)),
    track(new THREE.MeshStandardMaterial({ color: '#00D9FF', roughness: 0.3 }))
  );
  pen.position.set(0.02, 0.01, 0.05);
  pen.rotation.set(0.9, 0.2, 0.4);
  rightHand.add(pen);

  // Subtle interactive pointer tilt
  let targetTiltX = 0;
  let targetTiltY = 0;
  let tiltX = 0;
  let tiltY = 0;

  const setPointerTilt = (nx: number, ny: number) => {
    targetTiltY = nx * 0.22;
    targetTiltX = ny * 0.1;
  };

  const update = (elapsed: number, dt: number) => {
    const t = elapsed + traits.phaseOffset;

    tiltX += (targetTiltX - tiltX) * Math.min(1, dt * 6);
    tiltY += (targetTiltY - tiltY) * Math.min(1, dt * 6);
    rig.rotation.y = tiltY + Math.sin(t * 0.45) * 0.04;
    rig.rotation.x = tiltX;

    // Gentle breathing
    torsoGroup.position.y = Math.sin(t * 1.9) * 0.012;

    // Attentive studying head motion (looking down at laptop/notebook + occasional glance up)
    const glanceCycle = Math.sin(t * 0.55);
    const speakNod = options.isSpeaking ? Math.sin(t * 4.5) * 0.045 : 0;
    headGroup.rotation.x = 0.16 - Math.max(0, glanceCycle) * 0.14 + speakNod;
    headGroup.rotation.y = Math.sin(t * 0.7) * 0.14;
    headGroup.rotation.z = Math.sin(t * 0.45) * 0.04;

    // Natural eye blink every ~3.6 seconds
    const blinkPhase = (t * 0.28) % 1;
    const blinkScale = blinkPhase > 0.94 ? 0.12 : 1;
    leftEye.scale.y = blinkScale;
    rightEye.scale.y = blinkScale;

    // Typing / note-taking arm motion
    leftArmPivot.rotation.x = Math.sin(t * 7.2) * 0.055;
    rightArmPivot.rotation.x = Math.cos(t * 6.5) * 0.065;
    rightArmPivot.rotation.z = Math.sin(t * 2.1) * 0.03;

    // Speaking mouth + cyan halo pulse
    if (options.isSpeaking) {
      const talk = 0.8 + Math.abs(Math.sin(t * 11)) * 1.4;
      mouth.scale.set(talk, 1, 1);
      haloMat.opacity = 0.25 + Math.abs(Math.sin(t * 3.5)) * 0.22;
    } else {
      mouth.scale.set(0.65, 1, 1);
      haloMat.opacity = 0.14;
    }

    // Rising coffee steam
    steamPuffs.forEach((puff, idx) => {
      const cycle = ((elapsed * 0.35 + idx * 0.33 + traits.phaseOffset) % 1);
      puff.position.y = 0.09 + cycle * 0.24;
      puff.position.x = Math.sin(cycle * Math.PI * 2 + idx) * 0.018;
      puff.scale.setScalar(0.75 + cycle * 0.65);
      (puff.material as THREE.MeshBasicMaterial).opacity = Math.sin(cycle * Math.PI) * 0.32;
    });
  };

  const disposeScene = () => {
    for (const item of disposables) {
      item.dispose();
    }
  };

  return { scene, camera, update, setPointerTilt, disposeScene };
}

export function StudyAvatar3D({
  peerId,
  peerName,
  photoUrl,
  isSpeaking = false,
  micOn = true,
  reducedMotion = false,
}: StudyAvatar3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallbackMode, setFallbackMode] = useState(false);
  const pointerTiltRef = useRef<(nx: number, ny: number) => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    const renderer = getSharedRenderer();
    if (!ctx2d || !renderer) {
      setFallbackMode(true);
      return;
    }

    const traits = resolvePeerTraits(peerId, peerName);
    const built = buildStudyingAvatarScene(traits, { isSpeaking, micOn });
    pointerTiltRef.current = built.setPointerTilt;

    const entry: SharedSceneEntry = {
      canvas,
      ctx2d,
      scene: built.scene,
      camera: built.camera,
      width: Math.max(2, Math.floor(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 1.5))),
      height: Math.max(2, Math.floor(canvas.clientHeight * Math.min(window.devicePixelRatio || 1, 1.5))),
      visible: true,
      update: built.update,
      disposeScene: built.disposeScene,
    };

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(2, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(2, Math.floor(canvas.clientHeight * dpr));
      canvas.width = w;
      canvas.height = h;
      entry.width = w;
      entry.height = h;
    };
    syncSize();

    if (reducedMotion) {
      built.update(0.6, 0.016);
      renderer.setSize(entry.width, entry.height, false);
      built.camera.aspect = entry.width / entry.height;
      built.camera.updateProjectionMatrix();
      renderer.render(built.scene, built.camera);
      ctx2d.clearRect(0, 0, entry.width, entry.height);
      ctx2d.drawImage(renderer.domElement, 0, 0, entry.width, entry.height);
      const roStatic = new ResizeObserver(() => {
        syncSize();
        renderer.setSize(entry.width, entry.height, false);
        built.camera.aspect = entry.width / entry.height;
        built.camera.updateProjectionMatrix();
        renderer.render(built.scene, built.camera);
        ctx2d.clearRect(0, 0, entry.width, entry.height);
        ctx2d.drawImage(renderer.domElement, 0, 0, entry.width, entry.height);
      });
      roStatic.observe(canvas);
      return () => {
        roStatic.disconnect();
        built.disposeScene();
      };
    }

    const ro = new ResizeObserver(syncSize);
    ro.observe(canvas);

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (items) => {
          entry.visible = items[0]?.isIntersecting ?? true;
        },
        { threshold: 0.05 }
      );
      io.observe(canvas);
    }

    registerSharedEntry(entry);

    return () => {
      ro.disconnect();
      io?.disconnect();
      unregisterSharedEntry(entry);
      built.disposeScene();
    };
  }, [peerId, peerName, isSpeaking, micOn, reducedMotion]);

  if (fallbackMode) {
    return (
      <div className="flex flex-col items-center">
        <PeerAvatar src={photoUrl} name={peerName} size="xl" />
        <p className="mt-3 text-xs text-[#7DD3FC]">
          {isSpeaking ? 'Speaking now' : 'Studying live'}
        </p>
      </div>
    );
  }

  return (
    <div
      className="absolute inset-0"
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        pointerTiltRef.current(nx, ny);
      }}
      onPointerLeave={() => {
        pointerTiltRef.current(0, 0);
      }}
    >
      {/* Subtle studio atmosphere behind the 3D studying scene */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isSpeaking
            ? 'radial-gradient(circle at 50% 42%, rgba(0, 217, 255, 0.16) 0%, rgba(7, 20, 44, 0.92) 62%, rgba(3, 7, 18, 1) 100%)'
            : 'radial-gradient(circle at 50% 42%, rgba(56, 189, 248, 0.10) 0%, rgba(6, 15, 34, 0.94) 64%, rgba(3, 7, 18, 1) 100%)',
        }}
      />

      <canvas
        ref={canvasRef}
        aria-label={`3D studying avatar for ${peerName}`}
        className="relative h-full w-full block"
      />

      {/* Top-left live study status pill */}
      <div className="pointer-events-none absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#020612]/75 px-2.5 py-1 text-[11px] font-medium text-[#7DD3FC] backdrop-blur-sm">
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            isSpeaking ? 'bg-[#00D9FF] animate-pulse' : 'bg-emerald-400'
          }`}
        />
        <span>{isSpeaking ? 'Speaking · 3D Avatar' : 'Studying · 3D Avatar'}</span>
      </div>
    </div>
  );
}
