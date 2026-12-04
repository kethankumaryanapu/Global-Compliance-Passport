'use client';

import { useEffect, useRef } from 'react';

interface OrbitCurve {
  cx: number;
  cy: number;
  ux: number;
  uy: number;
  vx: number;
  vy: number;
  c2x: number;
  s2x: number;
  c2y: number;
  s2y: number;
}

interface AnchorNode {
  nx: number;
  ny: number;
  ring: 'primary' | 'secondary';
  theta: number;
  phaseOffset: number;
}

// Calibrated directly from public/hero-bg.png pixel dimensions (1671x941)
const GLOBE = {
  gx: 0.7469,
  gy: 0.502,
  grx: 0.2142,
  gry: 0.3586,
};

// Wide lower-left to upper-right tilted ring (1.68 px RMSE)
const PRIMARY_RING: OrbitCurve = {
  cx: 0.688919,
  cy: 0.404606,
  ux: 0.271839,
  uy: -0.213601,
  vx: 0.031193,
  vy: 0.12518,
  c2x: 0.001051,
  s2x: 0.032463,
  c2y: -0.035779,
  s2y: -0.008405,
};

// Upper-left to mid-right tilted ring wrapping around right limb (4.44 px RMSE)
const SECONDARY_RING: OrbitCurve = {
  cx: 0.721185,
  cy: 0.435703,
  ux: 0.258732,
  uy: 0.084507,
  vx: -0.012959,
  vy: 0.125116,
  c2x: 0,
  s2x: 0,
  c2y: 0,
  s2y: 0,
};

// Calibrated orbital node positions on the artwork (IN, SG, US, EU / Atlantic hubs)
const ANCHOR_NODES: AnchorNode[] = [
  { nx: 0.5102, ny: 0.6527, ring: 'primary', theta: 2.2515, phaseOffset: 0.0 },
  { nx: 0.967, ny: 0.264, ring: 'primary', theta: 0.548, phaseOffset: 1.4 },
  { nx: 0.8668, ny: 0.1506, ring: 'primary', theta: 5.6898, phaseOffset: 2.8 },
  { nx: 0.4777, ny: 0.4876, ring: 'primary', theta: 3.7455, phaseOffset: 4.1 },
  { nx: 0.5544, ny: 0.2818, ring: 'secondary', theta: 3.9636, phaseOffset: 2.1 },
];

const TAU = Math.PI * 2;
const PRIMARY_ORB_COUNT = 3;
const SECONDARY_ORB_COUNT = 2;
const PRIMARY_PERIOD_SEC = 11;
const SECONDARY_PERIOD_SEC = 15;
const TRAIL_POINTS = 16;
const TRAIL_ARC_RAD = 0.44;

function sampleCurve(curve: OrbitCurve, theta: number): { nx: number; ny: number } {
  const c1 = Math.cos(theta);
  const s1 = Math.sin(theta);
  const c2 = Math.cos(theta * 2);
  const s2 = Math.sin(theta * 2);

  return {
    nx: curve.cx + curve.ux * c1 + curve.vx * s1 + curve.c2x * c2 + curve.s2x * s2,
    ny: curve.cy + curve.uy * c1 + curve.vy * s1 + curve.c2y * c2 + curve.s2y * s2,
  };
}

function normalizedGlobeDistanceSq(nx: number, ny: number): number {
  const dx = (nx - GLOBE.gx) / GLOBE.grx;
  const dy = (ny - GLOBE.gy) / GLOBE.gry;
  return dx * dx + dy * dy;
}

function angularDistance(a: number, b: number): number {
  const diff = Math.abs((((a - b) % TAU) + TAU) % TAU);
  return Math.min(diff, TAU - diff);
}

function computeOrbVisual(nx: number, ny: number, theta: number, baseRadiusPx: number) {
  const z = Math.sin(theta); // >= 0 front hemisphere, < 0 back hemisphere
  const distSq = normalizedGlobeDistanceSq(nx, ny);

  if (z >= 0) {
    const scale = 1.0 + 0.35 * z;
    const opacity = 0.8 + 0.2 * z;
    return {
      z,
      radius: baseRadiusPx * scale,
      opacity,
      occlusionFactor: 1,
    };
  }

  // Back hemisphere shrinks (0.55x..0.80x) and dims (0.12..0.30)
  const scale = 0.55 + 0.25 * (1 + z);
  const backOpacity = 0.3 + 0.18 * z;

  // Smooth limb occlusion into the back of the 3D sphere (opacity -> 0.04 inside globe)
  let occlusionFactor = 1;
  if (distSq <= 1.04) {
    const t = Math.max(0, Math.min(1, (distSq - 0.9) / 0.14));
    occlusionFactor = 0.04 / backOpacity + (1 - 0.04 / backOpacity) * t;
  }

  return {
    z,
    radius: baseRadiusPx * scale,
    opacity: Math.max(0.04, backOpacity * occlusionFactor),
    occlusionFactor,
  };
}

export default function GlobeOrbitAnimation() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    let cssWidth = 0;
    let cssHeight = 0;
    let rafId: number | null = null;
    let elapsedSec = 0;
    let lastFrameMs = performance.now();

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cssWidth = rect.width;
      cssHeight = rect.height;
      canvas.width = Math.max(1, Math.round(cssWidth * dpr));
      canvas.height = Math.max(1, Math.round(cssHeight * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (timeSec: number, isReducedMotion = false) => {
      if (cssWidth < 1 || cssHeight < 1) return;
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      // Stage container already matches hero-bg.png's exact native aspect ratio (1671:941)
      const toPx = (nx: number, ny: number) => ({
        x: nx * cssWidth,
        y: ny * cssHeight,
      });

      const baseScale = Math.max(0.45, Math.min(1.2, Math.min(cssWidth, cssHeight) / 860));
      const primarySpeed = TAU / PRIMARY_PERIOD_SEC;
      const secondarySpeed = -(TAU / SECONDARY_PERIOD_SEC);

      const primaryThetas = Array.from({ length: PRIMARY_ORB_COUNT }, (_, i) => {
        return (((timeSec * primarySpeed + (i * TAU) / PRIMARY_ORB_COUNT) % TAU) + TAU) % TAU;
      });
      const secondaryThetas = Array.from({ length: SECONDARY_ORB_COUNT }, (_, i) => {
        return (
          (((timeSec * secondarySpeed + 0.8 + (i * TAU) / SECONDARY_ORB_COUNT) % TAU) + TAU) % TAU
        );
      });

      // 1. Subtle breathing compliance verification node pulses on ring anchors
      for (const node of ANCHOR_NODES) {
        const ringThetas = node.ring === 'primary' ? primaryThetas : secondaryThetas;
        let orbBoost = 0;
        if (!isReducedMotion) {
          for (const tOrb of ringThetas) {
            const d = angularDistance(tOrb, node.theta);
            if (d < 0.35 && Math.sin(tOrb) >= -0.25) {
              orbBoost = Math.max(orbBoost, 1 - d / 0.35);
            }
          }
        }

        const breath = isReducedMotion ? 0.35 : 0.5 + 0.5 * Math.sin(timeSec * 1.9 + node.phaseOffset);
        const alpha = Math.min(0.75, 0.25 + 0.4 * breath + 0.2 * orbBoost);
        const p = toPx(node.nx, node.ny);
        const haloR = (8.5 + 3.5 * breath + 4 * orbBoost) * baseScale;

        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, haloR);
        glow.addColorStop(0, `rgba(204, 251, 241, ${alpha * 0.85})`);
        glow.addColorStop(0.45, `rgba(45, 212, 191, ${alpha * 0.45})`);
        glow.addColorStop(1, 'rgba(16, 185, 129, 0)');

        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, haloR, 0, TAU);
        ctx.fill();
      }

      if (isReducedMotion) return;

      // 2. Collect all orbs and sort back-to-front (z ascending) for true 3D depth layering
      const orbs = [
        ...primaryThetas.map((theta) => ({
          curve: PRIMARY_RING,
          theta,
          direction: 1 as const,
          baseRadiusPx: 3.1 * baseScale,
          z: Math.sin(theta),
        })),
        ...secondaryThetas.map((theta) => ({
          curve: SECONDARY_RING,
          theta,
          direction: -1 as const,
          baseRadiusPx: 2.7 * baseScale,
          z: Math.sin(theta),
        })),
      ].sort((a, b) => a.z - b.z);

      for (const orb of orbs) {
        const headNorm = sampleCurve(orb.curve, orb.theta);
        const vis = computeOrbVisual(headNorm.nx, headNorm.ny, orb.theta, orb.baseRadiusPx);
        const headPx = toPx(headNorm.nx, headNorm.ny);

        // Draw tapering comet trail behind orb along exact ellipse path
        if (vis.opacity > 0.08) {
          const maxTrailAlpha = vis.z >= 0 ? 0.55 : 0.22 * vis.occlusionFactor;
          for (let i = TRAIL_POINTS; i >= 1; i--) {
            const frac = i / TRAIL_POINTS;
            const tTrail = orb.theta - orb.direction * frac * TRAIL_ARC_RAD;
            const normPt = sampleCurve(orb.curve, tTrail);
            const zTrail = Math.sin(tTrail);
            if (zTrail < 0 && normalizedGlobeDistanceSq(normPt.nx, normPt.ny) <= 0.98) {
              continue;
            }
            const pt = toPx(normPt.nx, normPt.ny);
            const fade = Math.pow(1 - frac, 1.6);
            const segAlpha = maxTrailAlpha * fade;
            const segRadius = Math.max(0.75, vis.radius * (0.14 + 0.72 * (1 - frac)));

            ctx.fillStyle = `rgba(45, 212, 191, ${segAlpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, segRadius, 0, TAU);
            ctx.fill();
          }
        }

        // Radial emerald-cyan glow halo (#2DD4BF / #10B981)
        const haloRadius = vis.radius * (vis.z >= 0 ? 4.4 : 3.0);
        const halo = ctx.createRadialGradient(
          headPx.x,
          headPx.y,
          0,
          headPx.x,
          headPx.y,
          haloRadius
        );
        halo.addColorStop(0, `rgba(204, 251, 241, ${(vis.opacity * 0.95).toFixed(3)})`);
        halo.addColorStop(0.28, `rgba(45, 212, 191, ${(vis.opacity * 0.72).toFixed(3)})`);
        halo.addColorStop(0.62, `rgba(16, 185, 129, ${(vis.opacity * 0.28).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(16, 185, 129, 0)');

        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(headPx.x, headPx.y, haloRadius, 0, TAU);
        ctx.fill();

        // Crisp circular white-mint core (#CCFBF1)
        ctx.fillStyle = `rgba(204, 251, 241, ${Math.min(1, vis.opacity * 1.05).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(headPx.x, headPx.y, vis.radius, 0, TAU);
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      if (!document.hidden && !reducedMotionQuery.matches) {
        const dt = Math.min(0.1, Math.max(0, (now - lastFrameMs) / 1000));
        elapsedSec += dt;
        drawFrame(elapsedSec, false);
        lastFrameMs = now;
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const startOrRenderStatic = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (reducedMotionQuery.matches) {
        drawFrame(0, true);
        return;
      }
      if (!document.hidden) {
        lastFrameMs = performance.now();
        drawFrame(elapsedSec, false);
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleResize = () => {
      syncSize();
      drawFrame(reducedMotionQuery.matches ? 0 : elapsedSec, reducedMotionQuery.matches);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else {
        startOrRenderStatic();
      }
    };

    syncSize();
    startOrRenderStatic();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    resizeObserver?.observe(canvas);
    window.addEventListener('resize', handleResize);
    document.addEventListener('visibilitychange', handleVisibility);
    reducedMotionQuery.addEventListener('change', startOrRenderStatic);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
      reducedMotionQuery.removeEventListener('change', startOrRenderStatic);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none select-none opacity-80"
    />
  );
}
