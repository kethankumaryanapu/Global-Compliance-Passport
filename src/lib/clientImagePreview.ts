'use client';

/**
 * Generates a compact JPEG preview data URL (max width 1400px, quality 0.85)
 * for image uploads so PostgreSQL stores a fast preview fallback while preserving
 * the raw original file for cryptographic hashing and magic-byte forensics.
 */
export async function generateImagePreviewDataUrl(
  file: File,
  maxWidth = 1400
): Promise<{ previewDataUrl: string; previewMimeType: string } | null> {
  if (typeof window === 'undefined') return null;

  const isImage =
    file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name);
  if (!isImage) return null;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return null;

    const scale = srcW > maxWidth ? maxWidth / srcW : 1;
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Flatten transparent PNGs onto white background before JPEG export
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const previewDataUrl = canvas.toDataURL('image/jpeg', 0.85);
    if (!previewDataUrl || !previewDataUrl.startsWith('data:image/jpeg;base64,')) {
      return null;
    }
    return {
      previewDataUrl,
      previewMimeType: 'image/jpeg',
    };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
