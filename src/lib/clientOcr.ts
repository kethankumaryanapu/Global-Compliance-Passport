'use client';

/**
 * Browser-side OCR preprocessing & Tesseract.js text extraction.
 * Uses a dedicated high-contrast grayscale canvas (leaving full-color preview
 * generation untouched) so pale guilloche/security patterns drop to white and
 * text remains sharp without relying on filename hints.
 */
export async function extractBrowserDocumentText(
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  if (typeof window === 'undefined' || !file) return '';

  const lowerName = (file.name || '').toLowerCase();
  const isText = file.type === 'text/plain' || lowerName.endsWith('.txt');
  if (isText) {
    onProgress?.(45);
    const txt = await file.text();
    onProgress?.(55);
    return txt || '';
  }

  const isImage =
    file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(lowerName);
  if (!isImage) {
    // PDFs and other binary streams are parsed directly on the server
    onProgress?.(50);
    return '';
  }

  const objectUrl = URL.createObjectURL(file);
  let worker: Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>> | null = null;

  try {
    onProgress?.(12);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed for OCR'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return '';

    // Scale proportionally to max width 1600px (upscale tiny scans for clearer glyphs)
    let scale = 1;
    if (srcW > 1600) {
      scale = 1600 / srcW;
    } else if (srcW < 1000) {
      scale = Math.min(2, 1400 / srcW);
    }

    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const ocrCanvas = document.createElement('canvas');
    ocrCanvas.width = targetW;
    ocrCanvas.height = targetH;
    const ctx = ocrCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return '';

    // Solid white background before drawing RGBA/transparent images
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // High-contrast luminance grayscale conversion
    const imageData = ctx.getImageData(0, 0, targetW, targetH);
    const pixels = imageData.data;
    for (let i = 0; i < pixels.length; i += 4) {
      const lum = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      let bw: number;
      if (lum >= 182) {
        bw = 255;
      } else if (lum <= 118) {
        bw = 0;
      } else {
        bw = Math.round(((lum - 118) / 64) * 255);
      }
      pixels[i] = bw;
      pixels[i + 1] = bw;
      pixels[i + 2] = bw;
      pixels[i + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);

    onProgress?.(25);
    const { createWorker } = await import('tesseract.js');
    worker = await createWorker('eng', 1, {
      logger: (m: { status?: string; progress?: number }) => {
        if (m.status === 'recognizing text' && typeof m.progress === 'number') {
          const pct = Math.min(55, Math.round(25 + m.progress * 30));
          onProgress?.(pct);
        }
      },
    });

    const result = await worker.recognize(ocrCanvas);
    onProgress?.(55);
    return result?.data?.text || '';
  } catch (err) {
    console.warn('Browser OCR preprocessing warning:', err);
    return '';
  } finally {
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // Ignore worker termination error
      }
    }
    URL.revokeObjectURL(objectUrl);
  }
}
