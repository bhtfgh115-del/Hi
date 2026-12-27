import * as THREE from 'three';
import { FloorMaterialId, WallMaterialId } from '../types/plan';

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shiftHex(hex: string, delta: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 255) + Math.round(delta)));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 255) + Math.round(delta)));
  const b = Math.min(255, Math.max(0, (num & 255) + Math.round(delta)));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export class TextureLibrary {
  private cache = new Map<string, THREE.CanvasTexture>();
  private maxAniso: number;

  constructor(maxAnisotropy = 4) {
    this.maxAniso = maxAnisotropy;
  }

  getFloorTexture(id: FloorMaterialId, baseColor: string, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
    const key = `floor_${id}_${baseColor}_${repeatX.toFixed(1)}_${repeatY.toFixed(1)}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 512;
    const [canvas, ctx] = makeCanvas(size);
    const rand = mulberry32(id.length * 131 + (baseColor.charCodeAt(1) || 65) * 17);

    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, size, size);

    if (id === 'oak_wood' || id === 'walnut_wood' || id === 'balcony_deck') {
      const planks = id === 'balcony_deck' ? 10 : 8;
      const plankH = size / planks;
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = shiftHex(baseColor, (rand() - 0.5) * 18);
        ctx.fillRect(0, i * plankH, size, plankH - 2);
        ctx.strokeStyle = 'rgba(40, 22, 8, 0.08)';
        ctx.lineWidth = 1.2;
        for (let g = 0; g < 16; g++) {
          const gy = i * plankH + rand() * (plankH - 4);
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.bezierCurveTo(size * 0.3, gy + (rand() - 0.5) * 6, size * 0.7, gy + (rand() - 0.5) * 6, size, gy);
          ctx.stroke();
        }
        ctx.fillStyle = id === 'balcony_deck' ? 'rgba(20, 14, 10, 0.55)' : 'rgba(55, 38, 22, 0.25)';
        ctx.fillRect(0, (i + 1) * plankH - 2, size, 2);
        const jointX = ((i * 173) % (size - 80)) + 40;
        ctx.fillRect(jointX, i * plankH, 2, plankH);
      }
    } else if (id === 'tile_cream' || id === 'tile_gray' || id === 'pool_tile') {
      const tiles = id === 'pool_tile' ? 8 : 2;
      const tSize = size / tiles;
      for (let x = 0; x < tiles; x++) {
        for (let y = 0; y < tiles; y++) {
          ctx.fillStyle = shiftHex(baseColor, (rand() - 0.5) * (id === 'pool_tile' ? 24 : 8));
          ctx.fillRect(x * tSize + 2, y * tSize + 2, tSize - 4, tSize - 4);
        }
      }
      ctx.strokeStyle = id === 'pool_tile' ? 'rgba(235, 250, 255, 0.5)' : 'rgba(80, 78, 72, 0.24)';
      ctx.lineWidth = id === 'pool_tile' ? 2 : 4;
      for (let i = 0; i <= tiles; i++) {
        ctx.beginPath();
        ctx.moveTo(i * tSize, 0);
        ctx.lineTo(i * tSize, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * tSize);
        ctx.lineTo(size, i * tSize);
        ctx.stroke();
      }
    } else if (id === 'marble_white') {
      for (let v = 0; v < 7; v++) {
        ctx.strokeStyle = `rgba(110, 108, 102, ${0.09 + rand() * 0.1})`;
        ctx.lineWidth = 1.5 + rand() * 3;
        let x = rand() * size;
        let y = 0;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let s = 1; s <= 10; s++) {
          x += (rand() - 0.45) * 75;
          y = (s / 10) * size;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(120, 118, 112, 0.18)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, size - 2, size - 2);
    } else if (id === 'terrazzo') {
      const chipColors = ['#9C9388', '#6B727A', '#C4A88B', '#F7F5F2', '#7E8D85'];
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = chipColors[Math.floor(rand() * chipColors.length)];
        const cx = rand() * size;
        const cy = rand() * size;
        const r = 2 + rand() * 7;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + r, cy + (rand() - 0.5) * r);
        ctx.lineTo(cx + (rand() - 0.5) * r, cy + r);
        ctx.closePath();
        ctx.fill();
      }
    } else if (id === 'cobble_stone' || id === 'paver_brick') {
      const rows = id === 'cobble_stone' ? 6 : 8;
      const cols = id === 'cobble_stone' ? 6 : 4;
      const rh = size / rows;
      const cw = size / cols;
      ctx.fillStyle = 'rgba(50, 48, 44, 0.45)';
      ctx.fillRect(0, 0, size, size);
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          ctx.fillStyle = shiftHex(baseColor, (rand() - 0.5) * 26);
          ctx.fillRect(c * cw + off + 3, r * rh + 3, cw - 6, rh - 6);
        }
      }
    } else if (id === 'garden_gravel') {
      for (let i = 0; i < 1200; i++) {
        ctx.fillStyle = shiftHex(baseColor, (rand() - 0.5) * 44);
        ctx.beginPath();
        ctx.ellipse(rand() * size, rand() * size, 3 + rand() * 5, 2 + rand() * 4, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === 'garden_turf') {
      for (let i = 0; i < 2400; i++) {
        ctx.fillStyle = rand() > 0.5 ? shiftHex(baseColor, 18) : shiftHex(baseColor, -18);
        ctx.fillRect(rand() * size, rand() * size, 2, 5);
      }
    } else if (id === 'carpet_beige') {
      for (let y = 0; y < size; y += 3) {
        ctx.fillStyle = y % 6 === 0 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.035)';
        ctx.fillRect(0, y, size, 2);
      }
    } else {
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)';
        ctx.beginPath();
        ctx.arc(rand() * size, rand() * size, 4 + rand() * 20, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = finalizeTexture(canvas, repeatX, repeatY, this.maxAniso);
    this.cache.set(key, tex);
    return tex;
  }

  getWallTexture(id: WallMaterialId, baseColor: string, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
    const key = `wall_${id}_${baseColor}_${repeatX.toFixed(1)}_${repeatY.toFixed(1)}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const [canvas, ctx] = makeCanvas(size);
    const rand = mulberry32(id.length * 97 + (baseColor.charCodeAt(2) || 66) * 31);

    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, size, size);

    if (id === 'brick_red' || id === 'brick_tile') {
      ctx.fillStyle = id === 'brick_tile' ? '#DDD4C8' : '#CBBFA9';
      ctx.fillRect(0, 0, size, size);
      const rows = id === 'brick_tile' ? 10 : 8;
      const cols = id === 'brick_tile' ? 3 : 4;
      const rh = size / rows;
      const cw = size / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          ctx.fillStyle = shiftHex(baseColor, (rand() - 0.5) * 28);
          ctx.fillRect(c * cw + offset + 2, r * rh + 2, cw - 4, rh - 4);
        }
      }
    } else if (id === 'wood_panel' || id === 'wood_teak') {
      const slats = id === 'wood_teak' ? 10 : 16;
      const sw = size / slats;
      for (let i = 0; i < slats; i++) {
        ctx.fillStyle = shiftHex(baseColor, (rand() - 0.5) * 20);
        ctx.fillRect(i * sw + 1, 0, sw - 2.5, size);
        ctx.fillStyle = 'rgba(30,18,8,0.45)';
        ctx.fillRect((i + 1) * sw - 1.5, 0, 1.5, size);
      }
    } else if (id === 'stone_split' || id === 'laterite_gray') {
      const rows = id === 'laterite_gray' ? 6 : 8;
      const cols = id === 'laterite_gray' ? 3 : 4;
      const rh = size / rows;
      const cw = size / cols;
      ctx.fillStyle = 'rgba(35,35,35,0.4)';
      ctx.fillRect(0, 0, size, size);
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.45);
        for (let c = -1; c <= cols; c++) {
          ctx.fillStyle = shiftHex(baseColor, (rand() - 0.5) * 32);
          ctx.fillRect(c * cw + off + 1.5, r * rh + 1.5, cw - 3, rh - 3);
        }
      }
      if (id === 'laterite_gray') {
        for (let p = 0; p < 550; p++) {
          ctx.fillStyle = 'rgba(20,22,25,0.28)';
          ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2);
        }
      }
    } else if (id === 'breeze_block') {
      const cells = 4;
      const cs = size / cells;
      ctx.fillStyle = shiftHex(baseColor, -4);
      ctx.fillRect(0, 0, size, size);
      for (let x = 0; x < cells; x++) {
        for (let y = 0; y < cells; y++) {
          ctx.strokeStyle = 'rgba(80,76,70,0.35)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x * cs + 1, y * cs + 1, cs - 2, cs - 2);
          ctx.fillStyle = 'rgba(38,44,54,0.42)';
          ctx.beginPath();
          ctx.arc(x * cs + cs / 2, y * cs + cs / 2, cs * 0.28, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (id === 'corrugated') {
      for (let x = 0; x < size; x += 12) {
        const g = ctx.createLinearGradient(x, 0, x + 12, 0);
        g.addColorStop(0, shiftHex(baseColor, -22));
        g.addColorStop(0.5, shiftHex(baseColor, 22));
        g.addColorStop(1, shiftHex(baseColor, -22));
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, 12, size);
      }
    } else if (id === 'granite_dark') {
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = rand() > 0.45 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.22)';
        ctx.fillRect(rand() * size, rand() * size, 2, 2);
      }
    } else if (id === 'marble_light') {
      for (let v = 0; v < 5; v++) {
        ctx.strokeStyle = `rgba(130,124,116,${0.12 + rand() * 0.08})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rand() * size, 0);
        ctx.bezierCurveTo(rand() * size, size * 0.35, rand() * size, size * 0.7, rand() * size, size);
        ctx.stroke();
      }
    } else if (id === 'concrete') {
      for (let i = 0; i < 450; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.045)';
        ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 14, 3 + rand() * 10);
      }
    } else {
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.022)';
        ctx.fillRect(rand() * size, rand() * size, 3, 3);
      }
    }

    const tex = finalizeTexture(canvas, repeatX, repeatY, this.maxAniso);
    this.cache.set(key, tex);
    return tex;
  }

  getGrassTexture(repeat = 28): THREE.CanvasTexture {
    const key = `grass_${repeat}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const [canvas, ctx] = makeCanvas(size);
    const rand = mulberry32(4242);
    ctx.fillStyle = '#9EB88C';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(110, 145, 92, 0.25)' : 'rgba(210, 226, 188, 0.16)';
      ctx.fillRect(rand() * size, rand() * size, 4, 4);
    }
    const tex = finalizeTexture(canvas, repeat, repeat, this.maxAniso);
    this.cache.set(key, tex);
    return tex;
  }

  getAsphaltTexture(repeatX = 12, repeatY = 2): THREE.CanvasTexture {
    const key = `asphalt_${repeatX}_${repeatY}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const [canvas, ctx] = makeCanvas(size);
    const rand = mulberry32(9911);
    ctx.fillStyle = '#4A4E54';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2200; i++) {
      const c = 62 + Math.floor(rand() * 34);
      ctx.fillStyle = `rgb(${c},${c + 2},${c + 5})`;
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }
    // Crisp white dashed centerline
    ctx.fillStyle = '#E8EBF0';
    ctx.fillRect(18, size / 2 - 4, 90, 8);
    ctx.fillRect(148, size / 2 - 4, 90, 8);
    // Subtle shoulder lines
    ctx.fillStyle = 'rgba(232,235,240,0.45)';
    ctx.fillRect(0, 8, size, 4);
    ctx.fillRect(0, size - 12, size, 4);

    const tex = finalizeTexture(canvas, repeatX, repeatY, this.maxAniso);
    this.cache.set(key, tex);
    return tex;
  }

  getWaterTexture(): THREE.CanvasTexture {
    const key = 'river_water';
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const [canvas, ctx] = makeCanvas(size);
    const rand = mulberry32(7731);
    ctx.fillStyle = '#3C88A8';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 160; i++) {
      ctx.strokeStyle = rand() > 0.5 ? 'rgba(180, 232, 248, 0.22)' : 'rgba(24, 72, 98, 0.24)';
      ctx.lineWidth = 1.5 + rand() * 2;
      const y = rand() * size;
      const x = rand() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 28 + rand() * 44, y + (rand() - 0.5) * 4);
      ctx.stroke();
    }
    const tex = finalizeTexture(canvas, 8, 2, this.maxAniso);
    this.cache.set(key, tex);
    return tex;
  }

  getRoofTileTexture(baseColor = '#6B4236', repeatX = 4, repeatY = 3): THREE.CanvasTexture {
    const key = `roof_${baseColor}_${repeatX}_${repeatY}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const [canvas, ctx] = makeCanvas(size);
    const rand = mulberry32(3105 + (baseColor.charCodeAt(1) || 65));
    ctx.fillStyle = shiftHex(baseColor, -18);
    ctx.fillRect(0, 0, size, size);
    const rows = 8;
    const cols = 8;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const g = ctx.createLinearGradient(c * cw + off, 0, (c + 1) * cw + off, 0);
        const shade = (rand() - 0.5) * 18;
        g.addColorStop(0, shiftHex(baseColor, shade - 22));
        g.addColorStop(0.5, shiftHex(baseColor, shade + 16));
        g.addColorStop(1, shiftHex(baseColor, shade - 20));
        ctx.fillStyle = g;
        ctx.fillRect(c * cw + off, r * rh, cw - 1, rh - 2);
      }
    }
    const tex = finalizeTexture(canvas, repeatX, repeatY, this.maxAniso);
    this.cache.set(key, tex);
    return tex;
  }

  getSurfaceBump(strengthSeed = 1): THREE.CanvasTexture {
    const key = `bump_${strengthSeed}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const [canvas, ctx] = makeCanvas(size);
    const rand = mulberry32(8800 + strengthSeed * 91);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 3200; i++) {
      const v = 90 + Math.floor(rand() * 75);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 5, 2 + rand() * 5);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  dispose() {
    this.cache.forEach((tex) => tex.dispose());
    this.cache.clear();
  }
}
