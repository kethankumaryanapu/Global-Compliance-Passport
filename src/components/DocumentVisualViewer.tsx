'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FileText,
  Loader2,
  Maximize2,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface DocumentVisualViewerProps {
  doc: {
    id?: string;
    name?: string;
    url?: string;
    filePath?: string | null;
    mimeType?: string | null;
    ocrData?: string | null;
  } | null;
  heightClass?: string;
}

type DetectedKind = 'image' | 'pdf' | 'text' | 'unknown';

function detectFileKind(doc: DocumentVisualViewerProps['doc']): DetectedKind {
  if (!doc) return 'unknown';
  const mime = (doc.mimeType || '').toLowerCase();
  const nameOrPath = `${doc.name || ''} ${doc.filePath || ''} ${doc.url || ''}`.toLowerCase();

  if (
    mime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp)(\?.*)?$/i.test(nameOrPath)
  ) {
    return 'image';
  }
  if (mime.includes('pdf') || /\.pdf(\?.*)?$/i.test(nameOrPath)) {
    return 'pdf';
  }
  if (mime.startsWith('text/') || /\.txt(\?.*)?$/i.test(nameOrPath)) {
    return 'text';
  }
  return 'unknown';
}

export default function DocumentVisualViewer({
  doc,
  heightClass = 'h-[520px]',
}: DocumentVisualViewerProps) {
  const [zoom, setZoom] = useState<number>(100);
  const [rotation, setRotation] = useState<number>(0);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [loadingText, setLoadingText] = useState<boolean>(false);

  // Drag-to-pan state when zoomed > 100%
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number; left: number; top: number }>({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
  });

  const streamUrl = doc?.id ? `/api/documents/${doc.id}/file` : doc?.url || '';
  const kind = detectFileKind(doc);

  useEffect(() => {
    setZoom(100);
    setRotation(0);
    setLoadError(null);
    setTextPreview(null);
    setLightboxOpen(false);
  }, [doc?.id, streamUrl]);

  useEffect(() => {
    if (!doc || kind !== 'text' || !streamUrl) return;
    let active = true;
    const loadTxt = async () => {
      try {
        setLoadingText(true);
        setLoadError(null);
        const res = await fetch(streamUrl, { cache: 'no-store' });
        if (!active) return;
        if (!res.ok) {
          let errMsg = 'Original text credential file could not be loaded.';
          try {
            const j = await res.json();
            if (j?.message) errMsg = j.message;
          } catch {
            // ignore non-json
          }
          setLoadError(errMsg);
          return;
        }
        const txt = await res.text();
        if (active) setTextPreview(txt);
      } catch {
        if (active) setLoadError('Failed to stream plain-text credential.');
      } finally {
        if (active) setLoadingText(false);
      }
    };
    loadTxt();
    return () => {
      active = false;
    };
  }, [doc, kind, streamUrl]);

  if (!doc || !streamUrl) {
    return (
      <div className="rounded-2xl border border-dashed border-border/50 bg-zinc-950/40 p-8 text-center text-sm text-muted-foreground">
        No original uploaded file is linked to this document.
      </div>
    );
  }

  const zoomIn = () => setZoom((z) => Math.min(300, z + 25));
  const zoomOut = () => setZoom((z) => Math.max(50, z - 25));
  const resetView = () => {
    setZoom(100);
    setRotation(0);
  };
  const rotate90 = () => setRotation((r) => (r + 90) % 360);

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (zoom <= 100 || !scrollContainerRef.current) return;
    setDragging(true);
    dragOrigin.current = {
      x: e.clientX,
      y: e.clientY,
      left: scrollContainerRef.current.scrollLeft,
      top: scrollContainerRef.current.scrollTop,
    };
  };

  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragging || !scrollContainerRef.current) return;
    const dx = e.clientX - dragOrigin.current.x;
    const dy = e.clientY - dragOrigin.current.y;
    scrollContainerRef.current.scrollLeft = dragOrigin.current.left - dx;
    scrollContainerRef.current.scrollTop = dragOrigin.current.top - dy;
  };

  const stopDrag = () => setDragging(false);

  const renderToolbar = (inModal = false) => (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-indigo-400/15 bg-[#090e1f]/90 backdrop-blur-xl rounded-t-2xl">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-xs font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 shrink-0">
          {kind === 'image' ? 'Image Scan' : kind === 'pdf' ? 'PDF File' : 'Text Credential'}
        </span>
        <span className="text-sm font-mono text-slate-200 truncate max-w-[220px]" title={doc.name}>
          {doc.name || 'Original Credential'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {kind === 'image' && (
          <>
            <button
              type="button"
              onClick={zoomOut}
              disabled={zoom <= 50}
              className="p-1.5 rounded-lg border border-indigo-400/20 bg-[#0d142a] hover:bg-indigo-500/15 hover:border-indigo-400/40 text-slate-200 disabled:opacity-40 transition-colors"
              title="Zoom Out (-25%)"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="text-[13px] font-mono font-bold text-slate-200 px-1.5 min-w-[46px] text-center">
              {zoom}%
            </span>
            <button
              type="button"
              onClick={zoomIn}
              disabled={zoom >= 300}
              className="p-1.5 rounded-lg border border-indigo-400/20 bg-[#0d142a] hover:bg-indigo-500/15 hover:border-indigo-400/40 text-slate-200 disabled:opacity-40 transition-colors"
              title="Zoom In (+25%)"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={resetView}
              className="px-2 py-1 rounded-lg border border-indigo-400/20 bg-[#0d142a] hover:bg-indigo-500/15 hover:border-indigo-400/40 text-xs font-bold text-slate-200 transition-colors"
              title="Reset Zoom & Rotation"
            >
              100%
            </button>
            <button
              type="button"
              onClick={rotate90}
              className="p-1.5 rounded-lg border border-indigo-400/20 bg-[#0d142a] hover:bg-indigo-500/15 hover:border-indigo-400/40 text-slate-200 transition-colors"
              title="Rotate 90°"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          </>
        )}

        {!inModal && (kind === 'image' || kind === 'pdf') && (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-400/40 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 text-xs font-bold transition-colors"
            title="Full-Screen Lightbox"
          >
            <Maximize2 className="h-3 w-3" />
            <span>Full Screen</span>
          </button>
        )}

        <a
          href={streamUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-400/20 bg-[#0d142a] hover:bg-indigo-500/15 text-slate-200 text-xs font-bold transition-colors"
          title="Open Original in New Tab"
        >
          <span>New Tab</span>
          <ExternalLink className="h-3 w-3" />
        </a>

        {inModal && (
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="p-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 transition-colors"
            title="Close Full Screen"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );

  const renderBody = (inModal = false) => {
    const boxHeight = inModal ? 'h-[78vh]' : heightClass;

    if (loadError) {
      return (
        <div className={`${boxHeight} flex flex-col items-center justify-center p-8 text-center space-y-3 bg-zinc-950/60`}>
          <AlertTriangle className="h-8 w-8 text-amber-400" />
          <p className="text-sm font-bold text-foreground">Original File Unavailable</p>
          <p className="text-[13px] text-muted-foreground max-w-md">{loadError}</p>
        </div>
      );
    }

    if (kind === 'image') {
      return (
        <div
          ref={!inModal ? scrollContainerRef : undefined}
          onMouseDown={!inModal ? onMouseDown : undefined}
          onMouseMove={!inModal ? onMouseMove : undefined}
          onMouseUp={!inModal ? stopDrag : undefined}
          onMouseLeave={!inModal ? stopDrag : undefined}
          className={`${boxHeight} overflow-auto bg-[radial-gradient(rgba(129,140,248,0.16)_1px,transparent_1px)] [background-size:16px_16px] bg-[#060914] p-4 flex items-center justify-center ${
            zoom > 100 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : ''
          }`}
        >
          <div
            className="flex items-center justify-center transition-all duration-150"
            style={{
              width: zoom === 100 ? '100%' : `${zoom}%`,
              minWidth: zoom > 100 ? `${zoom}%` : undefined,
            }}
          >
            <img
              src={streamUrl}
              alt={doc.name || 'Uploaded Document'}
              onError={() =>
                setLoadError(
                  'Failed to load image stream from server. The startup may need to re-upload this credential.'
                )
              }
              draggable={false}
              style={{
                transform: `rotate(${rotation}deg)`,
              }}
              className={`rounded-xl shadow-2xl border border-white/10 select-none transition-transform duration-150 object-contain ${
                zoom === 100 ? (inModal ? 'max-h-[72vh] w-auto' : 'max-h-[470px] w-auto') : 'w-full h-auto'
              }`}
            />
          </div>
        </div>
      );
    }

    if (kind === 'pdf') {
      return (
        <div className={`${boxHeight} bg-zinc-950`}>
          <iframe
            src={streamUrl}
            title={doc.name || 'PDF Credential'}
            className="w-full h-full border-0 bg-zinc-900"
          />
        </div>
      );
    }

    if (kind === 'text') {
      return (
        <div className={`${boxHeight} overflow-auto bg-zinc-950/90 p-5 space-y-3`}>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold">
            <FileText className="h-3.5 w-3.5" />
            <span>Plain-Text Credential (Legacy Text Format)</span>
          </div>
          {loadingText ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-8">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading plain-text credential...</span>
            </div>
          ) : (
            <pre className="rounded-xl bg-black/70 border border-border/40 p-4 text-sm font-mono text-zinc-200 whitespace-pre-wrap leading-relaxed">
              {textPreview || 'No text content returned.'}
            </pre>
          )}
        </div>
      );
    }

    return (
      <div className={`${boxHeight} bg-zinc-950 p-4 flex flex-col items-center justify-center gap-3`}>
        <FileText className="h-8 w-8 text-primary" />
        <p className="text-sm text-muted-foreground">
          Preview not natively supported — open raw file in a new tab.
        </p>
        <a
          href={streamUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold"
        >
          <span>Open Original File</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    );
  };

  return (
    <>
      <div className="rounded-2xl border border-indigo-400/20 bg-[#060914]/90 overflow-hidden shadow-[0_14px_35px_rgba(2,5,18,0.75)]">
        {renderToolbar(false)}
        {renderBody(false)}
      </div>

      {lightboxOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-6xl rounded-3xl border border-indigo-400/25 bg-[#070913] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
            {renderToolbar(true)}
            {renderBody(true)}
          </div>
        </div>
      )}
    </>
  );
}
