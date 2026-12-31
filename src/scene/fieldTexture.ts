import * as THREE from 'three';
import { HUSKIES_DARK, HUSKIES_GOLD, HUSKIES_GOLD_BRIGHT, HUSKIES_PURPLE } from '../data/teams';
import { FIELD } from '../sim/units';

/**
 * The whole regulation field (turf, mowing stripes, end zones, yard lines,
 * hash marks, yard numbers, end zone lettering) is painted once onto one
 * Canvas texture. One draw call, no external image files.
 */

/** Texture region in field yards. The plane spans x0..x1, z0..z1. */
export const FIELD_VIEW = { x0: -32, x1: 32, z0: -18, z1: 118, pxPerYd: 30 } as const;

export const FIELD_PLANE = {
  widthYds: FIELD_VIEW.x1 - FIELD_VIEW.x0, // 64
  depthYds: FIELD_VIEW.z1 - FIELD_VIEW.z0, // 136
  centerZ: (FIELD_VIEW.z0 + FIELD_VIEW.z1) / 2, // 50
} as const;

const FONT_STACK = '"Arial Black", "Helvetica Neue", Arial, sans-serif';

export const END_ZONE_LABELS = {
  /** End zone the offense attacks (z = 100..110): purple with gold lettering. */
  offense: { text: 'HUSKIES', z: 105, fill: HUSKIES_GOLD_BRIGHT },
  /** End zone the offense defends (z = -10..0): gold with dark purple lettering. */
  defense: { text: 'HUSKIES', z: -5, fill: HUSKIES_DARK },
} as const;

export function createFieldTexture(): THREE.CanvasTexture {
  const { x0, x1, z0, z1, pxPerYd: S } = FIELD_VIEW;
  const width = Math.round((x1 - x0) * S); // 1920
  const height = Math.round((z1 - z0) * S); // 4080

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is not available');

  // Canvas (0, 0) is the top-left corner = field (x0, z0); +y on the canvas is +Z downfield.
  const px = (x: number): number => (x - x0) * S;
  const pz = (z: number): number => (z - z0) * S;
  const fillRect = (xa: number, za: number, xb: number, zb: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(px(xa), pz(za), (xb - xa) * S, (zb - za) * S);
  };
  const line = (xa: number, za: number, xb: number, zb: number, widthYds: number, color = 'rgba(248, 250, 252, 0.93)'): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = widthYds * S;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(px(xa), pz(za));
    ctx.lineTo(px(xb), pz(zb));
    ctx.stroke();
  };

  const half = FIELD.halfWidthYds;
  const backOffense = FIELD.offenseEndZoneBackZ; // -10
  const backDefense = FIELD.defenseEndZoneBackZ; // 110

  // Dark apron all around the field.
  fillRect(x0, z0, x1, z1, '#1c3d1d');

  // Mowing stripes every 5 yards on the playing field.
  for (let z = 0; z < FIELD.playingLengthYds; z += 5) {
    const even = Math.round(z / 5) % 2 === 0;
    fillRect(-half, z, half, z + 5, even ? '#2c5a26' : '#366a2d');
  }

  // End zones in Washington Huskies colors: gold for the defense (offense defends this one), purple for the offense.
  fillRect(-half, backOffense, half, 0, HUSKIES_GOLD);
  fillRect(-half, 100, half, backDefense, HUSKIES_PURPLE);

  // Subtle diagonal texture in the end zones for depth.
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.5 * S;
  for (let k = -20; k < 60; k += 3) {
    ctx.beginPath();
    ctx.moveTo(px(-half + k), pz(backOffense));
    ctx.lineTo(px(-half + k - 12), pz(0));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px(-half + k), pz(100));
    ctx.lineTo(px(-half + k - 12), pz(backDefense));
    ctx.stroke();
  }
  ctx.restore();

  // Six-foot white border around the field, like a real stadium.
  const border = 2;
  for (const s of [-1, 1]) fillRect(Math.min(s * half, s * (half + border)), backOffense - border, Math.max(s * half, s * (half + border)), backDefense + border, '#dfe5e2');
  fillRect(-half, backOffense - border, half, backOffense, '#dfe5e2');
  fillRect(-half, backDefense, half, backDefense + border, '#dfe5e2');

  // Sidelines run the full length of the field including both end zones.
  line(-half, backOffense, -half, backDefense, 0.3);
  line(half, backOffense, half, backDefense, 0.3);
  // End lines (back of each end zone) and goal lines.
  line(-half, backOffense, half, backOffense, 0.22);
  line(-half, backDefense, half, backDefense, 0.22);
  line(-half, 0, half, 0, 0.22);
  line(-half, 100, half, 100, 0.22);

  // Yard lines every 5 yards.
  for (let z = 5; z < 100; z += 5) {
    line(-half, z, half, z, z === 50 ? 0.2 : 0.14);
  }

  // College hash marks every yard, 40 ft apart, with matching marks along both sidelines.
  for (const hx of [-FIELD.hashFromCenterYds, FIELD.hashFromCenterYds, -half + 0.6, half - 0.6]) {
    for (let z = 1; z < 100; z += 1) {
      line(hx - 1 / 3, z, hx + 1 / 3, z, 0.11);
    }
  }

  // Text on the field reads upright from the default camera behind the offense (looking toward +Z),
  // so every label is rotated 180 degrees on the canvas.
  const text = (value: string, cx: number, cz: number, fontPx: number, fill: string, maxWidthPx?: number, turn = Math.PI): void => {
    ctx.save();
    ctx.translate(px(cx), pz(cz));
    ctx.rotate(turn);
    ctx.font = `italic 900 ${fontPx}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (maxWidthPx) {
      const measured = ctx.measureText(value).width;
      const scaleX = Math.min(1.9, maxWidthPx / Math.max(measured, 1));
      ctx.scale(scaleX, 1);
    }
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, fontPx * 0.045);
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.5)';
    ctx.strokeText(value, 0, 0);
    ctx.fillStyle = fill;
    ctx.fillText(value, 0, 0);
    ctx.restore();
  };

  // Yard numbers 10..50..10. They face the nearest sideline, as on a real field.
  for (const z of [10, 20, 30, 40, 50, 60, 70, 80, 90]) {
    const label = String(z <= 50 ? z : 100 - z);
    for (const sign of [-1, 1]) {
      text(label, sign * FIELD.numberXFromCenterYds, z, Math.round(2.2 * S), 'rgba(236, 241, 238, 0.92)', undefined, sign > 0 ? -Math.PI / 2 : Math.PI / 2);
    }
  }

  // End zone lettering.
  text(END_ZONE_LABELS.defense.text, 0, END_ZONE_LABELS.defense.z, Math.round(6.2 * S), END_ZONE_LABELS.defense.fill, 42 * S);
  text(END_ZONE_LABELS.offense.text, 0, END_ZONE_LABELS.offense.z, Math.round(6.2 * S), END_ZONE_LABELS.offense.fill, 42 * S);

  // Worn, uneven color at a scale of a few yards, heaviest between the hash marks.
  ctx.save();
  for (let i = 0; i < 900; i += 1) {
    const gx = px(((Math.random() + Math.random() + Math.random()) / 1.5 - 1) * half);
    const gz = pz(backOffense + Math.random() * (backDefense - backOffense));
    const r = (0.6 + Math.random() * 2.6) * S;
    const g = ctx.createRadialGradient(gx, gz, 0, gx, gz, r);
    const tone = Math.random() < 0.55 ? '30, 26, 8' : '150, 165, 80';
    g.addColorStop(0, `rgba(${tone}, ${0.05 + Math.random() * 0.07})`);
    g.addColorStop(1, `rgba(${tone}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(gx - r, gz - r, 2 * r, 2 * r);
  }
  ctx.restore();

  // Fine speckle over everything, so the turf and paint read as grass instead of flat color.
  ctx.save();
  for (let i = 0; i < 70000; i += 1) {
    const gx = Math.random() * width;
    const gy = Math.random() * height;
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(200,220,120,0.06)' : 'rgba(0,10,0,0.13)';
    ctx.fillRect(gx, gy, 2 + Math.random() * 2, 2 + Math.random() * 2);
  }
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
