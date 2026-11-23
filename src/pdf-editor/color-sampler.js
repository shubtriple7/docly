/**
 * Docly Color Sampler
 * Samples background masks and finds the true dominant glyph color (avoiding antialiased edges).
 * Handles High-DPI canvas backing stores where canvas.width > CSS width.
 */

export const ColorSampler = {
  /**
   * Sample background color around bounding box perimeter.
   */
  sampleBackground(canvas, x, y, width, height) {
    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const cssW = parseFloat(canvas.style.width) || canvas.clientWidth || canvas.width;
      const cssH = parseFloat(canvas.style.height) || canvas.clientHeight || canvas.height;
      const scaleX = canvas.width / cssW;
      const scaleY = canvas.height / cssH;

      const sx = x * scaleX;
      const sy = y * scaleY;
      const sw = width * scaleX;
      const sh = height * scaleY;

      const cw = canvas.width;
      const ch = canvas.height;

      const samplePoints = [
        { x: Math.max(0, sx - 4 * scaleX), y: Math.max(0, sy - 2 * scaleY) },
        { x: Math.min(cw - 1, sx + sw + 4 * scaleX), y: Math.max(0, sy - 2 * scaleY) },
        { x: Math.max(0, sx - 4 * scaleX), y: Math.min(ch - 1, sy + sh + 2 * scaleY) },
        { x: Math.min(cw - 1, sx + sw + 4 * scaleX), y: Math.min(ch - 1, sy + sh + 2 * scaleY) },
        { x: Math.min(cw - 1, Math.max(0, sx + sw / 2)), y: Math.max(0, sy - 4 * scaleY) },
        { x: Math.min(cw - 1, Math.max(0, sx + sw / 2)), y: Math.min(ch - 1, sy + sh + 4 * scaleY) }
      ];

      let rTotal = 0,
        gTotal = 0,
        bTotal = 0,
        count = 0;
      samplePoints.forEach((pt) => {
        const p = ctx.getImageData(Math.floor(pt.x), Math.floor(pt.y), 1, 1).data;
        if (p[3] > 100) {
          rTotal += p[0];
          gTotal += p[1];
          bTotal += p[2];
          count++;
        }
      });

      if (count === 0) return '#ffffff';
      const r = Math.round(rTotal / count);
      const g = Math.round(gTotal / count);
      const b = Math.round(bTotal / count);
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    } catch {
      return '#ffffff';
    }
  },

  /**
   * Sample dominant glyph color, clustering pixels by high contrast to avoid antialiasing halo.
   */
  sampleTextColor(canvas, x, y, width, height, bgHex) {
    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const cssW = parseFloat(canvas.style.width) || canvas.clientWidth || canvas.width;
      const cssH = parseFloat(canvas.style.height) || canvas.clientHeight || canvas.height;
      const scaleX = canvas.width / cssW;
      const scaleY = canvas.height / cssH;

      const sx = x * scaleX;
      const sy = y * scaleY;
      const sw = width * scaleX;
      const sh = height * scaleY;

      const imgData = ctx.getImageData(
        Math.floor(sx),
        Math.floor(sy),
        Math.max(1, Math.floor(sw)),
        Math.max(1, Math.floor(sh))
      );
      const data = imgData.data;

      let bgR = 255,
        bgG = 255,
        bgB = 255;
      if (bgHex && bgHex.startsWith('#')) {
        bgR = parseInt(bgHex.slice(1, 3), 16) || 255;
        bgG = parseInt(bgHex.slice(3, 5), 16) || 255;
        bgB = parseInt(bgHex.slice(5, 7), 16) || 255;
      }

      // Collect color clusters for high-contrast pixels (distance > 40 to avoid edge blur)
      const colorBuckets = new Map();
      let maxBucketCount = 0;
      let dominantR = 0,
        dominantG = 0,
        dominantB = 0;

      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 180) continue; // Ignore semi-transparent antialiasing fringes
        const r = data[i],
          g = data[i + 1],
          b = data[i + 2];
        const dist = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);
        if (dist < 40) continue; // Ignore background-like pixels

        // Quantize colors into 16-step buckets to cluster similar shades
        const qR = Math.round(r / 16) * 16;
        const qG = Math.round(g / 16) * 16;
        const qB = Math.round(b / 16) * 16;
        const key = `${qR},${qG},${qB}`;

        const entry = colorBuckets.get(key) || { count: 0, sumR: 0, sumG: 0, sumB: 0 };
        entry.count++;
        entry.sumR += r;
        entry.sumG += g;
        entry.sumB += b;
        colorBuckets.set(key, entry);

        if (entry.count > maxBucketCount) {
          maxBucketCount = entry.count;
          dominantR = Math.round(entry.sumR / entry.count);
          dominantG = Math.round(entry.sumG / entry.count);
          dominantB = Math.round(entry.sumB / entry.count);
        }
      }

      if (maxBucketCount < 3) {
        const bgLum = (0.299 * bgR + 0.587 * bgG + 0.114 * bgB) / 255;
        return bgLum > 0.5 ? '#1a1a1a' : '#ffffff';
      }

      return `#${dominantR.toString(16).padStart(2, '0')}${dominantG.toString(16).padStart(2, '0')}${dominantB.toString(16).padStart(2, '0')}`;
    } catch {
      return '#1a1a1a';
    }
  }
};
