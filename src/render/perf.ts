/**
 * Frame-time overlay, per-pass GPU timing and a one-key preset benchmark.
 * GPU timing uses EXT_disjoint_timer_query_webgl2 where the browser offers it (desktop Chrome usually does);
 * otherwise only CPU frame time is shown.
 */
import * as THREE from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import type { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { QUALITY, QUALITY_ORDER, type QualityName } from './quality';

const RING = 240;

/** Names for the GPU readout. Not `constructor.name`: the built game minifies class names, and they collide. */
function passName(pass: Pass): string {
  if (pass instanceof RenderPass) return 'Render';
  if (pass instanceof GTAOPass) return 'GTAO';
  if (pass instanceof UnrealBloomPass) return 'UnrealBloom';
  if (pass instanceof ShaderPass) return 'Shader';
  if (pass instanceof SMAAPass) return 'SMAA';
  return 'Pass';
}

interface Pending {
  name: string;
  q: WebGLQuery;
}

export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

export function summarize(frames: number[]) {
  const s = [...frames].sort((a, b) => a - b);
  const avg = frames.reduce((a, b) => a + b, 0) / Math.max(1, frames.length);
  return { avgMs: avg, fps: 1000 / avg, p99Ms: percentile(s, 0.99), maxMs: s[s.length - 1] ?? 0 };
}

export class Profiler {
  private frames: number[] = [];
  private lastNow = 0;
  private gl: WebGL2RenderingContext;
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private pending: Pending[] = [];
  /** Smoothed GPU milliseconds per pass. */
  readonly gpuMs = new Map<string, number>();
  cpuRenderMs = 0;
  /** 1 = compact stats, 2 = full detail. The FPS badge itself is always shown. */
  mode: 1 | 2 = 1;
  /** Keep GPU timers running even when the detail view is closed (benchmark). */
  gpuAlways = false;
  readonly gpuName: string;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private el: HTMLElement,
    private badge?: HTMLElement,
  ) {
    this.gl = renderer.getContext() as WebGL2RenderingContext;
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const dbg = this.gl.getExtension('WEBGL_debug_renderer_info');
    this.gpuName = dbg ? String(this.gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown GPU';
  }

  get hasGpuTimers() {
    return !!this.ext;
  }

  /** Wrap every composer pass so each one is timed on the GPU. Call once after the passes exist. */
  instrument(composer: EffectComposer) {
    if (!this.ext) return;
    const ext = this.ext;
    for (const pass of composer.passes) {
      const name = passName(pass);
      const orig = pass.render.bind(pass);
      pass.render = (...args: Parameters<typeof pass.render>) => {
        if ((this.mode < 2 && !this.gpuAlways) || this.pending.length > 24) return orig(...args);
        const q = this.gl.createQuery();
        this.gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        orig(...args);
        this.gl.endQuery(ext.TIME_ELAPSED_EXT);
        this.pending.push({ name, q });
      };
    }
  }

  private poll() {
    if (!this.ext) return;
    const gl = this.gl;
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.pending.length) {
      const p = this.pending[0];
      if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      if (!disjoint) {
        const ms = Number(gl.getQueryParameter(p.q, gl.QUERY_RESULT)) / 1e6;
        const prev = this.gpuMs.get(p.name);
        this.gpuMs.set(p.name, prev === undefined ? ms : prev + (ms - prev) * 0.1);
      }
      gl.deleteQuery(p.q);
    }
  }

  /** Call once per animation frame with the rAF timestamp. */
  tick(now: number) {
    if (this.lastNow) {
      this.frames.push(now - this.lastNow);
      if (this.frames.length > RING) this.frames.shift();
    }
    this.lastNow = now;
    this.poll();
  }

  stats() {
    return summarize(this.frames);
  }

  reset() {
    this.frames = [];
  }

  /** Text for the overlay. `extra` is appended on the full view. */
  render(extra: string) {
    const s = this.stats();
    if (this.badge) {
      // the average alone hides stalls (60 FPS on average can still hitch), so the badge also shows the slowest
      // frame of the last two seconds as a frame rate
      const recent = this.frames.slice(-120);
      const worst = recent.length ? Math.max(...recent) : 0;
      const low = worst > 0 ? Math.min(s.fps, 1000 / worst) : s.fps;
      this.badge.textContent = `${s.fps.toFixed(0)} FPS · low ${low.toFixed(0)}`;
    }
    const i = this.renderer.info;
    let t = `${s.avgMs.toFixed(1)} ms (worst 1%: ${s.p99Ms.toFixed(1)} ms)\n`;
    t += `${i.render.calls} draws · ${(i.render.triangles / 1000).toFixed(0)}k tris`;
    if (this.mode === 2) {
      t += `\nJS render submit ${this.cpuRenderMs.toFixed(1)} ms`;
      if (this.ext) {
        let total = 0;
        t += '\nGPU time per pass:';
        for (const [n, ms] of this.gpuMs) {
          t += `\n  ${n.padEnd(10)} ${ms.toFixed(2)} ms`;
          total += ms;
        }
        t += `\n  ${'total'.padEnd(10)} ${total.toFixed(2)} ms`;
      } else t += '\n(GPU timers not available in this browser)';
      t += `\n${this.gpuName}`;
    }
    t += `\n${extra}`;
    this.el.textContent = t;
  }
}

export interface BenchResult {
  quality: QualityName;
  fps: number;
  avgMs: number;
  p99Ms: number;
  gpuTotalMs: number | null;
}

/**
 * Runs every preset for a few seconds each from wherever the camera is, then reports the numbers.
 * Browsers cap rendering at the display refresh rate, so a result of ~60 (or 144) means "at the cap".
 */
export class Benchmark {
  running = false;
  private step = -1;
  private stepStart = 0;
  private results: BenchResult[] = [];
  private restore: QualityName = 'high';
  onDone: ((text: string) => void) | null = null;

  constructor(
    private prof: Profiler,
    private apply: (q: QualityName) => void,
    private current: () => QualityName,
    private context: () => string,
  ) {}

  start(now: number) {
    if (this.running) return;
    this.running = true;
    this.prof.gpuAlways = true;
    this.results = [];
    this.restore = this.current();
    this.step = -1;
    this.stepStart = now;
    this.next(now);
  }

  private next(now: number) {
    this.step++;
    if (this.step >= QUALITY_ORDER.length) {
      this.running = false;
      this.prof.gpuAlways = false;
      this.apply(this.restore);
      this.onDone?.(this.report());
      return;
    }
    this.apply(QUALITY_ORDER[this.step]);
    this.prof.reset();
    this.prof.gpuMs.clear();
    this.stepStart = now;
  }

  /** Returns a status line while running, or null when idle. */
  tick(now: number): string | null {
    if (!this.running) return null;
    const WARM = 1500;
    const RUN = 5000;
    const t = now - this.stepStart;
    const name = QUALITY[QUALITY_ORDER[this.step]].label;
    if (t < WARM) {
      this.prof.reset();
      return `Benchmark: ${name} warming up…`;
    }
    if (t < WARM + RUN) return `Benchmark: ${name} measuring… ${Math.ceil((WARM + RUN - t) / 1000)}s`;
    const s = this.prof.stats();
    let gpu: number | null = null;
    if (this.prof.hasGpuTimers && this.prof.gpuMs.size)
      gpu = [...this.prof.gpuMs.values()].reduce((a, b) => a + b, 0);
    this.results.push({
      quality: QUALITY_ORDER[this.step],
      fps: s.fps,
      avgMs: s.avgMs,
      p99Ms: s.p99Ms,
      gpuTotalMs: gpu,
    });
    this.next(now);
    return this.running ? `Benchmark: ${name} done` : null;
  }

  report(): string {
    const rows = this.results.map(
      (r) =>
        `${QUALITY[r.quality].label.padEnd(6)} ${r.fps.toFixed(0).padStart(4)} fps  avg ${r.avgMs.toFixed(1)} ms  worst1% ${r.p99Ms.toFixed(1)} ms` +
        (r.gpuTotalMs !== null ? `  GPU ${r.gpuTotalMs.toFixed(1)} ms` : ''),
    );
    return `Regrowth benchmark\n${this.context()}\n${rows.join('\n')}`;
  }
}
