import fs from 'fs';
import path from 'path';

export const STORAGE_UPLOADS_ROOT = path.resolve(process.cwd(), 'storage', 'uploads');
export const LEGACY_UPLOADS_ROOT = path.resolve(process.cwd(), 'public', 'uploads');
export const MAX_INLINE_FILE_DATA_BYTES = 10 * 1024 * 1024; // 10 MB inline fallback cap

export const DOCUMENT_SAFE_SELECT = {
  id: true,
  name: true,
  type: true,
  url: true,
  filePath: true,
  mimeType: true,
  status: true,
  version: true,
  ocrData: true,
  expiryDate: true,
  comments: true,
  companyId: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function stripDataUrlPrefix(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const commaIdx = trimmed.indexOf(',');
  const payload =
    trimmed.startsWith('data:') && commaIdx !== -1
      ? trimmed.slice(commaIdx + 1).trim()
      : trimmed;
  return payload || null;
}

export function encodeDocumentBase64Fallback(buffer: Buffer): string | null {
  if (!buffer || buffer.length === 0 || buffer.length > MAX_INLINE_FILE_DATA_BYTES) {
    return null;
  }
  return buffer.toString('base64');
}

export function decodeDocumentBase64Fallback(fileData?: string | null): Buffer | null {
  const base64Payload = stripDataUrlPrefix(fileData);
  if (!base64Payload) return null;
  const decoded = Buffer.from(base64Payload, 'base64');
  return decoded.length > 0 ? decoded : null;
}

export function sniffBufferMimeType(buffer: Buffer, fallbackMime: string): string {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return fallbackMime;
}

const EXT_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
};

export function sanitizeUploadFilename(filename: string): string {
  const base = path.basename(filename || 'document').trim() || 'document';
  return base.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function inferMimeType(filename: string, providedMime?: string | null): string {
  const ext = path.extname(filename || '').toLowerCase();
  if (ext && EXT_TO_MIME[ext]) {
    return EXT_TO_MIME[ext];
  }
  const cleanProvided = (providedMime || '').trim().toLowerCase();
  if (cleanProvided && cleanProvided !== 'application/octet-stream') {
    return cleanProvided;
  }
  return 'application/octet-stream';
}

function isWithinDirectory(candidate: string, allowedRoot: string): boolean {
  const resolvedCandidate = path.resolve(candidate);
  const resolvedRoot = path.resolve(allowedRoot);
  return (
    resolvedCandidate === resolvedRoot ||
    resolvedCandidate.startsWith(resolvedRoot + path.sep)
  );
}

export async function saveOriginalDocumentFile(
  _companyId: string,
  documentId: string,
  filename: string,
  buffer: Buffer
): Promise<{ relativePath: string; absolutePath: string; diskSaved: boolean }> {
  const safeFileName = `${documentId}_${sanitizeUploadFilename(filename)}`;
  const targetDir = path.join(process.cwd(), 'storage', 'uploads');
  const absolutePath = path.join(targetDir, safeFileName);
  const relativePath = path.posix.join('storage', 'uploads', safeFileName);

  try {
    await fs.promises.mkdir(targetDir, { recursive: true });
    await fs.promises.writeFile(absolutePath, buffer);
    return { relativePath, absolutePath, diskSaved: true };
  } catch (err) {
    console.warn('Disk document write skipped (using PostgreSQL fileData fallback):', err);
    return { relativePath, absolutePath, diskSaved: false };
  }
}

export function resolveDocumentDiskPath(doc: {
  filePath?: string | null;
  url?: string | null;
  ocrData?: string | null;
}): string | null {
  const candidates: Array<{ abs: string; root: string }> = [];

  if (doc.filePath) {
    if (path.isAbsolute(doc.filePath)) {
      candidates.push({
        abs: path.resolve(doc.filePath),
        root: STORAGE_UPLOADS_ROOT,
      });
    }
    candidates.push({
      abs: path.join(process.cwd(), doc.filePath),
      root: STORAGE_UPLOADS_ROOT,
    });
    candidates.push({
      abs: path.join(STORAGE_UPLOADS_ROOT, path.basename(doc.filePath)),
      root: STORAGE_UPLOADS_ROOT,
    });
  }

  if (doc.ocrData) {
    try {
      const parsed = JSON.parse(doc.ocrData);
      if (parsed?.storagePath) {
        candidates.push({
          abs: path.join(process.cwd(), String(parsed.storagePath)),
          root: STORAGE_UPLOADS_ROOT,
        });
      }
    } catch {
      // Ignore invalid ocrData JSON
    }
  }

  if (doc.url && doc.url.startsWith('/uploads/')) {
    const relFromUploads = doc.url.slice('/uploads/'.length);
    candidates.push({
      abs: path.resolve(LEGACY_UPLOADS_ROOT, relFromUploads),
      root: LEGACY_UPLOADS_ROOT,
    });
  }

  for (const cand of candidates) {
    if (isWithinDirectory(cand.abs, cand.root) && fs.existsSync(cand.abs)) {
      return cand.abs;
    }
  }

  return null;
}

export async function removeDocumentDiskFile(doc: {
  filePath?: string | null;
  url?: string | null;
  ocrData?: string | null;
}): Promise<void> {
  const target = resolveDocumentDiskPath(doc);
  if (target) {
    try {
      await fs.promises.unlink(target);
    } catch {
      // Ignore non-critical cleanup failure
    }
  }
}
