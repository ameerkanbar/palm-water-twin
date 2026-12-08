/**
 * Finds date palm crowns in a colour image of about 0.5 m a pixel: crowns are
 * dark, green domes on light ground. Tuned on a walled Liwa farm (WorldView-2,
 * 0.55 m pixels at map zoom 18), where a check by eye found one mark on each
 * crown and only very small palms missed.
 *
 * No browser APIs here, so the tests run it in Node.
 */

export type PalmOptions = {
  /** Smoothed darkness-plus-green a crown centre must reach. */
  minScore: number;
  /** Smoothing, in pixels: about a quarter of a crown. */
  sigma: number;
  /** Two crowns are at least this many pixels apart. */
  radius: number;
};

export const PALM_DEFAULTS: PalmOptions = { minScore: 0.7, sigma: 3, radius: 6 };

/** Darkness plus excess green for each pixel of an RGBA image. */
export function crownScore(rgba: Uint8ClampedArray | Uint8Array, pixels: number): Float32Array {
  const score = new Float32Array(pixels);
  for (let i = 0; i < pixels; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    score[i] = 1 - (r + g + b) / 765 + (2 * g - r - b) / (r + g + b + 1);
  }
  return score;
}

/**
 * Gaussian blur in two passes, with edge pixels repeated. The kernel stops
 * where it falls below a fifth of its peak, as libvips does by default: the
 * finder was checked by eye with that blur.
 */
export function gaussianBlur(source: Float32Array, width: number, height: number, sigma: number): Float32Array {
  const reach = Math.max(1, Math.floor(sigma * Math.sqrt(2 * Math.log(5))));
  const kernel = new Float32Array(reach * 2 + 1);
  let total = 0;
  for (let k = -reach; k <= reach; k++) {
    kernel[k + reach] = Math.exp(-(k * k) / (2 * sigma * sigma));
    total += kernel[k + reach];
  }
  for (let k = 0; k < kernel.length; k++) kernel[k] /= total;

  const across = new Float32Array(source.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) {
        const xx = Math.min(width - 1, Math.max(0, x + k));
        sum += source[row + xx] * kernel[k + reach];
      }
      across[row + x] = sum;
    }
  }
  const out = new Float32Array(source.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) {
        const yy = Math.min(height - 1, Math.max(0, y + k));
        sum += across[yy * width + x] * kernel[k + reach];
      }
      out[y * width + x] = sum;
    }
  }
  return out;
}

/**
 * Palm centres as pixel positions: each is the highest smoothed score within
 * `radius`, above `minScore`, where `inside` (one byte a pixel, or null for
 * everywhere) is set.
 */
export function findPalms(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  inside: Uint8Array | null,
  options: PalmOptions = PALM_DEFAULTS,
): Array<[number, number]> {
  const { minScore, sigma, radius } = options;
  const score = gaussianBlur(crownScore(rgba, width * height), width, height, sigma);
  const offsets: number[][] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if ((dx || dy) && dx * dx + dy * dy <= radius * radius) offsets.push([dx, dy]);
    }
  }
  const palms: Array<[number, number]> = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const s = score[i];
      if (s < minScore || (inside && !inside[i])) continue;
      let highest = true;
      for (const [dx, dy] of offsets) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
        const t = score[yy * width + xx];
        // On a tie the earlier pixel wins, so a flat top gives one palm.
        if (t > s || (t === s && dy * width + dx < 0)) {
          highest = false;
          break;
        }
      }
      if (highest) palms.push([x, y]);
    }
  }
  return palms;
}
