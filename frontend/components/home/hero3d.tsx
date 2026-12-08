'use client';

import { useEffect, useRef } from 'react';

/** Scene backdrop: a field of light flowing in 3D. Rows of particles ride slow, overlapping waves
 *  and recede to a horizon, joined into ribbons, while bright pulses travel up the field like people
 *  moving along a path. Plain 2D canvas with hand-rolled perspective, so there is no 3D library and
 *  nothing to download. Pauses when off screen or in a background tab, leans gently towards a mouse
 *  pointer, and draws a single still frame when the visitor prefers reduced motion. */

const SKY = '56, 189, 248';
const CYAN = '24, 216, 244';
const YELLOW = '255, 230, 0';
const NEAR = 0.55; // depth of the closest row
const FAR = 5.2; // depth of the row at the horizon
const SPAN = 3.4; // half-width of the field in world units
const CAMERA = 0.62; // camera height above the field

/** Height of the surface at a point and time: three waves crossing at different speeds. */
const wave = (x: number, z: number, t: number) =>
  0.24 * Math.sin(x * 1.5 + t * 0.8) * Math.cos(z * 1.2 - t * 0.5) + 0.14 * Math.sin((x + z) * 2.3 - t * 1.1) + 0.07 * Math.cos(x * 3.4 - z * 1.7 + t * 1.5);

/** `horizon` lays the field along the bottom of its scene (hero, end card);
 *  `side` keeps it low and to the right so text on the left stays clear. */
export function Hero3d({ view = 'horizon' }: { view?: 'horizon' | 'side' }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const small = window.matchMedia('(max-width: 600px)').matches;
    const cols = small ? 44 : 84;
    const rows = small ? 26 : 38;
    // Rows bunch towards the viewer so the near field is dense and the horizon stays light.
    const depths = Array.from({ length: rows }, (_, r) => NEAR + (FAR - NEAR) * Math.pow(r / (rows - 1), 1.7));
    const pulses = Array.from({ length: small ? 8 : 16 }, (_, i) => ({ x: (((i * 0.618) % 1) * 2 - 1) * SPAN * 0.8, offset: (i * 0.37) % 1, speed: 0.07 + (i % 4) * 0.025 }));

    let width = 0, height = 0, focal = 0, cx = 0, horizon = 0;
    let raf = 0, visible = true, last = 0, t = 4;
    const lean = { x: 0, y: 0, tx: 0, ty: 0 };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth; height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      focal = Math.max(width * 0.42, height * 0.7);
      cx = view === 'side' ? width * 0.68 : width / 2;
      horizon = height * (view === 'side' ? 0.6 : small ? 0.6 : 0.56);
      if (still) draw();
    };

    const q = { x: 0, y: 0 };
    const project = (x: number, y: number, z: number) => { q.x = cx + (x - lean.x * 0.5) * focal / z; q.y = horizon + lean.y * 14 + (CAMERA - y) * focal / z; };
    // In the side view the field fades out towards the left, where the scene's text sits.
    const reveal = (x: number) => (view === 'side' ? Math.max(0, Math.min(1, (x / width - 0.2) / 0.45)) : 1);

    function draw() {
      ctx!.clearRect(0, 0, width, height);

      // Glow along the horizon, so the field reads as lit from behind.
      const glow = ctx!.createLinearGradient(0, horizon - height * 0.16, 0, horizon + height * 0.2);
      glow.addColorStop(0, `rgba(${SKY}, 0)`); glow.addColorStop(0.45, `rgba(${CYAN}, 0.3)`); glow.addColorStop(1, `rgba(${SKY}, 0)`);
      ctx!.fillStyle = glow;
      if (view !== 'side') ctx!.fillRect(0, horizon - height * 0.16, width, height * 0.36);

      // Far rows first, so nearer ones draw over them.
      for (let r = rows - 1; r >= 0; r--) {
        const z = depths[r];
        const fade = Math.pow(1 - r / (rows - 1), 0.8); // near rows are brighter
        const size = Math.max(1.2, 4.8 / z);
        ctx!.beginPath();
        let pen = false;
        for (let c = 0; c < cols; c++) {
          const x = (c / (cols - 1) * 2 - 1) * SPAN * (0.55 + z * 0.3); // widen with depth to fill the frame
          const y = wave(x, z, t);
          project(x, y, z);
          if (q.x < -20 || q.x > width + 20 || q.y > height + 20) { pen = false; continue; }
          if (pen) ctx!.lineTo(q.x, q.y); else ctx!.moveTo(q.x, q.y);
          pen = true;
          const lift = Math.max(0, Math.min(1, (y + 0.45) / 0.9)); // crests glow, troughs dim
          ctx!.globalAlpha = Math.min(1, (0.28 + fade * 0.72) * (0.4 + lift * 0.8)) * reveal(q.x);
          ctx!.fillStyle = `rgb(${lift > 0.62 ? CYAN : SKY})`;
          ctx!.fillRect(q.x - size / 2, q.y - size / 2, size, size);
        }
        // Every other row is drawn as a ribbon.
        if (r % 2 === 0) { ctx!.globalAlpha = (0.1 + fade * 0.3) * (view === 'side' ? 0.6 : 1); ctx!.strokeStyle = `rgb(${CYAN})`; ctx!.lineWidth = 1.2; ctx!.stroke(); }
      }

      // Pulses travelling up the field towards the horizon.
      for (const p of pulses) {
        const k = (p.offset + (still ? 0.35 : t * p.speed)) % 1;
        const z = NEAR + 0.3 + (FAR - NEAR - 0.6) * k;
        const x = p.x * (0.55 + z * 0.3) / (0.55 + FAR * 0.3) + Math.sin(t * 0.3 + p.offset * 9) * 0.12;
        project(x, wave(x, z, t) + 0.04, z);
        if (q.x < 0 || q.x > width || q.y > height) continue;
        const a = Math.sin(Math.PI * k) * reveal(q.x); // fade in near the viewer and out at the horizon
        const s = Math.max(1.6, 7 / z);
        ctx!.fillStyle = `rgb(${YELLOW})`;
        ctx!.globalAlpha = 0.28 * a; ctx!.beginPath(); ctx!.arc(q.x, q.y, s * 3.6, 0, Math.PI * 2); ctx!.fill();
        ctx!.globalAlpha = a; ctx!.beginPath(); ctx!.arc(q.x, q.y, s, 0, Math.PI * 2); ctx!.fill();
      }
      ctx!.globalAlpha = 1;
    }

    const frame = (now: number) => {
      raf = 0;
      t += Math.min((now - (last || now)) / 1000, 0.05);
      last = now;
      lean.x += (lean.tx - lean.x) * 0.05; lean.y += (lean.ty - lean.y) * 0.05;
      draw();
      if (visible && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const play = () => { if (!still && !raf && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };

    const onMove = (e: PointerEvent) => { lean.tx = e.clientX / window.innerWidth - 0.5; lean.ty = e.clientY / window.innerHeight - 0.5; };
    const sizes = new ResizeObserver(resize);
    const seen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; play(); });

    resize();
    sizes.observe(canvas);
    if (still) return () => sizes.disconnect();

    seen.observe(canvas);
    document.addEventListener('visibilitychange', play);
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (fine) window.addEventListener('pointermove', onMove, { passive: true });
    play();
    return () => {
      cancelAnimationFrame(raf);
      sizes.disconnect(); seen.disconnect();
      document.removeEventListener('visibilitychange', play);
      window.removeEventListener('pointermove', onMove);
    };
  }, [view]);

  return <canvas ref={ref} className={`hero-3d hero-3d-${view}`} aria-hidden="true" />;
}
