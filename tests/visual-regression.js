/**
 * Docly Visual Regression Harness
 * Compares Electron NativeImage bitmaps with configurable threshold and diff percentage.
 */

const fs = require('fs');
const path = require('path');

class VisualRegressionHarness {
  constructor(baselineDir, diffDir) {
    this.baselineDir = baselineDir || path.join(__dirname, 'baselines');
    this.diffDir = diffDir || path.join(__dirname, 'diffs');
    this.ensureDirs();
  }

  ensureDirs() {
    if (!fs.existsSync(this.baselineDir)) fs.mkdirSync(this.baselineDir, { recursive: true });
    if (!fs.existsSync(this.diffDir)) fs.mkdirSync(this.diffDir, { recursive: true });
  }

  /**
   * Compare an Electron NativeImage with a stored baseline screenshot.
   * @param {string} snapshotName
   * @param {NativeImage} nativeImage
   * @param {number} maxDiffPercent - Maximum allowed diff (e.g. 1.0 = 1%)
   */
  async compare(snapshotName, nativeImage, maxDiffPercent = 1.0) {
    const pngPath = path.join(this.baselineDir, `${snapshotName}.png`);
    const bitmap = nativeImage.toBitmap();
    const size = nativeImage.getSize();
    const totalPixels = size.width * size.height;

    if (!fs.existsSync(pngPath)) {
      // First run: save baseline screenshot
      fs.writeFileSync(pngPath, nativeImage.toPNG());
      return {
        isNew: true,
        passed: true,
        diffPercent: 0,
        message: `Saved initial baseline for "${snapshotName}".`
      };
    }

    // Load baseline image through Electron NativeImage
    const { nativeImage: electronNativeImage } = require('electron');
    const baselineImage = electronNativeImage.createFromPath(pngPath);
    const baselineBitmap = baselineImage.toBitmap();
    const baseSize = baselineImage.getSize();

    if (size.width !== baseSize.width || size.height !== baseSize.height) {
      return {
        passed: false,
        diffPercent: 100,
        message: `Image dimensions differ: ${size.width}x${size.height} vs baseline ${baseSize.width}x${baseSize.height}`
      };
    }

    let diffPixels = 0;
    const len = Math.min(bitmap.length, baselineBitmap.length);

    for (let i = 0; i < len; i += 4) {
      const bDiff = Math.abs(bitmap[i] - baselineBitmap[i]);
      const gDiff = Math.abs(bitmap[i + 1] - baselineBitmap[i + 1]);
      const rDiff = Math.abs(bitmap[i + 2] - baselineBitmap[i + 2]);

      // Pixel is considered different if any channel exceeds tolerance
      if (rDiff > 12 || gDiff > 12 || bDiff > 12) {
        diffPixels++;
      }
    }

    const diffPercent = (diffPixels / totalPixels) * 100;
    const passed = diffPercent <= maxDiffPercent;

    if (!passed) {
      // Save diff png for inspection
      const diffOutPath = path.join(this.diffDir, `${snapshotName}_diff.png`);
      fs.writeFileSync(diffOutPath, nativeImage.toPNG());
    }

    return {
      passed,
      diffPercent: Math.round(diffPercent * 100) / 100,
      diffPixels,
      totalPixels,
      message: passed
        ? `Snapshot "${snapshotName}" matched baseline within ${diffPercent.toFixed(2)}% (limit: ${maxDiffPercent}%).`
        : `Snapshot "${snapshotName}" failed visual regression: ${diffPercent.toFixed(2)}% pixels differ (limit: ${maxDiffPercent}%).`
    };
  }
}

module.exports = { VisualRegressionHarness };
