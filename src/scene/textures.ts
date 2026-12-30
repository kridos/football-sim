import * as THREE from 'three';

/**
 * Procedural Canvas textures and cached materials for the stylized players.
 * Everything is generated at runtime, so there are no image or 3D asset files
 * to download. When real rigged glTF models are added later, only
 * PlayerFigure.tsx needs to change.
 */

const FONT_STACK = '"Arial Black", "Helvetica Neue", Arial, sans-serif';

const jerseyTextures = new Map<string, THREE.CanvasTexture>();
const labelTextures = new Map<string, THREE.CanvasTexture>();
const materials = new Map<string, THREE.MeshStandardMaterial>();
const numberPlateMaterials = new Map<string, THREE.MeshStandardMaterial>();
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

/** Transparent decal with the jersey number and two sleeve stripes, drawn over the torso. */
export function getJerseyTexture(color: string, number: number | string): THREE.CanvasTexture {
  const key = `${color}|${number}`;
  const cached = jerseyTextures.get(key);
  if (cached) return cached;

  const { canvas, ctx } = createCanvas(256, 256);
  const ink = inkColorFor(color);

  ctx.clearRect(0, 0, 256, 256);

  // Shoulder and waist stripes.
  ctx.fillStyle = ink;
  ctx.globalAlpha = 0.8;
  ctx.fillRect(18, 18, 220, 12);
  ctx.fillRect(18, 226, 220, 12);
  ctx.globalAlpha = 1;

  // Number.
  ctx.font = `900 148px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(2, 6, 23, 0.45)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = ink;
  ctx.fillText(String(number), 128, 134);

  const texture = canvasTexture(canvas);
  jerseyTextures.set(key, texture);
  return texture;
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
    roughness: 0.3,
    metalness: 0.15,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
  });
  helmetMaterials.set(key, material);
  return material;
}

/** Cached transparent decal material for the jersey number plate. */
export function getNumberPlateMaterial(color: string, number: number | string): THREE.MeshStandardMaterial {
  const key = `${color}|${number}`;
  const cached = numberPlateMaterials.get(key);
  if (cached) return cached;
  const material = new THREE.MeshStandardMaterial({
    map: getJerseyTexture(color, number),
    transparent: true,
    depthWrite: false,
    roughness: 0.85,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  numberPlateMaterials.set(key, material);
  return material;
}
