import * as THREE from 'three';
import { HippodromeConfig, SurfaceType } from '../types/game';

const hippodromeMenuIconCache = new Map<string, string>();

/**
 * Generates and caches a crisp isometric 2.5D miniature hippodrome thumbnail/icon (PNG data URL)
 * without allocating extra WebGL contexts or blocking React renders.
 */
export function renderHippodromeMenuIcon(
  hippo: HippodromeConfig,
  options?: { surface?: SurfaceType; width?: number; height?: number }
): string {
  const surface = options?.surface ?? 'turf';
  const width = options?.width ?? 192;
  const height = options?.height ?? 128;
  const cacheKey = `${hippo.id}_${surface}_${width}x${height}`;
  const cached = hippodromeMenuIconCache.get(cacheKey);
  if (cached) return cached;

  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const accent = hippo.adBoardColors?.[1] ?? '#f59e0b';
  const primary = hippo.adBoardColors?.[0] ?? '#0f172a';
  const isArena = hippo.environmentTheme === 'arena';

  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  if (isArena) {
    bgGrad.addColorStop(0, '#050914');
    bgGrad.addColorStop(0.55, '#0f172a');
    bgGrad.addColorStop(1, '#090d16');
  } else {
    bgGrad.addColorStop(0, '#0b1628');
    bgGrad.addColorStop(0.45, hippo.horizonColor || '#1e293b');
    bgGrad.addColorStop(1, '#09111d');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Environment backdrop (highland peaks, metropolis skyline, coastal water, or floodlights)
  if (hippo.environmentTheme === 'highland') {
    ctx.fillStyle = '#334155';
    for (let i = 0; i < 4; i++) {
      const px = width * (0.14 + i * 0.24);
      const ph = height * (0.22 + (i % 2) * 0.09);
      ctx.beginPath();
      ctx.moveTo(px - width * 0.14, height * 0.44);
      ctx.lineTo(px, height * 0.44 - ph);
      ctx.lineTo(px + width * 0.14, height * 0.44);
      ctx.closePath();
      ctx.fill();
    }
  } else if (hippo.environmentTheme === 'metropolis') {
    ctx.fillStyle = '#334155';
    for (let i = 0; i < 6; i++) {
      const bx = width * (0.12 + i * 0.14);
      const bh = height * (0.12 + (i % 3) * 0.07);
      ctx.fillRect(bx, height * 0.42 - bh, width * 0.07, bh);
    }
  } else if (hippo.environmentTheme === 'coastal') {
    const seaGrad = ctx.createLinearGradient(0, height * 0.24, 0, height * 0.46);
    seaGrad.addColorStop(0, '#0369a1');
    seaGrad.addColorStop(1, '#0284c7');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, height * 0.26, width, height * 0.18);
  }

  // Isometric plinth & ground deck
  const cx = width * 0.5;
  const cy = height * 0.58;
  const straightHalf = THREE.MathUtils.clamp(0.16 + hippo.straightRatio * 0.14, 0.16, 0.28) * width;
  const rxOuter = straightHalf + width * 0.17;
  const ryOuter = height * 0.24;

  // Plinth base
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(cx, cy + height * 0.06, rxOuter * 1.16, ryOuter * 1.18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Turf / biome ground deck
  ctx.fillStyle = hippo.groundTint || '#245c34';
  ctx.beginPath();
  ctx.ellipse(cx, cy + height * 0.015, rxOuter * 1.12, ryOuter * 1.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Track oval surface
  const trackColor =
    surface === 'dirt' ? '#b87d4b' : surface === 'synthetic' ? '#475569' : '#2e8b44';
  const trackHighlight =
    surface === 'dirt' ? '#d49a68' : surface === 'synthetic' ? '#64748b' : '#3ea357';
  const trackW = Math.max(8, width * 0.075);

  ctx.strokeStyle = trackColor;
  ctx.lineWidth = trackW;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rxOuter * 0.86, ryOuter * 0.80, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = trackHighlight;
  ctx.lineWidth = trackW * 0.35;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rxOuter * 0.86, ryOuter * 0.80, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp inner & outer rails
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rxOuter * 0.86 + trackW * 0.52, ryOuter * 0.80 + trackW * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rxOuter * 0.86 - trackW * 0.52, ryOuter * 0.80 - trackW * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Finish gantry on front stretch
  const gx = cx + straightHalf * 0.45;
  const gy = cy + ryOuter * 0.80;
  ctx.fillStyle = accent;
  ctx.fillRect(gx - 2, gy - height * 0.13, 3, height * 0.14);
  ctx.fillStyle = primary;
  ctx.fillRect(gx - 7, gy - height * 0.15, 13, 4);

  // Characteristic grandstand silhouette
  const standW = straightHalf * 1.45;
  const standY = cy + ryOuter * 1.05;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(cx - standW * 0.5, standY - height * 0.09, standW, height * 0.08);
  ctx.fillStyle =
    hippo.grandstandStyle === 'mountain_lodge'
      ? '#7c2d12'
      : hippo.grandstandStyle === 'coastal_arch'
        ? '#0369a1'
        : primary;
  ctx.fillRect(cx - standW * 0.54, standY - height * 0.13, standW * 1.08, height * 0.045);
  ctx.fillStyle = accent;
  ctx.fillRect(cx - standW * 0.54, standY - height * 0.13, standW * 1.08, 2);

  if (isArena) {
    ctx.fillStyle = '#fef08a';
    for (const [lx, ly] of [
      [cx - rxOuter, cy - ryOuter * 0.8],
      [cx + rxOuter, cy - ryOuter * 0.8],
      [cx - rxOuter, cy + ryOuter * 0.8],
      [cx + rxOuter, cy + ryOuter * 0.8],
    ]) {
      ctx.beginPath();
      ctx.arc(lx, ly - 8, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  hippodromeMenuIconCache.set(cacheKey, dataUrl);
  return dataUrl;
}
