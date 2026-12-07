import fs from 'fs';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth';
import { db } from '@/lib/db';
import {
  decodeDocumentBase64Fallback,
  inferMimeType,
  resolveDocumentDiskPath,
  sanitizeUploadFilename,
  sniffBufferMimeType,
} from '@/lib/documentStorage';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const cookieStore = await cookies();
    const token = cookieStore.get('session')?.value;

    if (!token) {
      return NextResponse.json({ message: 'Unauthorized: Session missing' }, { status: 401 });
    }

    const payload = await verifyToken(token);
    if (!payload) {
      return NextResponse.json({ message: 'Unauthorized: Invalid session' }, { status: 401 });
    }

    const doc = await db.document.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        url: true,
        filePath: true,
        fileData: true,
        mimeType: true,
        ocrData: true,
        companyId: true,
      },
    });

    if (!doc) {
      return NextResponse.json({ message: 'Document record not found.' }, { status: 404 });
    }

    // Strict access guard: only ADMIN or owning STARTUP may stream raw document files
    const isAdmin = payload.role === 'ADMIN';
    const isOwningStartup =
      payload.role === 'STARTUP' && Boolean(payload.companyId) && payload.companyId === doc.companyId;

    if (!isAdmin && !isOwningStartup) {
      return NextResponse.json(
        { message: 'Forbidden: Only Admin or owning Startup can access this credential file.' },
        { status: 403 }
      );
    }

    let fileBuffer: Buffer | null = null;
    let servedFromDb = false;

    // 1. Prioritize PostgreSQL fileData fallback (survives ephemeral container restarts)
    if (doc.fileData && doc.fileData.trim()) {
      fileBuffer = decodeDocumentBase64Fallback(doc.fileData);
      servedFromDb = Boolean(fileBuffer);
    }

    // 2. Fallback to local disk storage (supports both flat storage/uploads and legacy paths)
    let resolvedDiskPath: string | null = null;
    if (!fileBuffer) {
      resolvedDiskPath = resolveDocumentDiskPath(doc);
      if (resolvedDiskPath) {
        fileBuffer = await fs.promises.readFile(resolvedDiskPath);
      }
    }

    // 3. Return 404 only when BOTH PostgreSQL fileData and local disk file are missing
    if (!fileBuffer) {
      return NextResponse.json(
        {
          message:
            'Original document file missing on disk and no database fallback was stored. Please ask the startup to re-upload if visual inspection is required.',
          code: 'FILE_NOT_FOUND_ON_DISK',
        },
        { status: 404 }
      );
    }

    const inferredMime = inferMimeType(resolvedDiskPath || doc.name, doc.mimeType);
    const contentType = servedFromDb
      ? doc.mimeType || sniffBufferMimeType(fileBuffer, inferredMime)
      : inferredMime;
    const safeDownloadName = sanitizeUploadFilename(doc.name);

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(fileBuffer.length),
        'Content-Disposition': `inline; filename="${safeDownloadName}"`,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error: any) {
    console.error('Stream document file error:', error);
    return NextResponse.json(
      { message: error?.message || 'Failed to read original document file.' },
      { status: 500 }
    );
  }
}
