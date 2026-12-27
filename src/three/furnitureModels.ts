import * as THREE from 'three';
import { createPlaceholderBox } from './customModels';
import { FurnitureItem } from '../types/plan';

function stdMat(color: string | number, roughness = 0.72, metalness = 0.04, extra?: Partial<THREE.MeshStandardMaterialParameters>) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function addBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  cast = true
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCyl(
  parent: THREE.Group,
  rt: number,
  rb: number,
  h: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  segs = 18
) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function buildMiniChair(
  parent: THREE.Group,
  x: number,
  z: number,
  rotY: number,
  seatMat: THREE.Material,
  legMat: THREE.Material
) {
  const c = new THREE.Group();
  c.position.set(x, 0, z);
  c.rotation.y = rotY;
  addBox(c, 0.44, 0.045, 0.44, 0, 0.45, 0, seatMat);
  addBox(c, 0.42, 0.36, 0.045, 0, 0.65, -0.2, seatMat);
  [
    [-0.18, -0.18],
    [0.18, -0.18],
    [-0.18, 0.18],
    [0.18, 0.18],
  ].forEach(([lx, lz]) => addCyl(c, 0.016, 0.012, 0.44, lx, 0.22, lz, legMat, 8));
  parent.add(c);
}

function addWheel(parent: THREE.Group, x: number, y: number, z: number, r: number, w: number, tireMat: THREE.Material, rimMat: THREE.Material) {
  const wg = new THREE.Group();
  wg.position.set(x, y, z);
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 24), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wg.add(tire);
  const sidewall = new THREE.Mesh(new THREE.TorusGeometry(r * 0.78, w * 0.14, 8, 20), tireMat);
  sidewall.rotation.y = Math.PI / 2;
  sidewall.position.x = x >= 0 ? w * 0.4 : -w * 0.4;
  wg.add(sidewall);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.018, 16), rimMat);
  rim.rotation.z = Math.PI / 2;
  wg.add(rim);
  // 5 alloy spokes
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, r * 0.88, r * 0.13), rimMat);
    spoke.rotation.x = (i / 5) * Math.PI;
    wg.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.17, r * 0.17, w + 0.036, 12), stdMat('#252B33', 0.35, 0.8));
  hub.rotation.z = Math.PI / 2;
  wg.add(hub);
  parent.add(wg);
}

function addGooseneckFaucet(parent: THREE.Group, x: number, y: number, z: number, dirZ: number, height: number, mat: THREE.Material) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(x, y, z),
    new THREE.Vector3(x, y + height * 0.75, z),
    new THREE.Vector3(x, y + height, z + dirZ * height * 0.25),
    new THREE.Vector3(x, y + height * 0.72, z + dirZ * height * 0.5),
  ]);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.013, 8, false), mat);
  mesh.castShadow = true;
  parent.add(mesh);
  addCyl(parent, 0.028, 0.032, 0.025, x, y + 0.012, z, mat, 12);
}

export function buildFurnitureModel(item: FurnitureItem, isNight: boolean): THREE.Group {
  const group = new THREE.Group();
  const { width: W, depth: D, height: H, primaryColor, secondaryColor } = item;

  const pMat = stdMat(primaryColor, 0.74, 0.04);
  const sMat = stdMat(secondaryColor, 0.52, 0.12);
  const darkMetal = stdMat('#252A32', 0.32, 0.85);
  const chrome = stdMat('#D3D7DC', 0.18, 0.92);
  const tireMat = stdMat('#1D2024', 0.9, 0.05);
  const glass = new THREE.MeshStandardMaterial({
    color: '#CBE4F2',
    roughness: 0.08,
    metalness: 0.12,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const warmBulb = new THREE.MeshStandardMaterial({
    color: isNight ? '#FFE5B2' : primaryColor,
    emissive: isNight ? '#FFB656' : '#F2C97D',
    emissiveIntensity: isNight ? 1.8 : 0.28,
    roughness: 0.45,
  });

  switch (item.kind) {
    // ============ KẾT CẤU ============
    case 'column':
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
      addBox(group, W + 0.04, 0.14, D + 0.04, 0, 0.07, 0, sMat);
      addBox(group, W + 0.03, 0.1, D + 0.03, 0, H - 0.05, 0, sMat);
      break;

    case 'column_round':
      addCyl(group, W * 0.46, W * 0.5, H, 0, H / 2, 0, pMat, 22);
      addCyl(group, W * 0.56, W * 0.58, 0.14, 0, 0.07, 0, sMat, 22);
      addCyl(group, W * 0.58, W * 0.48, 0.14, 0, H - 0.07, 0, sMat, 22);
      break;

    case 'beam':
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
      addBox(group, W, 0.03, D + 0.02, 0, 0.015, 0, sMat);
      break;

    case 'roof_slab':
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
      addBox(group, W + 0.08, H * 0.4, D + 0.08, 0, H + H * 0.15, 0, sMat);
      break;

    case 'entry_steps': {
      const steps = 3;
      for (let i = 0; i < steps; i++) {
        const sh = (H / steps) * (i + 1);
        const sd = D * (1 - i * 0.28);
        addBox(group, W, H / steps, sd, 0, sh - H / (steps * 2), -D / 2 + sd / 2, i === steps - 1 ? pMat : sMat);
      }
      break;
    }

    case 'stairs': {
      const steps = 14;
      const stepH = H / steps;
      const stepD = D / steps;
      for (let i = 0; i < steps; i++) {
        const y = (i + 0.5) * stepH;
        const z = -D / 2 + (i + 0.5) * stepD;
        addBox(group, W, 0.055, stepD * 1.08, 0, y + stepH * 0.4, z, pMat);
        addBox(group, 0.06, stepH, stepD * 0.6, -W * 0.32, y - stepH * 0.1, z, sMat);
        addBox(group, 0.06, stepH, stepD * 0.6, W * 0.32, y - stepH * 0.1, z, sMat);
      }
      const railLen = Math.hypot(D, H);
      const rail = addBox(group, 0.04, 0.04, railLen, W / 2 - 0.03, H / 2 + 0.9, 0, sMat);
      rail.rotation.x = -Math.atan2(H, D);
      [0.1, 0.5, 0.9].forEach((r) => addCyl(group, 0.015, 0.015, 0.9, W / 2 - 0.03, r * H + 0.45, -D / 2 + r * D, sMat, 10));
      break;
    }

    case 'stairs_l': {
      // Lower flight (7 steps along Z) + corner landing + upper flight (7 steps along X)
      const landW = W * 0.46;
      const landY = H * 0.48;
      for (let i = 0; i < 7; i++) {
        const y = ((i + 1) / 7) * landY;
        const z = -D / 2 + (i + 0.5) * ((D - landW) / 7);
        addBox(group, landW, 0.06, (D - landW) / 7 + 0.03, -W / 2 + landW / 2, y, z, pMat);
      }
      addBox(group, landW, 0.1, landW, -W / 2 + landW / 2, landY, D / 2 - landW / 2, sMat);
      for (let i = 0; i < 7; i++) {
        const y = landY + ((i + 1) / 7) * (H - landY);
        const x = -W / 2 + landW + (i + 0.5) * ((W - landW) / 7);
        addBox(group, (W - landW) / 7 + 0.03, 0.06, landW, x, y, D / 2 - landW / 2, pMat);
      }
      // Corner support post
      addBox(group, 0.1, landY, 0.1, -W / 2 + landW / 2, landY / 2, D / 2 - landW / 2, sMat);
      break;
    }

    case 'stairs_u': {
      // U-shaped stair: lower flight left (+Z), mid landing back, upper flight right (-Z)
      const flightW = W * 0.44;
      const gap = W * 0.12;
      const landD = Math.min(D * 0.34, flightW + 0.15);
      const runD = D - landD;
      const landY = H * 0.5;
      const steps = 8;
      // Lower flight
      for (let i = 0; i < steps; i++) {
        const y = ((i + 0.5) / steps) * landY;
        const z = -D / 2 + ((i + 0.5) / steps) * runD;
        addBox(group, flightW, 0.055, runD / steps + 0.03, -W / 2 + flightW / 2, y + 0.02, z, pMat);
        addBox(group, 0.05, landY / steps, runD / steps * 0.5, -W / 2 + flightW / 2, y - 0.08, z, sMat);
      }
      // Mid landing
      addBox(group, W, 0.11, landD, 0, landY, D / 2 - landD / 2, sMat);
      // Upper flight returning
      for (let i = 0; i < steps; i++) {
        const y = landY + ((i + 0.5) / steps) * (H - landY);
        const z = D / 2 - landD - ((i + 0.5) / steps) * runD;
        addBox(group, flightW, 0.055, runD / steps + 0.03, W / 2 - flightW / 2, y + 0.02, z, pMat);
        addBox(group, 0.05, (H - landY) / steps, runD / steps * 0.5, W / 2 - flightW / 2, y - 0.08, z, sMat);
      }
      // Inner steel handrails
      const railLen = Math.hypot(runD, landY);
      const r1 = addBox(group, 0.035, 0.035, railLen, -gap / 2 - 0.02, landY * 0.5 + 0.88, -D / 2 + runD / 2, darkMetal);
      r1.rotation.x = -Math.atan2(landY, runD);
      const r2 = addBox(group, 0.035, 0.035, railLen, gap / 2 + 0.02, landY + (H - landY) * 0.5 + 0.88, -D / 2 + runD / 2, darkMetal);
      r2.rotation.x = Math.atan2(H - landY, runD);
      // Landing back rail
      addBox(group, W - 0.08, 0.035, 0.035, 0, landY + 0.9, D / 2 - 0.04, darkMetal);
      [-W / 2 + 0.06, 0, W / 2 - 0.06].forEach((px) => addCyl(group, 0.015, 0.015, 0.9, px, landY + 0.45, D / 2 - 0.04, darkMetal, 10));
      break;
    }

    case 'stairs_spiral': {
      const rOuter = Math.min(W, D) * 0.49;
      const steps = 15;
      const stepH = H / steps;
      // Central steel mast
      addCyl(group, 0.085, 0.095, H + 0.95, 0, (H + 0.95) / 2, 0, sMat, 20);
      addCyl(group, 0.24, 0.26, 0.06, 0, 0.03, 0, darkMetal, 20);
      const railPts: THREE.Vector3[] = [];
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2.15;
        const y = (i + 1) * stepH;
        const tread = new THREE.Group();
        tread.rotation.y = ang;
        const wedge = addBox(tread, rOuter - 0.06, 0.045, 0.34, rOuter * 0.52, y, 0, pMat);
        wedge.castShadow = true;
        // Outer baluster
        addCyl(tread, 0.012, 0.012, 0.9, rOuter - 0.05, y + 0.45, 0.12, darkMetal, 8);
        group.add(tread);
        railPts.push(new THREE.Vector3(Math.cos(ang) * (rOuter - 0.05), y + 0.9, -Math.sin(ang) * (rOuter - 0.05)));
      }
      if (railPts.length > 2) {
        const curve = new THREE.CatmullRomCurve3(railPts);
        const railGeo = new THREE.TubeGeometry(curve, 36, 0.022, 8, false);
        const railMesh = new THREE.Mesh(railGeo, darkMetal);
        railMesh.castShadow = true;
        group.add(railMesh);
      }
      break;
    }

    case 'stairs_concrete': {
      // Solid sloped reinforced concrete stair with dark marble treads & glass balustrade
      const steps = 15;
      const stepH = H / steps;
      const stepD = D / steps;
      const slopeShape = new THREE.Shape();
      slopeShape.moveTo(-D / 2, 0);
      for (let i = 0; i < steps; i++) {
        const z0 = -D / 2 + i * stepD;
        const y1 = (i + 1) * stepH;
        slopeShape.lineTo(z0, y1);
        slopeShape.lineTo(z0 + stepD, y1);
      }
      slopeShape.lineTo(D / 2, H - 0.18);
      slopeShape.lineTo(-D / 2 + 0.25, 0);
      slopeShape.closePath();
      const sGeo = new THREE.ExtrudeGeometry(slopeShape, { depth: W, bevelEnabled: false });
      sGeo.rotateY(Math.PI / 2);
      sGeo.translate(-W / 2, 0, 0);
      const body = new THREE.Mesh(sGeo, stdMat('#E8E6E1', 0.85));
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);
      // Granite / marble dark treads
      for (let i = 0; i < steps; i++) {
        addBox(group, W + 0.02, 0.032, stepD + 0.03, 0, (i + 1) * stepH + 0.015, -D / 2 + (i + 0.5) * stepD + 0.01, pMat);
      }
      // Glass side balustrade
      const gShape = new THREE.Shape();
      gShape.moveTo(-D / 2, 0.1);
      gShape.lineTo(D / 2, H + 0.1);
      gShape.lineTo(D / 2, H + 0.96);
      gShape.lineTo(-D / 2, 0.96);
      gShape.closePath();
      const gMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(gShape, { depth: 0.018, bevelEnabled: false }), glass);
      gMesh.rotation.y = Math.PI / 2;
      gMesh.position.x = W / 2 - 0.025;
      group.add(gMesh);
      const rLen = Math.hypot(D, H);
      const handrail = addBox(group, 0.045, 0.045, rLen, W / 2 - 0.016, H / 2 + 0.96, 0, sMat);
      handrail.rotation.x = -Math.atan2(H, D);
      break;
    }

    case 'stairs_cantilever': {
      // Modern wall-mounted floating wood treads + slim steel stringer + glass rail
      const steps = 14;
      const stepH = H / steps;
      const stepD = D / steps;
      // Concealed side wall spine beam
      const spine = addBox(group, 0.08, 0.24, Math.hypot(D, H), -W / 2 + 0.04, H / 2, 0, darkMetal);
      spine.rotation.x = -Math.atan2(H, D);
      for (let i = 0; i < steps; i++) {
        const y = (i + 1) * stepH;
        const z = -D / 2 + (i + 0.5) * stepD;
        addBox(group, W - 0.04, 0.068, stepD * 0.96, 0.02, y, z, pMat);
        // Vertical tension cable on outer side
        addCyl(group, 0.005, 0.005, H + 0.3 - y, W / 2 - 0.06, y + (H + 0.3 - y) / 2, z, sMat, 6);
      }
      const rail = addBox(group, 0.04, 0.04, Math.hypot(D, H), W / 2 - 0.06, H / 2 + 0.92, 0, darkMetal);
      rail.rotation.x = -Math.atan2(H, D);
      break;
    }

    case 'floor_void': {
      // Architectural floor opening / atrium / stairwell cutout framed with coping & safety curb
      const curbT = Math.min(0.14, W * 0.08, D * 0.08);
      const curbH = Math.max(0.08, Math.min(0.35, H));
      // Dark recess pit fill (subtle translucent plane to indicate drop/void)
      const pitMat = new THREE.MeshStandardMaterial({
        color: '#0F172A',
        roughness: 0.95,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      addBox(group, W - curbT * 2, 0.02, D - curbT * 2, 0, 0.015, 0, pitMat, false);
      // 4 perimeter framing beams/curbs
      addBox(group, W, curbH, curbT, 0, curbH / 2, -D / 2 + curbT / 2, sMat);
      addBox(group, W, curbH, curbT, 0, curbH / 2, D / 2 - curbT / 2, sMat);
      addBox(group, curbT, curbH, D - curbT * 2, -W / 2 + curbT / 2, curbH / 2, 0, sMat);
      addBox(group, curbT, curbH, D - curbT * 2, W / 2 - curbT / 2, curbH / 2, 0, sMat);
      // Crisp dashed diagonal cross lines marking floor void
      const lineMat = new THREE.LineBasicMaterial({ color: pMat.color });
      const pts = [
        new THREE.Vector3(-W / 2 + curbT, 0.04, -D / 2 + curbT),
        new THREE.Vector3(W / 2 - curbT, 0.04, D / 2 - curbT),
        new THREE.Vector3(W / 2 - curbT, 0.04, -D / 2 + curbT),
        new THREE.Vector3(-W / 2 + curbT, 0.04, D / 2 - curbT),
      ];
      group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
      break;
    }

    case 'custom_glb': {
      // Exact-sized translucent bounding-box placeholder replaced lazily by sharedAssetLoader
      const ph = createPlaceholderBox({ width: W, depth: D, height: H });
      ph.userData = { ...ph.userData, isGlbPlaceholder: true };
      group.add(ph);
      break;
    }

    case 'fence_concrete':
      addBox(group, W - 0.1, H - 0.16, D * 0.72, 0, (H - 0.16) / 2, 0, pMat);
      addBox(group, W, 0.08, D, 0, H - 0.04, 0, sMat);
      addBox(group, 0.28, H, D + 0.1, -W / 2 + 0.14, H / 2, 0, sMat);
      addBox(group, 0.28, H, D + 0.1, W / 2 - 0.14, H / 2, 0, sMat);
      break;

    case 'fence_iron': {
      const baseH = H * 0.32;
      addBox(group, W, baseH, D, 0, baseH / 2, 0, sMat);
      addBox(group, 0.24, H, D + 0.08, -W / 2 + 0.12, H / 2, 0, sMat);
      addBox(group, 0.24, H, D + 0.08, W / 2 - 0.12, H / 2, 0, sMat);
      addBox(group, W - 0.24, 0.04, 0.05, 0, H - 0.08, 0, pMat);
      addBox(group, W - 0.24, 0.04, 0.05, 0, baseH + 0.08, 0, pMat);
      const bars = Math.max(6, Math.floor((W - 0.4) / 0.14));
      for (let i = 0; i <= bars; i++) {
        const bx = -W / 2 + 0.28 + (i / bars) * (W - 0.56);
        addBox(group, 0.022, H - baseH - 0.08, 0.022, bx, baseH + (H - baseH - 0.08) / 2, 0, pMat);
      }
      break;
    }

    case 'gate_double': {
      // Big pillars
      addBox(group, 0.34, H + 0.18, D + 0.12, -W / 2 + 0.17, (H + 0.18) / 2, 0, stdMat('#D8D4CC', 0.86));
      addBox(group, 0.34, H + 0.18, D + 0.12, W / 2 - 0.17, (H + 0.18) / 2, 0, stdMat('#D8D4CC', 0.86));
      addBox(group, 0.42, 0.08, D + 0.2, -W / 2 + 0.17, H + 0.22, 0, pMat);
      addBox(group, 0.42, 0.08, D + 0.2, W / 2 - 0.17, H + 0.22, 0, pMat);
      // Two gate leaves slightly inset with wood slats
      const lw = (W - 0.74) / 2;
      [-lw / 2 - 0.02, lw / 2 + 0.02].forEach((gx) => {
        addBox(group, lw, H - 0.1, 0.06, gx, (H - 0.1) / 2 + 0.05, 0, pMat);
        for (let s = 0; s < 5; s++) {
          addBox(group, lw - 0.08, 0.14, 0.08, gx, 0.32 + s * ((H - 0.5) / 4.5), 0, sMat);
        }
      });
      break;
    }

    case 'water_tank':
      addCyl(group, W * 0.44, W * 0.44, H * 0.72, 0, H * 0.3 + H * 0.36, 0, stdMat(primaryColor, 0.22, 0.88), 24);
      addCyl(group, W * 0.16, W * 0.44, H * 0.12, 0, H * 0.94, 0, stdMat(primaryColor, 0.22, 0.88), 24);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        addCyl(group, 0.03, 0.03, H * 0.34, Math.cos(a) * W * 0.36, H * 0.17, Math.sin(a) * W * 0.36, sMat, 10);
      }
      addCyl(group, W * 0.4, W * 0.4, 0.04, 0, H * 0.32, 0, sMat, 18);
      break;

    // ============ HOÀN THIỆN ============
    case 'slat_panel': {
      addBox(group, W, 0.05, D, 0, 0.025, 0, sMat);
      addBox(group, W, 0.05, D, 0, H - 0.025, 0, sMat);
      const count = Math.max(4, Math.floor(W / 0.12));
      for (let i = 0; i < count; i++) {
        const sx = -W / 2 + 0.06 + (i / (count - 1)) * (W - 0.12);
        addBox(group, 0.045, H - 0.1, D * 0.88, sx, H / 2, 0, pMat);
      }
      break;
    }

    case 'glass_partition': {
      addBox(group, W, 0.05, D, 0, 0.025, 0, sMat);
      addBox(group, W, 0.05, D, 0, H - 0.025, 0, sMat);
      const bays = Math.max(2, Math.round(W / 0.8));
      for (let i = 0; i <= bays; i++) {
        addBox(group, 0.045, H, D, -W / 2 + (i / bays) * W, H / 2, 0, sMat);
      }
      addBox(group, W - 0.04, H - 0.08, 0.02, 0, H / 2, 0, glass, false);
      break;
    }

    case 'breeze_screen': {
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
      const cols = Math.max(3, Math.floor(W / 0.3));
      const rows = Math.max(3, Math.floor(H / 0.3));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = -W / 2 + (c + 0.5) * (W / cols);
          const cy = (r + 0.5) * (H / rows);
          addBox(group, W / cols - 0.1, H / rows - 0.1, D + 0.015, cx, cy, 0, sMat, false);
        }
      }
      break;
    }

    case 'pergola': {
      const postT = 0.14;
      [
        [-W / 2 + 0.1, -D / 2 + 0.1],
        [W / 2 - 0.1, -D / 2 + 0.1],
        [-W / 2 + 0.1, D / 2 - 0.1],
        [W / 2 - 0.1, D / 2 - 0.1],
      ].forEach(([px, pz]) => addBox(group, postT, H - 0.12, postT, px, (H - 0.12) / 2, pz, sMat));
      addBox(group, W, 0.14, 0.14, 0, H - 0.08, -D / 2 + 0.1, sMat);
      addBox(group, W, 0.14, 0.14, 0, H - 0.08, D / 2 - 0.1, sMat);
      const rafters = Math.max(5, Math.floor(W / 0.28));
      for (let i = 0; i < rafters; i++) {
        const rx = -W / 2 + (i / (rafters - 1)) * W;
        addBox(group, 0.06, 0.12, D + 0.2, rx, H + 0.02, 0, pMat);
      }
      break;
    }

    case 'curtain': {
      addCyl(group, 0.016, 0.016, W + 0.16, 0, H - 0.04, 0, darkMetal, 10).rotation.z = Math.PI / 2;
      // Sheer inner veil
      addBox(group, W * 0.88, H - 0.08, 0.04, 0, (H - 0.08) / 2, -0.02, stdMat(secondaryColor, 0.94, 0, { transparent: true, opacity: 0.72 }));
      // Two pleated outer drapes
      [-W * 0.36, W * 0.36].forEach((dx) => {
        for (let f = -1; f <= 1; f++) {
          addBox(group, W * 0.09, H - 0.06, 0.09, dx + f * (W * 0.075), (H - 0.06) / 2, 0.03 + (f % 2) * 0.018, stdMat(primaryColor, 0.94, 0));
        }
      });
      break;
    }

    case 'wall_mirror':
      addBox(group, W, H, D, 0, H / 2, 0, sMat);
      addBox(group, W - 0.06, H - 0.06, 0.015, 0, H / 2, D / 2 + 0.008, stdMat(primaryColor, 0.05, 0.92));
      break;

    case 'wall_art':
      addBox(group, W, H, D, 0, H / 2, 0, sMat);
      addBox(group, W - 0.08, H - 0.08, 0.012, 0, H / 2, D / 2 + 0.008, pMat);
      addBox(group, W * 0.42, H * 0.48, 0.016, -W * 0.15, H * 0.46, D / 2 + 0.012, sMat);
      addCyl(group, Math.min(W, H) * 0.18, Math.min(W, H) * 0.18, 0.016, W * 0.2, H * 0.62, D / 2 + 0.012, stdMat('#C67D56', 0.8), 20).rotation.x = Math.PI / 2;
      break;

    // ============ THIẾT BỊ MEP ============
    case 'air_conditioner':
      addBox(group, W, H, D, 0, H / 2, 0, stdMat(primaryColor, 0.32, 0.08));
      addBox(group, W - 0.08, 0.045, 0.025, 0, 0.06, D / 2 + 0.01, sMat);
      addBox(group, 0.08, 0.018, 0.012, W / 2 - 0.12, H * 0.55, D / 2 + 0.01, darkMetal);
      break;

    case 'ceiling_fan':
      addCyl(group, 0.07, 0.07, 0.06, 0, H - 0.03, 0, sMat, 16);
      addCyl(group, 0.02, 0.02, H - 0.14, 0, H / 2 + 0.04, 0, sMat, 10);
      addCyl(group, 0.14, 0.14, 0.08, 0, 0.08, 0, sMat, 20);
      addCyl(group, 0.09, 0.09, 0.04, 0, 0.03, 0, warmBulb, 16);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const blade = addBox(group, 0.14, 0.016, W * 0.44, Math.sin(a) * W * 0.26, 0.09, Math.cos(a) * W * 0.26, pMat);
        blade.rotation.y = a;
      }
      break;

    case 'pendant_light':
      addCyl(group, 0.06, 0.06, 0.04, 0, H - 0.02, 0, darkMetal, 14);
      addCyl(group, 0.008, 0.008, H - 0.24, 0, H / 2 + 0.08, 0, darkMetal, 8);
      {
        const dome = new THREE.Mesh(
          new THREE.CylinderGeometry(W * 0.18, W * 0.5, 0.24, 24, 1, true),
          new THREE.MeshStandardMaterial({ color: secondaryColor, roughness: 0.4, metalness: 0.5, side: THREE.DoubleSide })
        );
        dome.position.set(0, 0.16, 0);
        group.add(dome);
      }
      addCyl(group, W * 0.16, W * 0.16, 0.04, 0, 0.1, 0, warmBulb, 16);
      break;

    case 'track_light':
      addBox(group, W, 0.04, 0.05, 0, H - 0.02, 0, pMat);
      for (let i = 0; i < 4; i++) {
        const lx = -W * 0.36 + (i / 3) * W * 0.72;
        addCyl(group, 0.032, 0.04, 0.12, lx, H - 0.11, 0.02, pMat, 12).rotation.x = 0.4;
        addCyl(group, 0.028, 0.028, 0.02, lx, H - 0.16, 0.05, warmBulb, 12);
      }
      break;

    case 'electrical_panel':
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
      addBox(group, W - 0.06, H - 0.06, 0.02, 0, H / 2, D / 2 + 0.008, sMat);
      addBox(group, 0.06, 0.14, 0.025, W * 0.32, H * 0.5, D / 2 + 0.022, darkMetal);
      break;

    case 'mep_outlet':
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
      addBox(group, W * 0.72, H * 0.52, 0.014, 0, H / 2, D / 2 + 0.005, sMat);
      addCyl(group, 0.012, 0.012, 0.018, -W * 0.18, H * 0.5, D / 2 + 0.012, darkMetal, 10).rotation.x = Math.PI / 2;
      addCyl(group, 0.012, 0.012, 0.018, W * 0.18, H * 0.5, D / 2 + 0.012, darkMetal, 10).rotation.x = Math.PI / 2;
      break;

    case 'mep_switch':
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
      addBox(group, W * 0.32, H * 0.55, 0.018, -W * 0.16, H * 0.5, D / 2 + 0.008, sMat);
      addBox(group, W * 0.32, H * 0.55, 0.018, W * 0.16, H * 0.5, D / 2 + 0.008, sMat);
      break;

    case 'mep_water_pump':
      addBox(group, W, 0.06, D, 0, 0.03, 0, sMat);
      addCyl(group, 0.095, 0.095, W * 0.65, -W * 0.06, 0.17, 0, pMat, 16).rotation.z = Math.PI / 2;
      addCyl(group, 0.075, 0.075, 0.14, W * 0.25, 0.17, 0, chrome, 14);
      addCyl(group, 0.025, 0.025, 0.12, W * 0.25, 0.27, 0, pMat, 10);
      break;

    case 'mep_drain_pit':
      addBox(group, W, H * 0.55, D, 0, H * 0.275, 0, sMat);
      addBox(group, W * 0.88, H * 0.45, D * 0.88, 0, H * 0.775, 0, pMat);
      for (let i = -2; i <= 2; i++) {
        addBox(group, W * 0.7, 0.016, 0.025, 0, H + 0.006, i * D * 0.14, darkMetal);
      }
      break;

    case 'septic_tank': {
      // 3-chamber concrete septic tank (Bể phốt 3 ngăn)
      const wallT = Math.min(0.12, W * 0.06);
      const slabMat = stdMat('#64748B', 0.05, 0.92);
      const pipeMat = stdMat('#0EA5E9', 0.08, 0.45);
      // Base slab
      addBox(group, W + 0.12, 0.12, D + 0.12, 0, 0.06, 0, slabMat);
      // Outer walls (semi-visible chamber structure)
      addBox(group, W, H - 0.22, wallT, 0, H / 2, -D / 2 + wallT / 2, pMat);
      addBox(group, W, H - 0.22, wallT, 0, H / 2, D / 2 - wallT / 2, pMat);
      addBox(group, wallT, H - 0.22, D - wallT * 2, -W / 2 + wallT / 2, H / 2, 0, pMat);
      addBox(group, wallT, H - 0.22, D - wallT * 2, W / 2 - wallT / 2, H / 2, 0, pMat);
      // 2 internal divider walls splitting into 3 chambers (lắng - lọc - chứa)
      addBox(group, wallT * 0.85, H - 0.24, D - wallT * 2, -W * 0.06, H / 2, 0, sMat);
      addBox(group, wallT * 0.85, H - 0.24, D - wallT * 2, W * 0.24, H / 2, 0, sMat);
      // Top concrete lid slab
      addBox(group, W + 0.08, 0.1, D + 0.08, 0, H - 0.05, 0, slabMat);
      // 3 circular inspection manholes (nắp thăm)
      for (const mx of [-W * 0.28, W * 0.09, W * 0.36]) {
        addCyl(group, 0.16, 0.16, 0.08, mx, H + 0.03, 0, darkMetal, 16);
      }
      // Inlet & outlet PVC Ø110 stubs
      const inlet = addCyl(group, 0.06, 0.06, 0.34, -W / 2 - 0.12, H * 0.72, 0, pipeMat, 12);
      inlet.rotation.z = Math.PI / 2;
      const outlet = addCyl(group, 0.06, 0.06, 0.34, W / 2 + 0.12, H * 0.62, 0, pipeMat, 12);
      outlet.rotation.z = Math.PI / 2;
      break;
    }

    case 'mep_faucet':
      addCyl(group, 0.035, 0.035, 0.025, 0, H * 0.5, -D * 0.35, chrome, 14).rotation.x = Math.PI / 2;
      addCyl(group, 0.016, 0.016, D * 0.85, 0, H * 0.5, 0.02, chrome, 12).rotation.x = Math.PI / 2;
      addCyl(group, 0.014, 0.014, 0.06, 0, H * 0.35, D * 0.4, chrome, 12);
      addBox(group, 0.08, 0.018, 0.022, 0, H * 0.72, -D * 0.12, sMat);
      break;

    case 'mep_floor_drain':
      addBox(group, W, H, D, 0, H / 2 + 0.002, 0, pMat);
      addBox(group, W * 0.72, 0.008, D * 0.72, 0, H + 0.005, 0, sMat);
      for (let i = -1; i <= 1; i++) {
        addBox(group, W * 0.58, 0.009, 0.015, 0, H + 0.008, i * 0.035, darkMetal);
      }
      break;

    case 'solar_heater': {
      // Frame stand
      const tankY = H * 0.82;
      [-W * 0.38, W * 0.38].forEach((fx) => {
        addCyl(group, 0.025, 0.025, tankY, fx, tankY / 2, -D * 0.34, darkMetal, 8);
        addCyl(group, 0.025, 0.025, 0.3, fx, 0.15, D * 0.4, darkMetal, 8);
      });
      // Insulated cylinder tank
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, W * 0.94, 22), stdMat(primaryColor, 0.2, 0.9));
      tank.rotation.z = Math.PI / 2;
      tank.position.set(0, tankY, -D * 0.32);
      tank.castShadow = true;
      group.add(tank);
      // Vacuum glass collector tubes
      const tubes = 10;
      for (let i = 0; i < tubes; i++) {
        const tx = -W * 0.4 + (i / (tubes - 1)) * (W * 0.8);
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, D * 0.98, 10), stdMat(secondaryColor, 0.12, 0.65));
        tube.rotation.x = Math.PI / 2 + 0.46;
        tube.position.set(tx, tankY * 0.55, D * 0.04);
        group.add(tube);
      }
      break;
    }

    case 'solar_panel': {
      const panel = addBox(group, W, 0.045, D, 0, H * 0.65, 0, sMat);
      panel.rotation.x = 0.22;
      const cell = addBox(group, W - 0.08, 0.02, D - 0.08, 0, H * 0.65 + 0.028, 0, stdMat(primaryColor, 0.16, 0.58));
      cell.rotation.x = 0.22;
      [-W * 0.36, W * 0.36].forEach((sx) => {
        addBox(group, 0.04, H * 0.55, 0.04, sx, H * 0.275, -D * 0.32, sMat);
        addBox(group, 0.04, H * 0.25, 0.04, sx, H * 0.125, D * 0.32, sMat);
      });
      break;
    }

    case 'cctv_cam':
      addBox(group, 0.08, 0.08, 0.14, 0, H * 0.55, -D * 0.25, sMat);
      addCyl(group, 0.055, 0.055, 0.18, 0, H * 0.45, 0.04, pMat, 14).rotation.x = Math.PI / 2 + 0.28;
      addCyl(group, 0.036, 0.036, 0.02, 0, H * 0.42, 0.13, darkMetal, 14).rotation.x = Math.PI / 2 + 0.28;
      break;

    // ============ PHÒNG KHÁCH & VẬT DỤNG ============
    case 'sofa_l': {
      const legH = 0.09;
      const seatH = H * 0.42;
      const backT = 0.2;
      const chaiseW = W * 0.36;
      const mainD = D * 0.54;
      const fabric = stdMat(primaryColor, 0.92, 0);
      const cushion = stdMat(secondaryColor, 0.88, 0);
      addBox(group, W, seatH * 0.55, mainD, 0, legH + seatH * 0.275, -D / 2 + mainD / 2, fabric);
      addBox(group, chaiseW, seatH * 0.55, D, -W / 2 + chaiseW / 2, legH + seatH * 0.275, 0, fabric);
      const cH = seatH * 0.48;
      const cY = legH + seatH * 0.55 + cH / 2;
      addBox(group, chaiseW - 0.06, cH, D - backT - 0.05, -W / 2 + chaiseW / 2 + 0.02, cY, backT / 2, fabric);
      const remW = W - chaiseW - 0.08;
      addBox(group, remW / 2 - 0.02, cH, mainD - backT - 0.04, -W / 2 + chaiseW + remW * 0.25 + 0.02, cY, -D / 2 + mainD / 2 + backT / 2, fabric);
      addBox(group, remW / 2 - 0.02, cH, mainD - backT - 0.04, -W / 2 + chaiseW + remW * 0.75 + 0.02, cY, -D / 2 + mainD / 2 + backT / 2, fabric);
      addBox(group, W, H - legH, backT, 0, legH + (H - legH) / 2, -D / 2 + backT / 2, fabric);
      addBox(group, 0.16, H * 0.66, D, -W / 2 + 0.08, legH + H * 0.33, 0, fabric);
      addBox(group, 0.16, H * 0.66, mainD, W / 2 - 0.08, legH + H * 0.33, -D / 2 + mainD / 2, fabric);
      const p1 = addBox(group, 0.4, 0.36, 0.11, -W / 2 + 0.42, legH + seatH + 0.18, -D / 2 + backT + 0.12, cushion);
      p1.rotation.set(-0.18, 0, -0.14);
      const p2 = addBox(group, 0.4, 0.36, 0.11, W / 2 - 0.42, legH + seatH + 0.18, -D / 2 + backT + 0.12, cushion);
      p2.rotation.set(-0.18, 0, 0.12);
      [[-W / 2 + 0.12, -D / 2 + 0.12], [W / 2 - 0.12, -D / 2 + 0.12], [W / 2 - 0.12, -D / 2 + mainD - 0.12], [-W / 2 + 0.12, D / 2 - 0.12], [-W / 2 + chaiseW - 0.12, D / 2 - 0.12]]
        .forEach(([lx, lz]) => addCyl(group, 0.028, 0.02, legH, lx, legH / 2, lz, darkMetal, 10));
      break;
    }

    case 'sofa_3': {
      const fabric = stdMat(primaryColor, 0.92, 0);
      const legH = 0.11;
      addBox(group, W, H * 0.25, D, 0, legH + H * 0.125, 0, fabric);
      addBox(group, W, H * 0.72, 0.2, 0, legH + H * 0.36, -D / 2 + 0.1, fabric);
      addBox(group, 0.18, H * 0.56, D, -W / 2 + 0.09, legH + H * 0.28, 0, fabric);
      addBox(group, 0.18, H * 0.56, D, W / 2 - 0.09, legH + H * 0.28, 0, fabric);
      const innerW = W - 0.38;
      for (let i = 0; i < 3; i++) {
        addBox(group, innerW / 3 - 0.03, H * 0.18, D - 0.24, -innerW / 2 + (i + 0.5) * (innerW / 3), legH + H * 0.33, 0.08, fabric);
      }
      [[-W / 2 + 0.12, -D / 2 + 0.12], [W / 2 - 0.12, -D / 2 + 0.12], [-W / 2 + 0.12, D / 2 - 0.12], [W / 2 - 0.12, D / 2 - 0.12]]
        .forEach(([lx, lz]) => addCyl(group, 0.03, 0.022, legH, lx, legH / 2, lz, sMat, 10));
      break;
    }

    case 'armchair': {
      const fabric = stdMat(primaryColor, 0.9, 0);
      const legH = 0.14;
      addBox(group, W * 0.86, H * 0.26, D * 0.82, 0, legH + H * 0.13, 0.03, fabric);
      addBox(group, W * 0.88, H * 0.65, 0.17, 0, legH + H * 0.34, -D / 2 + 0.12, fabric);
      addBox(group, 0.13, H * 0.48, D * 0.84, -W / 2 + 0.08, legH + H * 0.24, 0, fabric);
      addBox(group, 0.13, H * 0.48, D * 0.84, W / 2 - 0.08, legH + H * 0.24, 0, fabric);
      [[-W / 2 + 0.12, -D / 2 + 0.12], [W / 2 - 0.12, -D / 2 + 0.12], [-W / 2 + 0.12, D / 2 - 0.14], [W / 2 - 0.12, D / 2 - 0.14]]
        .forEach(([lx, lz]) => addCyl(group, 0.025, 0.018, legH, lx, legH / 2, lz, sMat, 10));
      break;
    }

    case 'coffee_table':
      addBox(group, W, 0.045, D, 0, H - 0.022, 0, pMat);
      addBox(group, W * 0.82, 0.03, D * 0.78, 0, H * 0.32, 0, glass, false);
      addBox(group, W - 0.12, 0.03, 0.04, 0, H * 0.32, -D / 2 + 0.09, sMat);
      addBox(group, W - 0.12, 0.03, 0.04, 0, H * 0.32, D / 2 - 0.09, sMat);
      [[-W / 2 + 0.07, -D / 2 + 0.07], [W / 2 - 0.07, -D / 2 + 0.07], [-W / 2 + 0.07, D / 2 - 0.07], [W / 2 - 0.07, D / 2 - 0.07]]
        .forEach(([lx, lz]) => addBox(group, 0.04, H - 0.04, 0.04, lx, (H - 0.04) / 2, lz, sMat));
      break;

    case 'tv_console': {
      const cabH = Math.min(0.46, H * 0.38);
      addBox(group, W, cabH - 0.08, D, 0, 0.08 + (cabH - 0.08) / 2, 0, pMat);
      addBox(group, W - 0.08, cabH - 0.14, 0.02, 0, 0.08 + (cabH - 0.08) / 2, D / 2 + 0.005, stdMat('#D6CEC2', 0.65));
      for (let i = -1; i <= 1; i++) addBox(group, 0.08, 0.015, 0.025, i * (W * 0.3), 0.08 + (cabH - 0.08) / 2 + 0.04, D / 2 + 0.02, darkMetal);
      [[-W / 2 + 0.1, -D / 2 + 0.07], [W / 2 - 0.1, -D / 2 + 0.07], [-W / 2 + 0.1, D / 2 - 0.07], [W / 2 - 0.1, D / 2 - 0.07]]
        .forEach(([lx, lz]) => addCyl(group, 0.02, 0.015, 0.08, lx, 0.04, lz, darkMetal, 10));
      const tvW = W * 0.72;
      const tvH = Math.min(H - cabH - 0.06, tvW * 0.56);
      const tvY = cabH + 0.1 + tvH / 2;
      addBox(group, tvW, tvH, 0.04, 0, tvY, -D * 0.12, darkMetal);
      addBox(group, tvW - 0.04, tvH - 0.04, 0.01, 0, tvY, -D * 0.12 + 0.022, stdMat('#11161E', 0.18, 0.45), false);
      addBox(group, 0.14, 0.12, 0.05, 0, cabH + 0.06, -D * 0.12, darkMetal);
      addBox(group, 0.42, 0.02, 0.18, 0, cabH + 0.01, -D * 0.1, darkMetal);
      break;
    }

    case 'rug':
      addBox(group, W, H, D, 0, H / 2 + 0.008, 0, stdMat(primaryColor, 0.98, 0), false);
      addBox(group, W - 0.18, 0.005, 0.06, 0, H + 0.009, -D / 2 + 0.12, stdMat(secondaryColor, 0.96, 0), false);
      addBox(group, W - 0.18, 0.005, 0.06, 0, H + 0.009, D / 2 - 0.12, stdMat(secondaryColor, 0.96, 0), false);
      break;

    case 'floor_lamp': {
      addCyl(group, W * 0.36, W * 0.4, 0.04, 0, 0.02, 0, darkMetal, 20);
      addCyl(group, 0.018, 0.018, H * 0.84, 0, H * 0.42, 0, darkMetal, 12);
      const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(W * 0.28, W * 0.45, H * 0.2, 22, 1, true),
        new THREE.MeshStandardMaterial({ color: isNight ? '#FFE5B2' : primaryColor, emissive: isNight ? '#FFB656' : '#EED19A', emissiveIntensity: isNight ? 1.5 : 0.22, roughness: 0.7, side: THREE.DoubleSide })
      );
      shade.position.set(0, H * 0.88, 0);
      group.add(shade);
      addCyl(group, 0.05, 0.05, 0.08, 0, H * 0.86, 0, warmBulb, 12);
      break;
    }

    case 'stand_fan':
      addCyl(group, W * 0.45, W * 0.48, 0.04, 0, 0.02, 0, sMat, 20);
      addCyl(group, 0.022, 0.028, H * 0.72, 0, H * 0.36, 0, sMat, 12);
      addCyl(group, 0.06, 0.07, 0.14, 0, H * 0.76, -0.02, pMat, 14).rotation.x = Math.PI / 2;
      {
        const cage = new THREE.Mesh(new THREE.TorusGeometry(W * 0.42, 0.014, 8, 22), sMat);
        cage.position.set(0, H * 0.76, 0.08);
        group.add(cage);
      }
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const b = addBox(group, 0.09, W * 0.34, 0.012, Math.sin(a) * W * 0.18, H * 0.76 + Math.cos(a) * W * 0.18, 0.075, pMat);
        b.rotation.z = -a;
      }
      break;

    case 'vase_decor':
      addCyl(group, W * 0.22, W * 0.38, H * 0.56, 0, H * 0.28, 0, pMat, 18);
      addCyl(group, W * 0.14, W * 0.22, H * 0.14, 0, H * 0.62, 0, pMat, 16);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const stem = addCyl(group, 0.008, 0.01, H * 0.42, Math.cos(a) * 0.03, H * 0.78, Math.sin(a) * 0.03, sMat, 6);
        stem.rotation.z = Math.cos(a) * 0.28;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), sMat);
        leaf.scale.set(1.2, 0.35, 0.8);
        leaf.position.set(Math.cos(a) * 0.09, H * 0.94, Math.sin(a) * 0.09);
        group.add(leaf);
      }
      break;

    case 'tea_set':
      addBox(group, W, 0.02, D, 0, 0.01, 0, sMat);
      addCyl(group, 0.048, 0.056, 0.095, -W * 0.18, 0.068, 0, pMat, 16);
      addCyl(group, 0.025, 0.02, 0.042, W * 0.14, 0.04, -D * 0.18, pMat, 12);
      addCyl(group, 0.025, 0.02, 0.042, W * 0.14, 0.04, D * 0.18, pMat, 12);
      addCyl(group, 0.025, 0.02, 0.042, W * 0.28, 0.04, 0, pMat, 12);
      break;

    case 'shoe_cabinet':
      addBox(group, W, H - 0.1, D, 0, 0.1 + (H - 0.1) / 2, 0, pMat);
      addBox(group, W + 0.02, 0.04, D + 0.02, 0, H - 0.02, 0, sMat);
      addBox(group, W / 2 - 0.03, H - 0.2, 0.02, -W / 4, H / 2 + 0.04, D / 2 + 0.01, stdMat('#F3F0E9', 0.65));
      addBox(group, W / 2 - 0.03, H - 0.2, 0.02, W / 4, H / 2 + 0.04, D / 2 + 0.01, stdMat('#F3F0E9', 0.65));
      addBox(group, 0.02, 0.16, 0.025, -0.04, H * 0.56, D / 2 + 0.028, darkMetal);
      addBox(group, 0.02, 0.16, 0.025, 0.04, H * 0.56, D / 2 + 0.028, darkMetal);
      break;

    case 'bookshelf': {
      const shelfT = 0.035;
      addBox(group, shelfT, H, D, -W / 2 + shelfT / 2, H / 2, 0, sMat);
      addBox(group, shelfT, H, D, W / 2 - shelfT / 2, H / 2, 0, sMat);
      const levels = 5;
      const bookPalette = ['#4E6478', '#B86A50', '#637C68', '#DDD5C7', '#8D765B', '#3E4752'];
      for (let i = 0; i <= levels; i++) {
        const sy = 0.06 + (i / levels) * (H - 0.1);
        addBox(group, W - shelfT, shelfT, D, 0, sy, 0, pMat);
        if (i < levels) {
          let bx = -W / 2 + 0.1;
          for (let b = 0; b < 5 && bx < W / 2 - 0.14; b++) {
            const bw = 0.035 + ((b + i) % 3) * 0.012;
            const bh = 0.2 + ((b * 3 + i) % 3) * 0.04;
            addBox(group, bw, bh, D * 0.65, bx, sy + shelfT / 2 + bh / 2, 0.02, stdMat(bookPalette[(b + i) % bookPalette.length], 0.85));
            bx += bw + 0.018 + (b === 2 ? 0.12 : 0);
          }
        }
      }
      break;
    }

    // ============ PHÒNG NGỦ ============
    case 'bed_double':
    case 'bed_single': {
      const isDouble = item.kind === 'bed_double';
      const frameH = 0.26;
      const matH = 0.22;
      addBox(group, W, frameH, D, 0, frameH / 2 + 0.05, 0, stdMat('#8B6B4D', 0.65, 0));
      addBox(group, W + 0.08, H, 0.11, 0, H / 2, -D / 2 + 0.055, stdMat(secondaryColor, 0.85, 0));
      [[-W / 2 + 0.1, -D / 2 + 0.1], [W / 2 - 0.1, -D / 2 + 0.1], [-W / 2 + 0.1, D / 2 - 0.1], [W / 2 - 0.1, D / 2 - 0.1]]
        .forEach(([lx, lz]) => addBox(group, 0.07, 0.06, 0.07, lx, 0.03, lz, darkMetal));
      addBox(group, W - 0.08, matH, D - 0.16, 0, frameH + 0.05 + matH / 2, 0.04, stdMat(primaryColor, 0.92, 0));
      addBox(group, W - 0.04, 0.08, D * 0.58, 0, frameH + 0.05 + matH + 0.025, D * 0.18, stdMat(secondaryColor, 0.9, 0));
      const pCount = isDouble ? 2 : 1;
      for (let i = 0; i < pCount; i++) {
        const px = pCount === 2 ? (i === 0 ? -W * 0.23 : W * 0.23) : 0;
        addBox(group, isDouble ? W * 0.36 : W * 0.55, 0.13, 0.42, px, frameH + 0.05 + matH + 0.065, -D / 2 + 0.38, stdMat('#F7F5F0', 0.94, 0));
      }
      break;
    }

    case 'wardrobe':
    case 'wardrobe_glass': {
      const isGlass = item.kind === 'wardrobe_glass';
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
      const doors = W > 1.5 ? 3 : 2;
      const dw = (W - 0.06) / doors;
      for (let i = 0; i < doors; i++) {
        const dx = -W / 2 + 0.03 + (i + 0.5) * dw;
        if (isGlass) {
          addBox(group, dw - 0.03, H - 0.14, 0.025, dx, H / 2, D / 2 + 0.01, darkMetal);
          addBox(group, dw - 0.09, H - 0.22, 0.015, dx, H / 2, D / 2 + 0.02, stdMat('#2B333C', 0.14, 0.55, { transparent: true, opacity: 0.72 }));
        } else {
          addBox(group, dw - 0.025, H - 0.12, 0.022, dx, H / 2, D / 2 + 0.01, stdMat('#F2EDE4', 0.62, 0));
        }
        addBox(group, 0.022, 0.38, 0.035, dx + (i % 2 === 0 ? dw * 0.35 : -dw * 0.35), H * 0.48, D / 2 + 0.035, isGlass ? darkMetal : sMat);
      }
      break;
    }

    case 'nightstand':
      addBox(group, W, H * 0.72, D, 0, H * 0.2 + H * 0.36, 0, pMat);
      addBox(group, W - 0.04, H * 0.28, 0.02, 0, H * 0.68, D / 2 + 0.01, stdMat('#D9C6AF', 0.65));
      addBox(group, 0.1, 0.02, 0.03, 0, H * 0.68, D / 2 + 0.025, darkMetal);
      [[-W / 2 + 0.05, -D / 2 + 0.05], [W / 2 - 0.05, -D / 2 + 0.05], [-W / 2 + 0.05, D / 2 - 0.05], [W / 2 - 0.05, D / 2 - 0.05]]
        .forEach(([lx, lz]) => addCyl(group, 0.018, 0.014, H * 0.2, lx, H * 0.1, lz, darkMetal, 8));
      addCyl(group, 0.06, 0.08, 0.08, 0, H * 0.92 + 0.04, 0, darkMetal, 14);
      addCyl(group, 0.08, 0.12, 0.16, 0, H * 0.92 + 0.16, 0, warmBulb, 16);
      break;

    case 'vanity': {
      const topY = 0.76;
      addBox(group, W, 0.11, D, 0, topY - 0.055, 0, pMat);
      addBox(group, 0.12, 0.02, 0.02, 0, topY - 0.055, D / 2 + 0.015, chrome);
      [[-W / 2 + 0.06, -D / 2 + 0.06], [W / 2 - 0.06, -D / 2 + 0.06], [-W / 2 + 0.06, D / 2 - 0.06], [W / 2 - 0.06, D / 2 - 0.06]]
        .forEach(([lx, lz]) => addCyl(group, 0.022, 0.016, topY - 0.11, lx, (topY - 0.11) / 2, lz, sMat, 10));
      const mR = Math.min(0.28, (H - topY) * 0.44);
      const mf = new THREE.Mesh(new THREE.CylinderGeometry(mR + 0.025, mR + 0.025, 0.03, 24), sMat);
      mf.rotation.x = Math.PI / 2;
      mf.position.set(0, topY + mR + 0.06, -D / 2 + 0.04);
      group.add(mf);
      const mg = new THREE.Mesh(new THREE.CylinderGeometry(mR, mR, 0.034, 24), stdMat('#DCE8F0', 0.06, 0.88));
      mg.rotation.x = Math.PI / 2;
      mg.position.set(0, topY + mR + 0.06, -D / 2 + 0.042);
      group.add(mg);
      break;
    }

    // ============ BẾP & PHÒNG ĂN ============
    case 'kitchen_counter':
      addBox(group, W, H - 0.05, D - 0.04, 0, (H - 0.05) / 2, -0.02, pMat);
      addBox(group, W, 0.05, D, 0, H - 0.025, 0, sMat);
      addBox(group, W - 0.04, 0.09, 0.04, 0, 0.045, D / 2 - 0.06, darkMetal);
      addBox(group, 0.56, 0.025, 0.4, W * 0.18, H + 0.002, 0, chrome);
      addBox(group, 0.48, 0.015, 0.32, W * 0.18, H + 0.012, 0, stdMat('#646D75', 0.25, 0.8));
      addCyl(group, 0.014, 0.014, 0.26, W * 0.18, H + 0.13, -0.22, chrome, 12);
      addBox(group, 0.028, 0.028, 0.18, W * 0.18, H + 0.25, -0.14, chrome);
      break;

    case 'kitchen_stove': {
      const counterH = 0.88;
      addBox(group, W, counterH - 0.05, D, 0, (counterH - 0.05) / 2, 0, pMat);
      addBox(group, W, 0.05, D, 0, counterH - 0.025, 0, sMat);
      addBox(group, W * 0.78, 0.018, D * 0.76, 0, counterH + 0.009, 0, stdMat('#11151B', 0.1, 0.5));
      [-0.18, 0.18].forEach((bx) => addCyl(group, 0.11, 0.11, 0.006, bx, counterH + 0.02, 0, stdMat('#373E47', 0.4, 0.4), 18));
      const hoodY = Math.max(counterH + 0.72, H - 0.45);
      addBox(group, W * 0.92, 0.09, D * 0.82, 0, hoodY, -D * 0.06, chrome);
      addBox(group, W * 0.34, H - hoodY, D * 0.38, 0, hoodY + (H - hoodY) / 2, -D * 0.26, chrome);
      break;
    }

    case 'kitchen_island':
      addBox(group, W - 0.08, H - 0.06, D * 0.76, 0, (H - 0.06) / 2, -D * 0.08, pMat);
      addBox(group, W, 0.06, D, 0, H - 0.03, 0, sMat);
      [-W * 0.24, W * 0.24].forEach((sx) => {
        addCyl(group, 0.16, 0.16, 0.05, sx, H * 0.68, D * 0.34, stdMat('#A98057', 0.6), 16);
        addCyl(group, 0.02, 0.02, H * 0.66, sx, H * 0.33, D * 0.34, darkMetal, 10);
        addCyl(group, 0.16, 0.18, 0.02, sx, 0.01, D * 0.34, darkMetal, 16);
      });
      break;

    case 'kitchen_upper': {
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
      const cols = Math.max(2, Math.round(W / 0.5));
      for (let i = 1; i < cols; i++) addBox(group, 0.012, H - 0.04, 0.016, -W / 2 + i * (W / cols), H / 2, D / 2 + 0.008, sMat);
      addBox(group, W, 0.03, D * 0.9, 0, 0.015, 0, sMat);
      break;
    }

    case 'fridge':
      addBox(group, W, H, D - 0.05, 0, H / 2, -0.025, pMat);
      addBox(group, W / 2 - 0.012, H - 0.04, 0.06, -W / 4, H / 2, D / 2 - 0.02, stdMat(primaryColor, 0.26, 0.68));
      addBox(group, W / 2 - 0.012, H - 0.04, 0.06, W / 4, H / 2, D / 2 - 0.02, stdMat(primaryColor, 0.26, 0.68));
      addBox(group, 0.025, 0.56, 0.03, -0.045, H * 0.56, D / 2 + 0.02, darkMetal);
      addBox(group, 0.025, 0.56, 0.03, 0.045, H * 0.56, D / 2 + 0.02, darkMetal);
      break;

    case 'microwave':
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
      addBox(group, W * 0.65, H * 0.68, 0.02, -W * 0.1, H * 0.5, D / 2 + 0.008, stdMat('#11151B', 0.12, 0.4));
      addBox(group, W * 0.18, H * 0.68, 0.02, W * 0.34, H * 0.5, D / 2 + 0.008, sMat);
      break;

    case 'washing_machine':
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
      addBox(group, W, H * 0.14, 0.02, 0, H * 0.88, D / 2 + 0.006, stdMat('#DDE2E8', 0.4));
      {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(W * 0.3, 0.035, 10, 24), sMat);
        ring.position.set(0, H * 0.42, D / 2 + 0.012);
        group.add(ring);
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.28, W * 0.28, 0.02, 24), stdMat('#2B3644', 0.15, 0.5));
        drum.rotation.x = Math.PI / 2;
        drum.position.set(0, H * 0.42, D / 2 + 0.008);
        group.add(drum);
      }
      break;

    case 'dining_table': {
      const tableD = Math.min(D * 0.68, 0.95);
      addBox(group, W, 0.05, tableD, 0, H - 0.025, 0, pMat);
      [[-W / 2 + 0.12, -tableD / 2 + 0.1], [W / 2 - 0.12, -tableD / 2 + 0.1], [-W / 2 + 0.12, tableD / 2 - 0.1], [W / 2 - 0.12, tableD / 2 - 0.1]]
        .forEach(([lx, lz]) => addBox(group, 0.065, H - 0.05, 0.065, lx, (H - 0.05) / 2, lz, darkMetal));
      [-W * 0.3, 0, W * 0.3].forEach((cx) => {
        buildMiniChair(group, cx, -tableD / 2 - 0.12, 0, sMat, darkMetal);
        buildMiniChair(group, cx, tableD / 2 + 0.12, Math.PI, sMat, darkMetal);
      });
      break;
    }

    case 'dining_chair':
      buildMiniChair(group, 0, 0, 0, sMat, pMat);
      break;

    // ============ PHÒNG TẮM ============
    case 'toilet': {
      const ceramic = stdMat(primaryColor, 0.14, 0.05);
      addBox(group, W, H * 0.92, D * 0.32, 0, H * 0.46, -D / 2 + D * 0.16, ceramic);
      addBox(group, W * 0.88, 0.03, D * 0.28, 0, H * 0.94, -D / 2 + D * 0.16, ceramic);
      addCyl(group, W * 0.44, W * 0.32, H * 0.54, 0, H * 0.27, D * 0.14, ceramic, 20);
      addCyl(group, W * 0.44, W * 0.44, 0.04, 0, H * 0.55, D * 0.14, stdMat('#FFFFFF', 0.2, 0.05), 20);
      addBox(group, 0.09, 0.015, 0.045, 0, H * 0.96, -D / 2 + D * 0.16, chrome);
      break;
    }

    case 'sink_vanity': {
      const cabTop = 0.84;
      addBox(group, W, cabTop - 0.18, D - 0.04, 0, 0.16 + (cabTop - 0.18) / 2, -0.02, sMat);
      addBox(group, W, 0.05, D, 0, cabTop - 0.025, 0, pMat);
      // Recessed ceramic basin + rim
      addBox(group, W * 0.58, 0.095, D * 0.62, 0, cabTop + 0.045, 0.03, stdMat('#FFFFFF', 0.1, 0.05));
      addBox(group, W * 0.48, 0.04, D * 0.48, 0, cabTop + 0.085, 0.03, stdMat('#E4EDF3', 0.08, 0.08), false);
      addGooseneckFaucet(group, 0, cabTop + 0.02, -D * 0.28, 1, 0.22, chrome);
      // Framed mirror with subtle backlight bevel
      addBox(group, W * 0.94, Math.min(0.78, H - cabTop - 0.2), 0.03, 0, H - 0.38, -D / 2 + 0.035, darkMetal);
      addBox(group, W * 0.88, Math.min(0.72, H - cabTop - 0.26), 0.02, 0, H - 0.38, -D / 2 + 0.05, stdMat('#D7E7F2', 0.04, 0.92), false);
      break;
    }

    case 'bathtub':
      addBox(group, W, H, D, 0, H / 2, 0, stdMat(primaryColor, 0.14, 0.04));
      addBox(group, W - 0.2, 0.05, D - 0.2, 0, H - 0.02, 0, stdMat('#B8DCEB', 0.06, 0.24, { transparent: true, opacity: 0.78 }), false);
      addBox(group, 0.16, 0.08, D * 0.56, W / 2 - 0.18, H + 0.02, 0, stdMat('#FFFFFF', 0.4, 0.05));
      addGooseneckFaucet(group, -W / 2 + 0.14, H, 0, 0, 0.26, chrome);
      addBox(group, 0.2, 0.026, 0.032, -W / 2 + 0.23, H + 0.23, 0, chrome);
      break;

    case 'shower_box':
      addBox(group, W, 0.07, D, 0, 0.035, 0, stdMat('#F2F4F5', 0.35, 0.05));
      addBox(group, W, H - 0.07, 0.025, 0, 0.07 + (H - 0.07) / 2, D / 2 - 0.012, glass, false);
      addBox(group, 0.025, H - 0.07, D, -W / 2 + 0.012, 0.07 + (H - 0.07) / 2, 0, glass, false);
      addBox(group, W, 0.035, 0.04, 0, H - 0.015, D / 2 - 0.015, darkMetal);
      addBox(group, 0.04, 0.035, D, -W / 2 + 0.015, H - 0.015, 0, darkMetal);
      addCyl(group, 0.016, 0.016, H * 0.85, 0.1, H * 0.45, -D / 2 + 0.08, chrome, 12);
      addCyl(group, 0.11, 0.11, 0.02, 0.1, H * 0.88, -D / 2 + 0.28, chrome, 18);
      break;

    // ============ LÀM VIỆC ============
    case 'desk': {
      const topY = 0.75;
      addBox(group, W, 0.045, D, 0, topY - 0.022, 0, pMat);
      addBox(group, 0.045, topY - 0.04, D - 0.08, -W / 2 + 0.06, (topY - 0.04) / 2, 0, sMat);
      addBox(group, 0.045, topY - 0.04, D - 0.08, W / 2 - 0.06, (topY - 0.04) / 2, 0, sMat);
      addBox(group, W - 0.12, 0.3, 0.03, 0, topY * 0.6, -D / 2 + 0.08, sMat);
      addBox(group, 0.62, 0.36, 0.028, 0, topY + 0.28, -D * 0.18, darkMetal);
      addBox(group, 0.58, 0.32, 0.01, 0, topY + 0.28, -D * 0.18 + 0.016, stdMat('#1D3557', 0.2, 0.4), false);
      addBox(group, 0.06, 0.12, 0.04, 0, topY + 0.06, -D * 0.2, darkMetal);
      addBox(group, 0.22, 0.015, 0.16, 0, topY + 0.008, -D * 0.2, darkMetal);
      addBox(group, 0.38, 0.014, 0.13, 0, topY + 0.008, D * 0.14, stdMat('#2D333C', 0.6));
      break;
    }

    case 'office_chair':
      addCyl(group, 0.03, 0.03, 0.42, 0, 0.25, 0, chrome, 12);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        addBox(group, 0.035, 0.03, W * 0.46, Math.sin(a) * W * 0.2, 0.06, Math.cos(a) * W * 0.2, darkMetal).rotation.y = a;
        addCyl(group, 0.025, 0.025, 0.05, Math.sin(a) * W * 0.4, 0.025, Math.cos(a) * W * 0.4, darkMetal, 10);
      }
      addBox(group, W * 0.78, 0.075, D * 0.75, 0, 0.48, 0, pMat);
      addBox(group, W * 0.74, H - 0.56, 0.06, 0, 0.56 + (H - 0.56) / 2, -D * 0.32, pMat);
      addBox(group, 0.05, 0.2, 0.28, -W * 0.42, 0.6, 0, sMat);
      addBox(group, 0.05, 0.2, 0.28, W * 0.42, 0.6, 0, sMat);
      break;

    // ============ CẢNH QUAN, HỒ BƠI & XE ============
    case 'plant_monstera':
    case 'plant_tree': {
      const isTree = item.kind === 'plant_tree';
      const potH = H * 0.28;
      const potR = W * 0.34;
      addCyl(group, potR, potR * 0.78, potH, 0, potH / 2, 0, stdMat(secondaryColor, 0.85, 0), 16);
      addCyl(group, potR * 0.92, potR * 0.92, 0.04, 0, potH - 0.01, 0, stdMat('#3E2C1F', 0.95), 14);
      const leafMat1 = stdMat(primaryColor, 0.68, 0);
      const leafMat2 = stdMat('#588B59', 0.7, 0);
      if (isTree) {
        addCyl(group, 0.028, 0.04, H * 0.62, 0, potH + H * 0.26, 0, stdMat('#6B4F35', 0.9), 10);
        [[0, H * 0.76, 0, W * 0.36], [-W * 0.2, H * 0.68, W * 0.14, W * 0.28], [W * 0.2, H * 0.7, -W * 0.12, W * 0.26], [0.06, H * 0.86, 0.08, W * 0.25]]
          .forEach(([fx, fy, fz, fr], i) => {
            const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(fr, 1), i % 2 === 0 ? leafMat1 : leafMat2);
            leaf.position.set(fx, fy, fz);
            leaf.scale.set(1, 0.82, 1);
            leaf.castShadow = true;
            group.add(leaf);
          });
      } else {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          const r = W * 0.28;
          const stem = addCyl(group, 0.01, 0.014, H * 0.45, Math.cos(a) * r * 0.45, potH + H * 0.18, Math.sin(a) * r * 0.45, leafMat1, 8);
          stem.rotation.set(Math.sin(a) * 0.42, 0, -Math.cos(a) * 0.42);
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(W * 0.18, 10, 8), i % 2 === 0 ? leafMat1 : leafMat2);
          leaf.scale.set(1.15, 0.22, 0.85);
          leaf.position.set(Math.cos(a) * r * 0.85, potH + H * 0.4 + (i % 3) * 0.09, Math.sin(a) * r * 0.85);
          leaf.rotation.y = -a;
          leaf.castShadow = true;
          group.add(leaf);
        }
      }
      break;
    }

    case 'outdoor_tree': {
      const barkMat = stdMat(secondaryColor, 0.94, 0);
      addCyl(group, 0.11, 0.22, H * 0.48, 0, H * 0.24, 0, barkMat, 12);
      // 3 flared roots
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        const root = addCyl(group, 0.05, 0.09, 0.52, Math.cos(a) * 0.18, 0.12, Math.sin(a) * 0.18, barkMat, 8);
        root.rotation.set(Math.sin(a) * 0.65, 0, -Math.cos(a) * 0.65);
      }
      // 4 angled limbs branching outward
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.3;
        const limb = addCyl(group, 0.045, 0.085, H * 0.32, Math.cos(a) * 0.34, H * 0.52, Math.sin(a) * 0.34, barkMat, 8);
        limb.rotation.set(Math.sin(a) * 0.58, 0, -Math.cos(a) * 0.58);
      }
      const c1 = stdMat(primaryColor, 0.84, 0);
      const c2 = stdMat('#3D6D3B', 0.86, 0);
      const c3 = stdMat('#588B4E', 0.82, 0);
      [
        [0, H * 0.72, 0, W * 0.38, c1],
        [-W * 0.26, H * 0.6, W * 0.16, W * 0.29, c2],
        [W * 0.25, H * 0.62, -W * 0.15, W * 0.28, c3],
        [0.06, H * 0.84, 0.1, W * 0.27, c3],
        [-0.18, H * 0.74, -0.22, W * 0.26, c2],
        [0.16, H * 0.68, 0.24, W * 0.24, c1],
      ].forEach(([lx, ly, lz, lr, mat]) => {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(lr as number, 1), mat as THREE.Material);
        m.position.set(lx as number, ly as number, lz as number);
        m.scale.set(1.12, 0.76, 1.04);
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
      });
      break;
    }

    case 'hedge_bush':
      addBox(group, W, H * 0.32, D, 0, H * 0.16, 0, sMat);
      for (let i = 0; i < 6; i++) {
        const bx = -W * 0.4 + (i / 5) * (W * 0.8);
        const by = H * 0.56 + (i % 2) * 0.06;
        const mat = i % 2 === 0 ? stdMat(primaryColor, 0.88) : stdMat('#457541', 0.86);
        const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(D * 0.44, 1), mat);
        bush.position.set(bx, by, (i % 2 === 0 ? 1 : -1) * D * 0.06);
        bush.scale.set(1.08, 0.82, 0.94);
        bush.castShadow = true;
        bush.receiveShadow = true;
        group.add(bush);
      }
      break;

    case 'garden_rock':
      [[0, 0.28, 0, W * 0.35], [-W * 0.25, 0.18, D * 0.2, W * 0.22], [W * 0.26, 0.15, -D * 0.14, W * 0.2]].forEach(([rx, ry, rz, rr]) => {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 1), stdMat(primaryColor, 0.94));
        rock.position.set(rx, ry, rz);
        rock.scale.set(1.2, 0.65, 0.92);
        rock.castShadow = true;
        group.add(rock);
      });
      addCyl(group, 0.12, 0.16, 0.2, -W * 0.32, 0.1, -D * 0.22, stdMat(secondaryColor, 0.82), 10);
      break;

    case 'garden_lamp':
      addCyl(group, 0.08, 0.1, H * 0.08, 0, H * 0.04, 0, sMat, 14);
      addCyl(group, 0.04, 0.05, H * 0.68, 0, H * 0.4, 0, sMat, 12);
      addCyl(group, 0.075, 0.075, H * 0.18, 0, H * 0.82, 0, warmBulb, 14);
      addCyl(group, 0.12, 0.09, 0.04, 0, H * 0.94, 0, sMat, 16);
      break;

    case 'patio_set':
      addCyl(group, 0.48, 0.48, 0.05, 0, 0.74, 0, pMat, 22);
      addCyl(group, 0.04, 0.04, 0.74, 0, 0.37, 0, darkMetal, 12);
      addCyl(group, 0.026, 0.026, H, 0, H / 2, 0, darkMetal, 10);
      addCyl(group, 0.06, W * 0.56, 0.34, 0, H - 0.18, 0, stdMat(secondaryColor, 0.82), 10);
      [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((a) => {
        buildMiniChair(group, Math.sin(a) * 0.76, Math.cos(a) * 0.76, a + Math.PI, pMat, darkMetal);
      });
      break;

    case 'swing_bench':
      [[-W / 2 + 0.08, -D / 2 + 0.08], [W / 2 - 0.08, -D / 2 + 0.08], [-W / 2 + 0.08, D / 2 - 0.08], [W / 2 - 0.08, D / 2 - 0.08]]
        .forEach(([px, pz]) => addCyl(group, 0.03, 0.035, H * 0.9, px, H * 0.45, pz, pMat, 10));
      addBox(group, W, 0.06, 0.06, 0, H * 0.88, 0, pMat);
      addBox(group, W * 0.98, 0.06, D * 0.98, 0, H * 0.94, 0, sMat);
      addBox(group, W * 0.72, 0.08, D * 0.48, 0, 0.48, 0, sMat);
      addBox(group, W * 0.72, 0.42, 0.07, 0, 0.72, -D * 0.22, sMat);
      [-W * 0.34, W * 0.34].forEach((cx) => addCyl(group, 0.012, 0.012, H * 0.42, cx, H * 0.68, 0, chrome, 8));
      break;

    case 'bbq_grill':
      addBox(group, W * 0.56, 0.42, D * 0.86, -W * 0.05, H * 0.68, 0, pMat);
      addCyl(group, D * 0.42, D * 0.42, W * 0.54, -W * 0.05, H * 0.88, 0, pMat, 16).rotation.z = Math.PI / 2;
      addBox(group, W * 0.32, 0.04, D * 0.74, W * 0.34, H * 0.68, 0, sMat);
      [[-W * 0.3, -D * 0.36], [W * 0.2, -D * 0.36], [-W * 0.3, D * 0.36], [W * 0.2, D * 0.36]]
        .forEach(([lx, lz]) => addCyl(group, 0.025, 0.02, H * 0.5, lx, H * 0.25, lz, pMat, 8));
      break;

    case 'gazebo':
      [[-W / 2 + 0.14, -D / 2 + 0.14], [W / 2 - 0.14, -D / 2 + 0.14], [-W / 2 + 0.14, D / 2 - 0.14], [W / 2 - 0.14, D / 2 - 0.14]]
        .forEach(([px, pz]) => addBox(group, 0.16, H * 0.72, 0.16, px, H * 0.36, pz, pMat));
      addBox(group, W, 0.14, D, 0, 0.07, 0, stdMat('#D8D4CC', 0.82));
      {
        const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(W, D) * 0.78, H * 0.34, 4), sMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(0, H * 0.86, 0);
        roof.castShadow = true;
        group.add(roof);
      }
      break;

    case 'pool_rect':
      addBox(group, W, 0.22, D, 0, 0.11, 0, sMat);
      addBox(group, W - 0.42, 0.16, D - 0.42, 0, 0.14, 0, stdMat(primaryColor, 0.08, 0.22, { transparent: true, opacity: 0.86 }), false);
      // Pool stainless ladder
      addCyl(group, 0.02, 0.02, 0.55, W / 2 - 0.22, 0.38, -0.25, chrome, 10);
      addCyl(group, 0.02, 0.02, 0.55, W / 2 - 0.22, 0.38, 0.25, chrome, 10);
      break;

    case 'koi_pond':
      addCyl(group, W * 0.48, W * 0.5, 0.16, 0, 0.08, 0, sMat, 24).scale.set(1, 1, D / W);
      addCyl(group, W * 0.4, W * 0.4, 0.12, 0, 0.12, 0, stdMat(primaryColor, 0.12, 0.2), 24).scale.set(1, 1, D / W);
      // 3 Koi fish accents
      [['#F97316', -0.25, 0.1], ['#FFFFFF', 0.2, -0.2], ['#EF4444', 0.05, 0.25]].forEach(([c, kx, kz]) => {
        const fish = addBox(group, 0.18, 0.03, 0.06, kx as number, 0.19, kz as number, stdMat(c as string, 0.4), false);
        fish.rotation.y = (kx as number) * 2;
      });
      break;

    case 'car_sedan':
    case 'car_suv': {
      const isSuv = item.kind === 'car_suv';
      const bodyPaint = new THREE.MeshPhysicalMaterial({
        color: primaryColor,
        roughness: 0.2,
        metalness: 0.68,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
      });
      const cabinGlass = new THREE.MeshPhysicalMaterial({
        color: '#182433',
        roughness: 0.06,
        metalness: 0.3,
        clearcoat: 1,
      });
      const wheelR = isSuv ? 0.37 : 0.33;
      const hw = W * 0.5;
      const hd = D * 0.5;
      const chassisBot = wheelR * 0.78;
      const beltY = isSuv ? wheelR + 0.58 : wheelR + 0.46;
      const roofY = isSuv ? beltY + 0.64 : beltY + 0.5;

      // Sculpted side profile extruded along X, then rotated so +Z is front
      const prof = new THREE.Shape();
      prof.moveTo(-hd + 0.1, chassisBot);
      prof.lineTo(hd - 0.12, chassisBot);
      prof.quadraticCurveTo(hd + 0.04, chassisBot + 0.16, hd - 0.02, beltY - 0.14);
      prof.lineTo(hd - 0.14, beltY - 0.04);
      prof.lineTo(hd * 0.36, beltY + 0.02); // sculpted hood slope
      if (isSuv) {
        prof.lineTo(hd * 0.14, roofY);
        prof.lineTo(-hd * 0.78, roofY);
        prof.lineTo(-hd * 0.96, beltY + 0.06);
      } else {
        prof.lineTo(hd * 0.08, roofY);
        prof.lineTo(-hd * 0.42, roofY);
        prof.lineTo(-hd * 0.68, beltY + 0.05);
        prof.lineTo(-hd * 0.96, beltY + 0.02);
      }
      prof.lineTo(-hd, chassisBot + 0.14);
      prof.closePath();

      const bodyGeo = new THREE.ExtrudeGeometry(prof, {
        depth: W - 0.14,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.04,
        bevelSegments: 2,
      });
      bodyGeo.translate(0, 0, -(W - 0.14) / 2);
      bodyGeo.rotateY(-Math.PI / 2);
      const bodyMesh = new THREE.Mesh(bodyGeo, bodyPaint);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      group.add(bodyMesh);

      // Flush side & windshield cabin glazing
      const glassLen = isSuv ? D * 0.56 : D * 0.4;
      const glassZ = isSuv ? -D * 0.11 : -D * 0.07;
      addBox(group, W - 0.08, roofY - beltY - 0.12, glassLen, 0, (beltY + roofY) * 0.5 - 0.02, glassZ, cabinGlass, false);
      // Angled front & rear glass
      const fGlass = addBox(group, W - 0.16, 0.04, (roofY - beltY) * 1.15, 0, (beltY + roofY) * 0.5, isSuv ? hd * 0.24 : hd * 0.22, cabinGlass, false);
      fGlass.rotation.x = isSuv ? 0.65 : 0.52;

      // Side wing mirrors
      [-hw - 0.04, hw + 0.04].forEach((mx) => {
        addBox(group, 0.14, 0.09, 0.12, mx, beltY + 0.06, hd * 0.28, bodyPaint);
      });

      // Front chrome grille, bumper intake & license plate (+Z is front)
      addBox(group, W * 0.52, 0.16, 0.06, 0, chassisBot + 0.34, hd + 0.01, darkMetal);
      addBox(group, W * 0.48, 0.025, 0.07, 0, chassisBot + 0.39, hd + 0.01, chrome);
      addBox(group, W * 0.64, 0.1, 0.07, 0, chassisBot + 0.14, hd + 0.01, darkMetal);
      addBox(group, 0.46, 0.12, 0.02, 0, chassisBot + 0.24, hd + 0.035, stdMat('#F4F6F8', 0.4));

      // LED headlights
      const headMat = new THREE.MeshStandardMaterial({ color: '#FFFBEB', emissive: '#FFE89E', emissiveIntensity: isNight ? 2.6 : 0.45 });
      addBox(group, 0.36, 0.1, 0.06, -hw * 0.68, chassisBot + 0.42, hd - 0.02, headMat);
      addBox(group, 0.36, 0.1, 0.06, hw * 0.68, chassisBot + 0.42, hd - 0.02, headMat);

      // Taillights
      const tailMat = stdMat('#DC2626', 0.25, 0.2, { emissive: '#B91C1C', emissiveIntensity: isNight ? 1.8 : 0.25 });
      addBox(group, 0.42, 0.1, 0.05, -hw * 0.62, beltY - 0.1, -hd - 0.01, tailMat);
      addBox(group, 0.42, 0.1, 0.05, hw * 0.62, beltY - 0.1, -hd - 0.01, tailMat);

      // Roof rails on SUV
      if (isSuv) {
        [-hw * 0.68, hw * 0.68].forEach((rx) => {
          addBox(group, 0.05, 0.05, D * 0.56, rx, roofY + 0.05, -D * 0.12, chrome);
        });
      }

      // 4 alloy spoke wheels
      addWheel(group, -hw + 0.08, wheelR, D * 0.31, wheelR, 0.23, tireMat, chrome);
      addWheel(group, hw - 0.08, wheelR, D * 0.31, wheelR, 0.23, tireMat, chrome);
      addWheel(group, -hw + 0.08, wheelR, -D * 0.3, wheelR, 0.23, tireMat, chrome);
      addWheel(group, hw - 0.08, wheelR, -D * 0.3, wheelR, 0.23, tireMat, chrome);
      break;
    }

    case 'motorbike': {
      addWheel(group, 0, 0.26, D * 0.35, 0.26, 0.1, tireMat, chrome);
      addWheel(group, 0, 0.26, -D * 0.34, 0.26, 0.1, tireMat, chrome);
      const scooterMat = new THREE.MeshPhysicalMaterial({ color: primaryColor, roughness: 0.22, metalness: 0.45, clearcoat: 0.75 });
      addBox(group, W * 0.5, 0.36, D * 0.64, 0, 0.54, -0.05, scooterMat);
      addBox(group, W * 0.44, 0.12, D * 0.42, 0, 0.78, -D * 0.12, sMat);
      addBox(group, W * 0.36, 0.58, 0.2, 0, 0.68, D * 0.24, scooterMat);
      addBox(group, 0.18, 0.1, 0.08, 0, 0.92, D * 0.33, new THREE.MeshStandardMaterial({ color: '#FFF7D6', emissive: '#FFE499', emissiveIntensity: isNight ? 2.0 : 0.3 }));
      addCyl(group, 0.02, 0.02, W * 0.88, 0, 1.0, D * 0.22, chrome, 10).rotation.z = Math.PI / 2;
      [-W * 0.36, W * 0.36].forEach((mx) => addCyl(group, 0.01, 0.01, 0.18, mx, 1.1, D * 0.22, chrome, 8));
      addCyl(group, 0.032, 0.04, 0.48, 0.18, 0.34, -D * 0.22, darkMetal, 10).rotation.x = Math.PI / 2 - 0.15;
      break;
    }

    case 'bicycle':
      addWheel(group, 0, 0.34, D * 0.34, 0.34, 0.045, tireMat, chrome);
      addWheel(group, 0, 0.34, -D * 0.34, 0.34, 0.045, tireMat, chrome);
      addBox(group, 0.04, 0.04, D * 0.55, 0, 0.62, 0, pMat);
      addCyl(group, 0.02, 0.02, 0.58, 0, 0.62, -D * 0.1, sMat, 8);
      addBox(group, 0.14, 0.05, 0.24, 0, 0.92, -D * 0.12, sMat);
      addCyl(group, 0.016, 0.016, W * 0.92, 0, 0.94, D * 0.26, sMat, 8).rotation.z = Math.PI / 2;
      break;

    default:
      addBox(group, W, H, D, 0, H / 2, 0, pMat);
  }

  return group;
}
