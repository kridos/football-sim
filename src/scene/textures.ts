import * as THREE from 'three';

/**
 * Canvas textures and cached materials for the players: jersey numbers, helmet
 * stripes, cloth, skin and the position labels.
 */

const FONT_STACK = '"Arial Black", "Helvetica Neue", Arial, sans-serif';

const labelTextures = new Map<string, THREE.CanvasTexture>();
const materials = new Map<string, THREE.MeshStandardMaterial>();
const helmetMaterials = new Map<string, THREE.MeshPhysicalMaterial>();

function createCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is not available');
  return { canvas, ctx };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const value = Number.parseInt(full, 16);
  if (clean.length !== 6 || Number.isNaN(value)) return [128, 128, 128];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** WCAG relative luminance of a hex color, 0 (black) .. 1 (white). */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Dark or light ink that stays readable on the given background. */
export function inkColorFor(background: string): string {
  return luminance(background) > 0.35 ? '#0f172a' : '#ffffff';
}

function canvasTexture(canvas: HTMLCanvasElement, anisotropy = 4): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

let weave: THREE.CanvasTexture | null = null;

/** Mesh weave with soft wrinkles, used as a bump map on all cloth. */
function getWeaveTexture(): THREE.CanvasTexture {
  if (weave) return weave;
  const size = 256;
  const { canvas, ctx } = createCanvas(size, size);
  ctx.fillStyle = '#909090';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i += 1) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.strokeStyle = i % 2 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.13)';
    ctx.lineWidth = 6 + Math.random() * 12;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 40, y + (Math.random() - 0.5) * 60, x + 90, y + (Math.random() - 0.5) * 50);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  for (let y = 0; y < size; y += 8) {
    for (let x = (y / 8) % 2 ? 4 : 0; x < size; x += 8) ctx.fillRect(x, y, 3, 3);
  }
  weave = new THREE.CanvasTexture(canvas);
  weave.wrapS = THREE.RepeatWrapping;
  weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(3, 2);
  weave.anisotropy = 4;
  return weave;
}

const clothMaterials = new Map<string, THREE.MeshStandardMaterial>();

function cloth(key: string, params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  let material = clothMaterials.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      roughness: 0.62,
      metalness: 0,
      bumpMap: getWeaveTexture(),
      bumpScale: 1.2,
      ...params,
    });
    clothMaterials.set(key, material);
  }
  return material;
}

export const getFabricMaterial = (color: string): THREE.MeshStandardMaterial => cloth(color, { color });

let contactShadow: THREE.MeshBasicMaterial | null = null;
export function getContactShadowMaterial(): THREE.MeshBasicMaterial {
  if (contactShadow) return contactShadow;
  const { canvas, ctx } = createCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.6)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  contactShadow = new THREE.MeshBasicMaterial({ map: canvasTexture(canvas), transparent: true, depthWrite: false });
  return contactShadow;
}

/** Rounded badge with the position label, used by the always-facing sprite above each player. */
export function getLabelTexture(text: string, background: string): THREE.CanvasTexture {
  const key = `${text}|${background}`;
  const cached = labelTextures.get(key);
  if (cached) return cached;

  const width = 68 + 40 * text.length;
  const height = 84;
  const { canvas, ctx } = createCanvas(width, height);
  const ink = inkColorFor(background);

  // Drop plate.
  ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
  ctx.beginPath();
  ctx.roundRect(8, 12, width - 12, height - 22, 26);
  ctx.fill();

  // Badge.
  ctx.fillStyle = background;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(4, 4, width - 8, height - 20, 26);
  ctx.fill();
  ctx.stroke();

  // Label.
  ctx.fillStyle = ink;
  ctx.font = `900 44px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, 36);

  const texture = canvasTexture(canvas);
  labelTextures.set(key, texture);
  return texture;
}

/** Sprite width/height ratio for a label texture, so text never looks squashed. */
export function labelAspect(text: string): number {
  return (68 + 40 * text.length) / 84;
}

/** Cached lit material for solid body parts. */
export function getBodyMaterial(color: string, roughness = 0.72, metalness = 0.04): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}`;
  const cached = materials.get(key);
  if (cached) return cached;
  const material = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  materials.set(key, material);
  return material;
}

/** Cached clear-coated helmet material, so helmets catch glossy highlights. */
export function getHelmetMaterial(color: string): THREE.MeshPhysicalMaterial {
  const key = `helmet|${color}`;
  const cached = helmetMaterials.get(key);
  if (cached) return cached;
  const material = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.32,
    metalness: 0.35,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.5,
    side: THREE.DoubleSide,
  });
  helmetMaterials.set(key, material);
  return material;
}

/**
 * Jersey art for the Blender player. The left half is the front and the right half is the back,
 * each covering 0.62 by 0.55 model units.
 */
function createModelJerseyTexture(color: string, number: number | string): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(1024, 512);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1024, 512);
  const ink = inkColorFor(color);
  const trim = ink === '#ffffff' ? '#d8bf6a' : '#ffffff';
  for (const [center, size, y] of [[256, 205, 222], [768, 250, 235]]) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(center - 256, 0, 512, 512);
    ctx.clip();
    // Two stripes around each sleeve, square to the arm.
    for (const s of [1, -1]) {
      for (const [along, width, stripe] of [[0.5, 30, trim], [0.5, 12, ink]] as const) {
        const x = center + s * (0.178 + 0.105 * along) * 826;
        const top = 512 - (1.345 - 0.24 * along - 0.9) * 931;
        ctx.strokeStyle = stripe;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x - s * 60, top + 60 * 0.49);
        ctx.lineTo(x + s * 110, top - 110 * 0.49);
        ctx.stroke();
      }
    }
    ctx.translate(center, y);
    ctx.scale(0.8, 1);
    ctx.font = `900 ${size}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = trim;
    ctx.lineWidth = 16;
    ctx.strokeText(String(number), 0, 0);
    ctx.fillStyle = ink;
    ctx.fillText(String(number), 0, 0);
    ctx.restore();
  }
  const texture = canvasTexture(canvas, 8);
  texture.flipY = false;
  return texture;
}

export function getModelJerseyMaterial(color: string, number: number | string, folds: THREE.Texture): THREE.MeshStandardMaterial {
  const key = `model|${color}|${number}`;
  let material = clothMaterials.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      map: createModelJerseyTexture(color, number), normalMap: folds, vertexColors: true, roughness: 0.7, side: THREE.DoubleSide,
    });
    clothMaterials.set(key, material);
  }
  return material;
}

/** Glossy shell with a stripe down the middle. The model's u runs from ear to ear. */
export function getModelHelmetMaterial(color: string, stripe: string): THREE.MeshPhysicalMaterial {
  const key = `model|${color}|${stripe}`;
  let material = helmetMaterials.get(key);
  if (!material) {
    const { canvas, ctx } = createCanvas(512, 4);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 512, 4);
    ctx.fillStyle = stripe;
    ctx.fillRect(256 - 26, 0, 52, 4);
    ctx.fillStyle = '#e8e8e4';
    ctx.fillRect(256 - 33, 0, 7, 4);
    ctx.fillRect(256 + 26, 0, 7, 4);
    material = getHelmetMaterial(color).clone();
    material.color.set('#ffffff');
    material.map = canvasTexture(canvas, 8);
    material.vertexColors = true;
    helmetMaterials.set(key, material);
  }
  return material;
}

export const MODEL_CLOTH = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, side: THREE.DoubleSide });
/** Skin has a soft sheen of sweat under the lights. */
export const MODEL_SKIN = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.48, clearcoat: 0.18, clearcoatRoughness: 0.45 });
