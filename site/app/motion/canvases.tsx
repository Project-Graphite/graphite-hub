import { useEffect, useRef } from 'react';
import { useMotion, useMotionMode } from './motion';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
}

interface Star {
  x: number;
  y: number;
  heading: number;
  speed: number;
  leanX: number;
  leanY: number;
}

type Point = { x: number; y: number } | null;

const REACH = 110;
const SHADES = 8;

const frames = new Set<() => void>();
let handle = 0;
let watching = false;

function tick() {
  handle = 0;
  for (const draw of frames) {
    draw();
  }
  schedule();
}

function schedule() {
  if (!handle && frames.size > 0 && !document.hidden) {
    handle = requestAnimationFrame(tick);
  }
}

export function onFrame(draw: () => void) {
  if (!watching) {
    watching = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        cancelAnimationFrame(handle);
        handle = 0;
      } else {
        schedule();
      }
    });
  }
  frames.add(draw);
  schedule();
  return () => {
    frames.delete(draw);
    if (frames.size === 0) {
      cancelAnimationFrame(handle);
      handle = 0;
    }
  };
}

function scale() {
  return Math.min(devicePixelRatio || 1, 2);
}

function trackPointer(
  target: HTMLElement,
  element: HTMLCanvasElement,
  dpr: number,
  set: (point: Point) => void,
) {
  const move = (event: Event) => {
    const { clientX, clientY } = event as PointerEvent;
    const box = element.getBoundingClientRect();
    set({ x: (clientX - box.left) * dpr, y: (clientY - box.top) * dpr });
  };
  const leave = () => set(null);
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerleave', leave);
  return () => {
    target.removeEventListener('pointermove', move);
    target.removeEventListener('pointerleave', leave);
  };
}

export function Backdrop() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drift = useRef<(seconds: number, pointer: Point) => void>(undefined);
  const mode = useMotionMode('backdrop');
  const shown = mode !== 'off';

  useEffect(() => {
    const element = canvas.current;
    if (!element) {
      return;
    }
    const context = element.getContext('2d')!;
    const dpr = scale();
    const reach = REACH * dpr;
    let width = 0;
    let height = 0;
    let columns = 0;
    let rows = 0;
    let stars: Star[] = [];
    let heads = new Int32Array(0);
    let links = new Int32Array(0);
    let cells = new Int32Array(0);
    const paint = () => {
      heads.fill(-1);
      stars.forEach((star, index) => {
        const column = Math.floor((star.x + star.leanX + reach) / reach);
        const row = Math.floor((star.y + star.leanY + reach) / reach);
        cells[index] =
          Math.min(rows - 1, Math.max(0, row)) * columns +
          Math.min(columns - 1, Math.max(0, column));
        links[index] = heads[cells[index]];
        heads[cells[index]] = index;
      });
      const shades = Array.from({ length: SHADES }, () => new Path2D());
      stars.forEach((star, index) => {
        const ax = star.x + star.leanX;
        const ay = star.y + star.leanY;
        const column = cells[index] % columns;
        const row = (cells[index] - column) / columns;
        for (let near = Math.max(0, row - 1); near <= Math.min(rows - 1, row + 1); near += 1) {
          for (
            let across = Math.max(0, column - 1);
            across <= Math.min(columns - 1, column + 1);
            across += 1
          ) {
            for (let other = heads[near * columns + across]; other > index; other = links[other]) {
              const bx = stars[other].x + stars[other].leanX;
              const by = stars[other].y + stars[other].leanY;
              const squared = (ax - bx) ** 2 + (ay - by) ** 2;
              if (squared < reach ** 2) {
                const shade =
                  shades[
                    Math.min(SHADES - 1, Math.floor((1 - Math.sqrt(squared) / reach) * SHADES))
                  ];
                shade.moveTo(ax, ay);
                shade.lineTo(bx, by);
              }
            }
          }
        }
      });
      context.clearRect(0, 0, width, height);
      context.lineWidth = dpr;
      shades.forEach((shade, index) => {
        context.strokeStyle = `rgba(232,232,234,${(((index + 0.5) / SHADES) * 0.11).toFixed(3)})`;
        context.stroke(shade);
      });
      context.fillStyle = 'rgba(232,232,234,0.32)';
      context.beginPath();
      for (const star of stars) {
        context.moveTo(star.x + star.leanX + 1.3 * dpr, star.y + star.leanY);
        context.arc(star.x + star.leanX, star.y + star.leanY, 1.3 * dpr, 0, Math.PI * 2);
      }
      context.fill();
    };
    const resize = () => {
      const { clientWidth, clientHeight } = element;
      if (
        clientWidth === 0 ||
        clientHeight === 0 ||
        (width === clientWidth * dpr && height === clientHeight * dpr)
      ) {
        return;
      }
      width = element.width = clientWidth * dpr;
      height = element.height = clientHeight * dpr;
      columns = Math.ceil((width + 2 * reach) / reach);
      rows = Math.ceil((height + 2 * reach) / reach);
      heads = new Int32Array(columns * rows);
      stars = Array.from(
        {
          length: Math.round(
            Math.min(140, Math.max(24, (clientWidth * clientHeight) / 13000)) *
              (1 + (2 * REACH) / clientWidth) *
              (1 + (2 * REACH) / clientHeight),
          ),
        },
        () => ({
          x: Math.random() * (width + 2 * reach) - reach,
          y: Math.random() * (height + 2 * reach) - reach,
          heading: Math.random() * Math.PI * 2,
          speed: (4 + Math.random() * 6) * dpr,
          leanX: 0,
          leanY: 0,
        }),
      );
      links = new Int32Array(stars.length);
      cells = new Int32Array(stars.length);
      paint();
    };
    resize();
    addEventListener('resize', resize);
    drift.current = (seconds, pointer) => {
      const ease = 1 - Math.exp(-3 * seconds);
      for (const star of stars) {
        star.heading += (Math.random() - 0.5) * Math.sqrt(seconds);
        star.x =
          ((star.x + Math.cos(star.heading) * star.speed * seconds + width + 3 * reach) %
            (width + 2 * reach)) -
          reach;
        star.y =
          ((star.y + Math.sin(star.heading) * star.speed * seconds + height + 3 * reach) %
            (height + 2 * reach)) -
          reach;
        const dx = pointer ? pointer.x - star.x : 0;
        const dy = pointer ? pointer.y - star.y : 0;
        const pull = Math.max(0, 1 - Math.hypot(dx, dy) / (240 * dpr)) * 0.25;
        star.leanX += (dx * pull - star.leanX) * ease;
        star.leanY += (dy * pull - star.leanY) * ease;
      }
      paint();
    };
    return () => removeEventListener('resize', resize);
  }, [shown]);

  useEffect(() => {
    if (mode !== 'moving') {
      return;
    }
    let pointer: Point = null;
    let last = performance.now();
    const untrack = trackPointer(document.documentElement, canvas.current!, scale(), (point) => {
      pointer = point;
    });
    const stop = onFrame(() => {
      const now = performance.now();
      drift.current!(Math.min((now - last) / 1000, 0.05), pointer);
      last = now;
    });
    return () => {
      stop();
      untrack();
    };
  }, [mode]);

  return shown && <canvas ref={canvas} className="backdrop" aria-hidden="true" />;
}

export function Mark({ text }: { text?: string } = {}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const allowed = useMotion('mark');

  useEffect(() => {
    const element = canvas.current;
    if (!element) {
      return;
    }
    const context = element.getContext('2d')!;
    const dpr = scale();
    const size = Math.round(element.clientWidth * dpr);
    element.width = element.height = size;
    const stencil = document.createElement('canvas');
    stencil.width = stencil.height = size;
    const pen = stencil.getContext('2d')!;
    pen.strokeStyle = '#fff';
    pen.fillStyle = '#fff';
    if (text) {
      pen.font = `700 ${Math.round(size * 0.46)}px ${getComputedStyle(element).fontFamily}`;
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillText(text, size / 2, size / 2, size * 0.9);
    } else {
      const unit = (size * 0.78) / 46;
      pen.setTransform(
        unit,
        0,
        0,
        unit,
        (size - 36 * unit) / 2 + 3 * unit,
        (size - 46 * unit) / 2 + 3 * unit,
      );
      pen.lineWidth = 6;
      pen.lineCap = 'round';
      pen.lineJoin = 'round';
      pen.beginPath();
      pen.moveTo(5.62, 25);
      pen.lineTo(0, 40);
      pen.moveTo(24.38, 25);
      pen.lineTo(30, 40);
      pen.stroke();
      pen.beginPath();
      pen.moveTo(15, 0);
      pen.lineTo(8.25, 18);
      pen.lineTo(21.75, 18);
      pen.closePath();
      pen.fill();
      pen.stroke();
    }
    const pixels = pen.getImageData(0, 0, size, size).data;
    const step = Math.max(3, Math.round(2.8 * dpr));
    const points: Particle[] = [];
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        if (pixels[(y * size + x) * 4 + 3] > 128) {
          points.push({
            x: allowed ? Math.random() * size : x,
            y: allowed ? Math.random() * size : y,
            tx: x,
            ty: y,
            vx: 0,
            vy: 0,
          });
        }
      }
    }
    let pointer: Point = null;
    const draw = () => {
      context.clearRect(0, 0, size, size);
      context.fillStyle = '#e8e8ea';
      for (const point of points) {
        if (allowed) {
          point.vx += (point.tx - point.x) * 0.05;
          point.vy += (point.ty - point.y) * 0.05;
          if (pointer) {
            const dx = point.x - pointer.x;
            const dy = point.y - pointer.y;
            const distance = Math.hypot(dx, dy) || 1;
            if (distance < 70 * dpr) {
              const push = ((70 * dpr - distance) / (70 * dpr)) * 3.5 * dpr;
              point.vx += (dx / distance) * push;
              point.vy += (dy / distance) * push;
            }
          }
          point.vx *= 0.78;
          point.vy *= 0.78;
          point.x += point.vx;
          point.y += point.vy;
        }
        context.fillRect(point.x, point.y, 1.6 * dpr, 1.6 * dpr);
      }
    };
    if (!allowed) {
      draw();
      return;
    }
    const untrack = trackPointer(element, element, dpr, (point) => {
      pointer = point;
    });
    const stop = onFrame(draw);
    return () => {
      stop();
      untrack();
    };
  }, [allowed, text]);

  return <canvas ref={canvas} aria-hidden="true" />;
}
