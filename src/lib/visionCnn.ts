export interface ElaForensicsResult {
  tamperingScore: number; // 0-100
  isTampered: boolean;
  maxBlockAnomaly: number;
  meanEla: number;
  heatmapDataUrl: string;
  summary: string;
}

export interface ScanFeatureMetrics {
  meanLuminance: number;
  contrastStd: number;
  edgeDensity: number;
  asymmetryIndex: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image"));
    img.src = src;
  });
}

/**
 * Computes Error Level Analysis (ELA) + 3x3 Laplacian high-pass convolution
 * on an uploaded bill/prescription image in the browser.
 */
export async function runBrowserElaForensics(file: File): Promise<ElaForensicsResult> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });

  const size = 256;
  const origImg = await loadImage(dataUrl);

  const c1 = document.createElement("canvas");
  c1.width = size;
  c1.height = size;
  const ctx1 = c1.getContext("2d")!;
  ctx1.drawImage(origImg, 0, 0, size, size);
  const origData = ctx1.getImageData(0, 0, size, size).data;

  // Re-compress at 90% JPEG quality to measure compression residual
  const recompressedUrl = c1.toDataURL("image/jpeg", 0.9);
  const recompImg = await loadImage(recompressedUrl);
  const c2 = document.createElement("canvas");
  c2.width = size;
  c2.height = size;
  const ctx2 = c2.getContext("2d")!;
  ctx2.drawImage(recompImg, 0, 0, size, size);
  const recompData = ctx2.getImageData(0, 0, size, size).data;

  // Compute amplified ELA residual map & 8x8 macroblock variance
  const heatmapCanvas = document.createElement("canvas");
  heatmapCanvas.width = size;
  heatmapCanvas.height = size;
  const hCtx = heatmapCanvas.getContext("2d")!;
  const hImg = hCtx.createImageData(size, size);

  const elaGray = new Float32Array(size * size);
  let totalEla = 0;

  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    const dr = Math.abs(origData[idx] - recompData[idx]);
    const dg = Math.abs(origData[idx + 1] - recompData[idx + 1]);
    const db = Math.abs(origData[idx + 2] - recompData[idx + 2]);
    const diff = (dr + dg + db) / 3;
    elaGray[i] = diff;
    totalEla += diff;

    const amp = Math.min(255, diff * 14);
    hImg.data[idx] = Math.min(255, amp * 1.4);
    hImg.data[idx + 1] = Math.max(0, 220 - amp);
    hImg.data[idx + 2] = Math.max(40, 180 - amp);
    hImg.data[idx + 3] = 255;
  }
  hCtx.putImageData(hImg, 0, 0);

  const meanEla = totalEla / (size * size);

  // 3x3 Laplacian convolution energy per 16x16 block to spot localized spliced text/numbers
  const blockMeans: number[] = [];
  for (let by = 0; by < size; by += 16) {
    for (let bx = 0; bx < size; bx += 16) {
      let bSum = 0;
      for (let y = by + 1; y < by + 15; y++) {
        for (let x = bx + 1; x < bx + 15; x++) {
          const p = y * size + x;
          const lap = Math.abs(
            4 * elaGray[p] - elaGray[p - 1] - elaGray[p + 1] - elaGray[p - size] - elaGray[p + size]
          );
          bSum += lap;
        }
      }
      blockMeans.push(bSum / 196);
    }
  }

  const globalBlockAvg = blockMeans.reduce((a, b) => a + b, 0) / Math.max(1, blockMeans.length);
  const maxBlock = Math.max(...blockMeans);
  const maxBlockAnomaly = globalBlockAvg > 0.05 ? Number((maxBlock / globalBlockAvg).toFixed(2)) : 1;

  // High localized anomaly ratio indicates spliced digits/dates
  const rawScore = Math.round(Math.min(96, Math.max(4, (maxBlockAnomaly - 1.4) * 18 + meanEla * 1.8)));
  const isTampered = rawScore >= 58;

  return {
    tamperingScore: rawScore,
    isTampered,
    maxBlockAnomaly,
    meanEla: Number(meanEla.toFixed(2)),
    heatmapDataUrl: heatmapCanvas.toDataURL("image/png"),
    summary: isTampered
      ? `ELA + Laplacian convolution detected localized compression anomaly (${maxBlockAnomaly}x baseline) — possible edited amounts or dates.`
      : `ELA residual uniform across document (${maxBlockAnomaly}x max block variance) — no obvious pixel splicing detected.`,
  };
}

/** Extracts normalized spatial convolution features from a medical scan image. */
export async function extractScanConvolutionFeatures(file: File): Promise<{
  base64: string;
  mimeType: string;
  metrics: ScanFeatureMetrics;
}> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read scan"));
    reader.readAsDataURL(file);
  });

  const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
  const img = await loadImage(dataUrl);
  const size = 224; // Standard MobileNet/DenseNet input tensor size
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, size, size);
  const px = ctx.getImageData(0, 0, size, size).data;

  const gray = new Float32Array(size * size);
  let sum = 0;
  let leftSum = 0;
  let rightSum = 0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = y * size + x;
      const idx = p * 4;
      const lum = (0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2]) / 255;
      gray[p] = lum;
      sum += lum;
      if (x < size / 2) leftSum += lum;
      else rightSum += lum;
    }
  }

  const n = size * size;
  const meanLuminance = sum / n;
  let sqDiff = 0;
  let edgeSum = 0;

  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const p = y * size + x;
      sqDiff += (gray[p] - meanLuminance) ** 2;
      const gx = -gray[p - size - 1] + gray[p - size + 1] - 2 * gray[p - 1] + 2 * gray[p + 1] - gray[p + size - 1] + gray[p + size + 1];
      const gy = -gray[p - size - 1] - 2 * gray[p - size] - gray[p - size + 1] + gray[p + size - 1] + 2 * gray[p + size] + gray[p + size + 1];
      edgeSum += Math.sqrt(gx * gx + gy * gy);
    }
  }

  const contrastStd = Math.sqrt(sqDiff / n);
  const edgeDensity = edgeSum / n;
  const asymmetryIndex = Math.abs(leftSum - rightSum) / (n / 2);

  return {
    base64,
    mimeType: file.type || "image/jpeg",
    metrics: {
      meanLuminance: Number(meanLuminance.toFixed(3)),
      contrastStd: Number(contrastStd.toFixed(3)),
      edgeDensity: Number(edgeDensity.toFixed(3)),
      asymmetryIndex: Number(asymmetryIndex.toFixed(3)),
    },
  };
}
