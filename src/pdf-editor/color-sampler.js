/**
 * Docly Color Sampler
 * Samples background masks and finds the true dominant glyph color (avoiding antialiased edges).
 */

export const ColorSampler = {
  /**
   * Sample background color around bounding box perimeter.
   */
  sampleBackground(canvas, x, y, width, height) {
    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const cw = canvas.width;
      const ch = canvas.height;

      const samplePoints = [
        { x: Math.max(0, x - 4), y: Math.max(0, y - 2) },
        { x: Math.min(cw - 1, x + width + 4), y: Math.max(0, y - 2) },
        { x: Math.max(0, x - 4), y: Math.min(ch - 1, y + height + 2) },
        { x: Math.min(cw - 1, x + width + 4), y: Math.min(ch - 1, y + height + 2) },
        { x: Math.min(cw - 1, Math.max(0, x + width / 2)), y: Math.max(0, y - 4) },
        { x: Math.min(cw - 1, Math.max(0, x + width / 2)), y: Math.min(ch - 1, y + height + 4) }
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
      const imgData = ctx.getImageData(
        Math.floor(x),
        Math.floor(y),
        Math.max(1, Math.floor(width)),
        Math.max(1, Math.floor(height))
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

      // Collect color clusters for high-contrast pixels (distance > 50 to avoid edge blur)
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
