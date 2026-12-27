import * as THREE from 'three';
import { EnvironmentOptions, FloorPlan, LightingPreset } from '../types/plan';
import { computePlanBounds } from '../utils/geometry';
import { TextureLibrary } from './textures';

export interface SurroundingsHandle {
  group: THREE.Group;
  update: (timeSec: number, dtSec: number) => void;
}

/**
 * Creates a smooth procedural sky dome gradient matching day/sunset/night lighting,
 * complete with subtle horizon haze and visible sun/moon disc.
 */
function buildSkyDome(lighting: LightingPreset): THREE.Group {
  const skyGroup = new THREE.Group();
  const colors =
    lighting === 'sunset'
      ? { top: '#3B5482', mid: '#D47F6A', horizon: '#F5CCA2', sun: '#FFD99E', sunPos: new THREE.Vector3(-85, 26, -60) }
      : lighting === 'night'
      ? { top: '#0B1220', mid: '#172338', horizon: '#24344D', sun: '#DDE8FF', sunPos: new THREE.Vector3(60, 58, -75) }
      : { top: '#4B8ED4', mid: '#9CC5EC', horizon: '#DCEAF7', sun: '#FFF7DB', sunPos: new THREE.Vector3(70, 66, 55) };

  const skyGeo = new THREE.SphereGeometry(165, 32, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(colors.top) },
      midColor: { value: new THREE.Color(colors.mid) },
      bottomColor: { value: new THREE.Color(colors.horizon) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        float t1 = smoothstep(-0.05, 0.25, h);
        float t2 = smoothstep(0.2, 0.85, h);
        vec3 col = mix(bottomColor, midColor, t1);
        col = mix(col, topColor, t2);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  skyGroup.add(new THREE.Mesh(skyGeo, skyMat));

  // Visible Sun / Moon disc
  const disc = new THREE.Mesh(
    new THREE.SphereGeometry(lighting === 'night' ? 3.2 : 4.6, 20, 14),
    new THREE.MeshBasicMaterial({ color: colors.sun, fog: false })
  );
  disc.position.copy(colors.sunPos);
  skyGroup.add(disc);

  // Soft distant clouds during day/sunset
  if (lighting !== 'night') {
    const cloudMat = new THREE.MeshBasicMaterial({
      color: lighting === 'sunset' ? '#FFE2CC' : '#FFFFFF',
      transparent: true,
      opacity: 0.72,
      fog: false,
    });
    const cloudPositions: Array<[number, number, number, number]> = [
      [-45, 42, -75, 1.3],
      [15, 46, -85, 1.6],
      [62, 38, -68, 1.2],
      [-70, 36, 42, 1.1],
      [58, 44, 52, 1.25],
    ];
    cloudPositions.forEach(([cx, cy, cz, sc]) => {
      const cg = new THREE.Group();
      cg.position.set(cx, cy, cz);
      cg.scale.setScalar(sc);
      [[0, 0, 0, 5.2], [4.5, -0.8, 0.5, 4.1], [-4.8, -0.6, -0.4, 4.3], [1.8, 1.6, 0.2, 3.6]].forEach(([x, y, z, r]) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), cloudMat);
        puff.scale.set(1.5, 0.52, 0.9);
        puff.position.set(x, y, z);
        cg.add(puff);
      });
      skyGroup.add(cg);
    });
  }

  return skyGroup;
}

/**
 * Multi-branched organic tree builder (trunk + angled limbs + varied foliage clusters).
 */
function buildOrganicTree(
  scale: number,
  isNight: boolean,
  variant: number
): THREE.Group {
  const tr = new THREE.Group();
  tr.scale.setScalar(scale);

  const barkMat = new THREE.MeshStandardMaterial({ color: variant % 2 === 0 ? '#5D432E' : '#4E3928', roughness: 0.94 });
  const leafPalette = isNight
    ? ['#1F3628', '#253E2F', '#2C4736']
    : ['#3E6E3B', '#4E8245', '#5D924E', '#3A6337'];

  // Slightly tapered trunk
  const trunkH = 2.6 + (variant % 3) * 0.4;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.24, trunkH, 9), barkMat);
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tr.add(trunk);

  // 3 diverging angled limbs
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + variant * 0.8;
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.085, 1.25, 7), barkMat);
    limb.position.set(Math.cos(a) * 0.34, trunkH * 0.86, Math.sin(a) * 0.34);
    limb.rotation.set(Math.sin(a) * 0.52, 0, -Math.cos(a) * 0.52);
    limb.castShadow = true;
    tr.add(limb);
  }

  // Layered organic foliage clusters
  const clusters: Array<[number, number, number, number]> = [
    [0, trunkH + 0.95, 0, 1.32],
    [-0.95, trunkH + 0.45, 0.55, 1.05],
    [0.95, trunkH + 0.52, -0.45, 0.98],
    [0.25, trunkH + 0.55, 0.95, 0.92],
    [-0.35, trunkH + 0.62, -0.92, 0.88],
    [0.15, trunkH + 1.55, -0.15, 0.85],
  ];
  clusters.forEach(([x, y, z, r], idx) => {
    const mat = new THREE.MeshStandardMaterial({
      color: leafPalette[(idx + variant) % leafPalette.length],
      roughness: 0.82,
    });
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat);
    puff.position.set(x, y, z);
    puff.scale.set(1.08, 0.78, 1.02);
    puff.castShadow = true;
    puff.receiveShadow = true;
    tr.add(puff);
  });

  return tr;
}

/**
 * Smooth heightfield displaced mountain ridge mesh fading naturally into horizon fog.
 */
function buildMountainRidge(cx: number, cz: number, width: number, depth: number, height: number, seed: number, color: string, snowCap: boolean): THREE.Mesh {
  const segX = 42;
  const segZ = 18;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const baseC = new THREE.Color(color);
  const peakC = new THREE.Color(snowCap ? '#C7D3DF' : '#6A836B');
  const tmpC = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / (width * 0.5);
    const nz = z / (depth * 0.5);
    const envelope = Math.max(0, 1 - nx * nx * 0.82) * Math.max(0, 1 - nz * nz);
    const ridge =
      Math.sin(x * 0.065 + seed) * 0.42 +
      Math.cos(x * 0.14 - seed * 1.7) * 0.25 +
      Math.sin((x + z) * 0.09 + seed * 0.5) * 0.2 +
      0.55;
    const h = Math.max(0, envelope * Math.max(0, ridge) * height);
    pos.setY(i, h - 0.6);

    const blend = Math.min(1, Math.max(0, (h / height - 0.48) * 1.8));
    tmpC.copy(baseC).lerp(peakC, blend);
    colors[i * 3] = tmpC.r;
    colors[i * 3 + 1] = tmpC.g;
    colors[i * 3 + 2] = tmpC.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.02 })
  );
  mesh.position.set(cx, 0, cz);
  return mesh;
}

/**
 * Sleek sculpted sedan car using ExtrudeGeometry side profile + wheel arches + spoke rims.
 */
function buildSculptedCar(color: string, isNight: boolean): THREE.Group {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.2, metalness: 0.65 });
  const glassM = new THREE.MeshStandardMaterial({ color: '#1B2838', roughness: 0.06, metalness: 0.85 });
  const trimM = new THREE.MeshStandardMaterial({ color: '#22272F', roughness: 0.62, metalness: 0.2 });
  const tireM = new THREE.MeshStandardMaterial({ color: '#1A1E22', roughness: 0.92 });
  const rimM = new THREE.MeshStandardMaterial({ color: '#D4D9DF', roughness: 0.2, metalness: 0.9 });

  // Side profile silhouette extruded along width (X)
  const prof = new THREE.Shape();
  prof.moveTo(-2.15, 0.28);
  prof.lineTo(2.1, 0.28);
  prof.quadraticCurveTo(2.26, 0.34, 2.22, 0.64);
  prof.quadraticCurveTo(1.9, 0.82, 1.05, 0.88);
  prof.lineTo(0.42, 1.38);
  prof.quadraticCurveTo(-0.35, 1.46, -1.08, 1.34);
  prof.lineTo(-1.55, 0.92);
  prof.lineTo(-2.12, 0.84);
  prof.quadraticCurveTo(-2.22, 0.6, -2.15, 0.28);

  const bodyGeo = new THREE.ExtrudeGeometry(prof, {
    depth: 1.72,
    bevelEnabled: true,
    bevelSize: 0.07,
    bevelThickness: 0.08,
    bevelSegments: 2,
  });
  bodyGeo.center();
  bodyGeo.rotateY(-Math.PI / 2); // length runs along Z (+Z front)
  const body = new THREE.Mesh(bodyGeo, paint);
  body.position.y = 0.84;
  body.castShadow = true;
  car.add(body);

  // Sloping cabin greenhouse glass
  const winBox = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.38, 2.02), glassM);
  winBox.position.set(0, 1.14, -0.22);
  car.add(winBox);

  // Front grille & glowing headlights (+Z)
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.08), trimM);
  grille.position.set(0, 0.56, 2.24);
  car.add(grille);

  const headMat = new THREE.MeshStandardMaterial({
    color: '#FFF9DF',
    emissive: '#FFE89E',
    emissiveIntensity: isNight ? 2.8 : 0.4,
  });
  [-0.64, 0.64].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.08), headMat);
    hl.position.set(hx, 0.66, 2.21);
    car.add(hl);
  });

  const tailMat = new THREE.MeshStandardMaterial({
    color: '#DC2626',
    emissive: '#DC2626',
    emissiveIntensity: isNight ? 2.1 : 0.25,
  });
  [-0.66, 0.66].forEach((tx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.06), tailMat);
    tl.position.set(tx, 0.72, -2.2);
    car.add(tl);
  });

  // Side wing mirrors
  [-0.96, 0.96].forEach((mx) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.12), paint);
    m.position.set(mx, 0.96, 0.52);
    car.add(m);
  });

  // 4 alloy wheels
  [[-0.86, 1.32], [0.86, 1.32], [-0.86, -1.32], [0.86, -1.32]].forEach(([wx, wz]) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 18), tireM);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, 0.33, wz);
    tire.castShadow = true;
    car.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.24, 10), rimM);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, 0.33, wz);
    car.add(rim);
  });

  return car;
}

export function buildSurroundings(
  plan: FloorPlan,
  texLib: TextureLibrary,
  lighting: LightingPreset,
  options: EnvironmentOptions
): SurroundingsHandle {
  const group = new THREE.Group();
  const isNight = lighting === 'night';
  const b = computePlanBounds(plan);

  const roadZ = b.maxY + 7.4;
  const riverZ = b.minY - 22;

  // 0. Always mount procedural Sky Dome & Sun/Moon for atmospheric depth
  group.add(buildSkyDome(lighting));

  // 1. Yard apron & curb around plot
  const yardMat = new THREE.MeshStandardMaterial({ color: isNight ? '#35404E' : '#CECAC1', roughness: 0.88 });
  const yard = new THREE.Mesh(new THREE.BoxGeometry(b.width + 6.5, 0.06, b.height + 6.5), yardMat);
  yard.position.set(b.cx, -0.055, b.cy);
  yard.receiveShadow = true;
  group.add(yard);

  // 2. Asphalt Street, Crosswalk, Sidewalks & Streetlamps
  const roadLen = 170;
  const roadW = 7.8;
  const roadMat = new THREE.MeshStandardMaterial({
    map: texLib.getAsphaltTexture(22, 1),
    roughness: 0.84,
    metalness: 0.04,
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(roadLen, roadW), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(b.cx, -0.015, roadZ);
  road.receiveShadow = true;
  group.add(road);

  // Crosswalk stripes near plot entrance
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#E8ECF0', roughness: 0.8 });
  for (let i = -3; i <= 3; i++) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.45), stripeMat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(b.cx + b.width / 2 + 3.2, -0.008, roadZ + i * 0.92);
    group.add(stripe);
  }

  const sidewalkMat = new THREE.MeshStandardMaterial({ color: isNight ? '#444E5C' : '#D9D6CE', roughness: 0.88 });
  const curbMat = new THREE.MeshStandardMaterial({ color: isNight ? '#2F3640' : '#B5B1A8', roughness: 0.82 });
  [-roadW / 2 - 1.25, roadW / 2 + 1.25].forEach((offZ) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(roadLen, 0.16, 2.3), sidewalkMat);
    sw.position.set(b.cx, 0.025, roadZ + offZ);
    sw.receiveShadow = true;
    group.add(sw);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(roadLen, 0.18, 0.2), curbMat);
    curb.position.set(b.cx, 0.03, roadZ + (offZ < 0 ? offZ + 1.15 : offZ - 1.15));
    group.add(curb);
  });

  // Streetlamps
  const poleMat = new THREE.MeshStandardMaterial({ color: '#282E36', roughness: 0.36, metalness: 0.8 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: isNight ? '#FFE6B3' : '#F4F6F8',
    emissive: isNight ? '#FFB652' : '#000000',
    emissiveIntensity: isNight ? 2.4 : 0,
  });
  for (let x = b.cx - 48; x <= b.cx + 48; x += 14) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 5.4, 10), poleMat);
    pole.position.set(x, 2.7, roadZ - roadW / 2 - 0.55);
    pole.castShadow = true;
    group.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.35), poleMat);
    arm.position.set(x, 5.32, roadZ - roadW / 2 + 0.08);
    group.add(arm);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.48), bulbMat);
    lamp.position.set(x, 5.25, roadZ - roadW / 2 + 0.65);
    group.add(lamp);
  }

  // 3. Detailed Neighboring Townhouses & Villas
  if (options.showHouses) {
    const palettes = [
      { wall: '#EDEAE2', accent: '#626B78', roof: '#7A4236', gate: '#373E47' },
      { wall: '#E4DDD2', accent: '#755B46', roof: '#465461', gate: '#6A4C35' },
      { wall: '#DCE3E5', accent: '#3D4854', roof: '#3A4652', gate: '#2C333C' },
      { wall: '#EFECE5', accent: '#56615A', roof: '#8B4D38', gate: '#474F4B' },
    ];
    const windowMat = new THREE.MeshStandardMaterial({
      color: isNight ? '#FFD894' : '#7AA5C2',
      emissive: isNight ? '#F4A950' : '#000000',
      emissiveIntensity: isNight ? 1.1 : 0,
      roughness: 0.14,
      metalness: 0.55,
    });
    const frameM = new THREE.MeshStandardMaterial({ color: '#2B313A', roughness: 0.42, metalness: 0.5 });
    const glassRailM = new THREE.MeshStandardMaterial({
      color: '#B8DCF0',
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    const addNeighborHouse = (hx: number, hz: number, hw: number, hd: number, hh: number, idx: number, faceNorth: boolean) => {
      const pal = palettes[idx % palettes.length];
      const hg = new THREE.Group();
      hg.position.set(hx, 0, hz);
      if (faceNorth) hg.rotation.y = Math.PI;

      // Ground plinth
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.3, 0.35, hd + 0.3), new THREE.MeshStandardMaterial({ color: '#9CA0A6', roughness: 0.86 }));
      plinth.position.y = 0.17;
      hg.add(plinth);

      // Main walls with textured plaster
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(hw, hh, hd),
        new THREE.MeshStandardMaterial({ color: pal.wall, roughness: 0.9 })
      );
      body.position.set(0, hh / 2 + 0.2, 0);
      body.castShadow = true;
      body.receiveShadow = true;
      hg.add(body);

      // Wood accent vertical feature strip on facade
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(hw * 0.22, hh - 0.2, 0.16),
        new THREE.MeshStandardMaterial({ color: pal.accent, roughness: 0.7 })
      );
      strip.position.set(-hw * 0.32, hh / 2 + 0.2, hd / 2 + 0.04);
      hg.add(strip);

      // Pitched tiled roof with overhanging eaves (modern Vietnamese villa/townhouse look)
      const roofTex = texLib.getRoofTileTexture(pal.roof, 4, 3);
      const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.74 });
      if (idx % 3 !== 0) {
        const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(hw, hd) * 0.82, 2.55, 4), roofMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(0, hh + 1.42, 0);
        roof.castShadow = true;
        hg.add(roof);
        const eave = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.9, 0.22, hd + 0.9), new THREE.MeshStandardMaterial({ color: '#39404A', roughness: 0.7 }));
        eave.position.set(0, hh + 0.26, 0);
        hg.add(eave);
      } else {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.65, 0.42, hd + 0.65), new THREE.MeshStandardMaterial({ color: pal.accent, roughness: 0.72 }));
        cap.position.set(0, hh + 0.38, 0);
        hg.add(cap);
        // Rooftop stainless water tank accent for realism
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.1, 14), new THREE.MeshStandardMaterial({ color: '#CBD3DC', roughness: 0.22, metalness: 0.85 }));
        tank.position.set(hw * 0.2, hh + 1.15, -hd * 0.22);
        hg.add(tank);
      }

      // Detailed framed windows & balconies with glass railings
      const floors = Math.max(1, Math.round(hh / 3.4));
      for (let f = 0; f < floors; f++) {
        const wy = 1.75 + f * 3.15;
        [-hw * 0.24, hw * 0.22].forEach((wx) => {
          const fw = hw * 0.26;
          const fh = f === 0 && wx > 0 ? 2.15 : 1.42;
          const frame = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.14, fh + 0.14, 0.1), frameM);
          frame.position.set(wx, f === 0 && wx > 0 ? 1.28 : wy, hd / 2 + 0.02);
          hg.add(frame);
          const win = new THREE.Mesh(
            new THREE.BoxGeometry(fw, fh, 0.12),
            f === 0 && wx > 0 ? new THREE.MeshStandardMaterial({ color: pal.gate, roughness: 0.52 }) : windowMat
          );
          win.position.set(wx, f === 0 && wx > 0 ? 1.28 : wy, hd / 2 + 0.02);
          hg.add(win);
        });
        if (f >= 1) {
          const bal = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.78, 0.14, 1.05), new THREE.MeshStandardMaterial({ color: '#E2E0DA', roughness: 0.72 }));
          bal.position.set(0, wy - 0.88, hd / 2 + 0.5);
          hg.add(bal);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.78, 0.82, 0.04), glassRailM);
          rail.position.set(0, wy - 0.42, hd / 2 + 0.98);
          hg.add(rail);
          const topBar = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.78, 0.05, 0.06), frameM);
          topBar.position.set(0, wy - 0.02, hd / 2 + 0.98);
          hg.add(topBar);
        }
      }

      // Low front yard fence & gate
      const fz = hd / 2 + 2.1;
      const wallL = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.42, 1.45, 0.18), new THREE.MeshStandardMaterial({ color: pal.wall, roughness: 0.9 }));
      wallL.position.set(-hw * 0.28, 0.72, fz);
      const gate = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.34, 1.5, 0.08), new THREE.MeshStandardMaterial({ color: pal.gate, roughness: 0.55, metalness: 0.35 }));
      gate.position.set(hw * 0.2, 0.75, fz);
      hg.add(wallL, gate);

      group.add(hg);
    };

    const sideOffset = b.width / 2 + 10.5;
    addNeighborHouse(b.cx - sideOffset, b.cy, 7.8, 10.6, 6.8, 0, false);
    addNeighborHouse(b.cx - sideOffset - 10.8, b.cy + 0.6, 7.2, 10.2, 9.6, 1, false);
    addNeighborHouse(b.cx + sideOffset, b.cy - 0.4, 7.4, 10.2, 6.9, 2, false);
    addNeighborHouse(b.cx + sideOffset + 10.4, b.cy + 0.5, 7.6, 11.0, 9.4, 3, false);

    const acrossZ = roadZ + roadW / 2 + 10.6;
    [-23, -11.5, 0, 11.5, 23].forEach((dx, i) => {
      addNeighborHouse(b.cx + dx, acrossZ, 7.6 + (i % 2) * 1.1, 10.2, 6.5 + (i % 3) * 2.8, i + 1, true);
    });
  }

  // 4. Shimmering River, Wooden Footbridge, Embankments & Sculpted Mountain Ridges
  const waterTex = texLib.getWaterTexture();
  if (options.showRiverAndMountains) {
    const riverMat = new THREE.MeshPhysicalMaterial({
      map: waterTex,
      color: isNight ? '#16354C' : '#3C9DC4',
      roughness: 0.12,
      metalness: 0.32,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });
    const river = new THREE.Mesh(new THREE.PlaneGeometry(220, 20), riverMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(b.cx, -0.01, riverZ);
    group.add(river);

    // Stone river embankments
    const bankMat = new THREE.MeshStandardMaterial({ color: isNight ? '#3A414A' : '#B5AFA2', roughness: 0.94 });
    [-10.4, 10.4].forEach((bz) => {
      const bank = new THREE.Mesh(new THREE.BoxGeometry(220, 0.55, 1.8), bankMat);
      bank.position.set(b.cx, 0.12, riverZ + bz);
      bank.receiveShadow = true;
      group.add(bank);
    });

    // Charming wooden pedestrian bridge crossing the river
    const bridgeG = new THREE.Group();
    bridgeG.position.set(b.cx - 8, 0.35, riverZ);
    const woodDeckM = new THREE.MeshStandardMaterial({ color: '#7D5A3D', roughness: 0.78 });
    const bridgeRailM = new THREE.MeshStandardMaterial({ color: '#4A3728', roughness: 0.72 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 22), woodDeckM);
    deck.position.y = 0.7;
    deck.castShadow = true;
    bridgeG.add(deck);
    [-1.48, 1.48].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 22), bridgeRailM);
      rail.position.set(rx, 1.65, 0);
      bridgeG.add(rail);
      for (let z = -9; z <= 9; z += 3) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 0.12), bridgeRailM);
        post.position.set(rx, 1.2, z);
        bridgeG.add(post);
      }
    });
    group.add(bridgeG);

    // Shoreline boulders
    const rockMat = new THREE.MeshStandardMaterial({ color: isNight ? '#394048' : '#85827A', roughness: 0.95 });
    for (let x = -48; x <= 48; x += 11) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65 + (Math.abs(x) % 3) * 0.22, 1), rockMat);
      r.position.set(b.cx + x, 0.24, riverZ + 9.2);
      r.scale.set(1.3, 0.65, 0.9);
      group.add(r);
    }

    // Layered smooth displaced mountain ranges fading softly into horizon fog
    group.add(
      buildMountainRidge(b.cx, riverZ - 42, 220, 42, 28, 1.2, isNight ? '#1E2C2E' : '#6A8F69', false),
      buildMountainRidge(b.cx - 12, riverZ - 66, 250, 52, 46, 3.8, isNight ? '#192435' : '#6E859E', true),
      buildMountainRidge(b.cx, roadZ + 62, 230, 44, 32, 5.1, isNight ? '#1A2634' : '#738C82', false)
    );
  }

  // 5. Lush Branching Trees along riverbank & sidewalks
  const treeCoords: Array<[number, number, number]> = [];
  for (let x = -48; x <= 48; x += 12) {
    if (options.showRiverAndMountains) treeCoords.push([b.cx + x + 3, riverZ + 12.2, 1.0 + (Math.abs(x) % 3) * 0.22]);
    if (Math.abs(x) > b.width / 2 + 2.5) treeCoords.push([b.cx + x, roadZ - roadW / 2 - 1.8, 0.94]);
  }
  treeCoords.forEach(([tx, tz, sc], idx) => {
    const t = buildOrganicTree(sc, isNight, idx);
    t.position.set(tx, 0, tz);
    group.add(t);
  });

  // 6. Sculpted Animated Street Cars (frame-rate independent dt)
  const trafficCars: Array<{ mesh: THREE.Group; speed: number; minX: number; maxX: number }> = [];
  if (options.showTraffic) {
    const mk = (color: string, zPos: number, dir: 1 | -1, startX: number, speed: number) => {
      const car = buildSculptedCar(color, isNight);
      car.position.set(startX, 0, zPos);
      car.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      group.add(car);
      trafficCars.push({ mesh: car, speed: speed * dir, minX: b.cx - 58, maxX: b.cx + 58 });
    };
    mk('#E2E8F0', roadZ + 1.9, 1, b.cx - 26, 7.2);
    mk('#B93832', roadZ - 1.9, -1, b.cx + 28, 6.4);
    mk('#34587A', roadZ + 1.9, 1, b.cx + 18, 7.0);
  }

  return {
    group,
    update: (timeSec: number, dtSec: number) => {
      waterTex.offset.x = (timeSec * 0.045) % 1;
      waterTex.offset.y = Math.sin(timeSec * 0.45) * 0.025;
      const clampedDt = Math.min(0.05, Math.max(0.001, dtSec));
      for (const tc of trafficCars) {
        tc.mesh.position.x += tc.speed * clampedDt;
        if (tc.speed > 0 && tc.mesh.position.x > tc.maxX) tc.mesh.position.x = tc.minX;
        if (tc.speed < 0 && tc.mesh.position.x < tc.minX) tc.mesh.position.x = tc.maxX;
      }
    },
  };
}
