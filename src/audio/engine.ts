import { SR } from './dsp';
import { getSettings, onSettingsChange } from '../settings';

declare const __WORKER_SRC__: string | undefined;

export interface PlayOpts {
  /** 0..1 relative loudness. */
  volume?: number;
  /** Playback-rate multiplier (pitch). */
  rate?: number;
  /** Random pitch spread, e.g. 0.05 = +-5%. */
  jitter?: number;
  /** World position for a 3D-placed sound; omit for a flat (UI / own-body) sound. */
  pos?: [number, number, number];
}

/** Sounds rendered up front (in a worker) right after the first click so gameplay never waits. */
const PRELOAD = [
  'ark-hum',
  'ark-wind',
  'ark-liftoff',
  'ark-land',
  'ark-ramp',
  'ark-creak',
  'ark-rain',
  'ark-splash',
  'radio-call',
  'ui-click',
  'ui-notify',
  'step-dust',
  'step-grass',
  'step-rock',
  'step-metal',
  'step-water',
  'step-dust-run',
  'land',
  'pickup-small',
  'pickup-heavy',
  'place-item',
  'build-snap',
  'build-remove',
  'hatch',
  'craft-complete',
  'warn-low-air',
  'alert-low',
  'alert-critical',
  'reclaim-beam',
  'bee-buzz',
  'drone-whirr',
  'hopper-chirp',
  'hopper-hop',
  'hen-cluck',
  'hen-flap',
  'glimmer-yip',
  'glimmer-snuffle',
  'glimmer-warble',
  'glimmer-hum',
  'glimmer-step',
  'glimmer-whistle',
  'puffram-hum',
  'puffram-huff',
  'puffram-pop',
  'puffram-munch',
  'puffram-sneeze',
  'puffram-snip',
  'skerry-bark',
  'skerry-coo',
  'skerry-slap',
  'skerry-splash',
  'skimsail-chirp',
  'skimsail-coo',
  'skimsail-flutter',
  'torch-click',
  'dig-stroke',
  'cache-open',
  'destroyer-shred',
  'kitchen-sizzle',
  'pry',
  'seed-plant',
  'bloom-growth',
  'stage-up',
  'amb-ruined-day',
  'amb-frost-day',
  'amb-frost-night',
  'amb-frost-thaw',
  'amb-ruined-night',
  'amb-recovering-day',
  'amb-restored-day',
  'amb-restored-dusk',
  'amb-restored-night',
  'amb-habitat',
];
const MUSIC = ['music-wonder', 'music-hope', 'music-heroic'];

function makeWorker(): Worker {
  if (typeof __WORKER_SRC__ === 'string' && __WORKER_SRC__)
    return new Worker(URL.createObjectURL(new Blob([__WORKER_SRC__], { type: 'text/javascript' })));
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
}

interface Loop {
  id: string;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

/**
 * The game's audio engine. One shared AudioContext with buses:
 *   sfx / ambience / ui -> effects -> master      music -> musicBus -> master
 * Pausing mutes and stops everything from the game world but leaves the UI bus alive, so menu clicks
 * still sound while the game is paused.
 */
/** Cut-off of the world's sounds under water, and in the open air. */
const MUFFLED_HZ = 620;
const OPEN_HZ = 20000;

class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private fxBus!: GainNode;
  private worldBus!: GainNode; // sfx + ambience: muted while paused
  private ambBus!: GainNode;
  private muffle!: BiquadFilterNode;
  private submerged = false;
  private worker: Worker | null = null;
  private meter: AnalyserNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private pending = new Map<string, Promise<AudioBuffer>>();
  private waiting = new Map<string, (c: Float32Array[]) => void>();
  private last = new Map<string, number>();
  private paused = false;
  /** Counters for tests and debugging. */
  stats = { played: 0, ids: new Map<string, number>() };

  // loops
  private amb: Loop[] = [];
  private ambTarget: { id: string; level: number }[] = [];
  // music
  private musicSrc: AudioBufferSourceNode | null = null;
  private musicId = '';
  private musicStart = 0;
  private musicOffset = 0;
  private musicWanted = false;
  private musicTimer = 0;
  private musicEver = false;
  private lastMusic = '';

  constructor() {
    const arm = () => this.unlock();
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, arm, { capture: true });
    // any button / [data-sfx] click anywhere (menus included) gets a soft click
    addEventListener(
      'click',
      (e) => {
        const el = (e.target as Element | null)?.closest?.(
          'button, [data-sfx], .slot, [role="button"], select',
        );
        if (!el) return;
        const id = (el as HTMLElement).dataset?.sfx;
        if (id === 'none') return;
        this.play(id || 'ui-click', { volume: 0.7, jitter: 0.03 });
      },
      { capture: true },
    );
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
    // Other systems may pause audio without importing this module.
    addEventListener('game-pause', (e) =>
      this.setPaused(!!(e as CustomEvent<{ paused: boolean }>).detail?.paused),
    );
    onSettingsChange(() => this.applyVolumes());
  }

  /** Create/resume the context. Must run inside a user gesture the first time (listeners arm this). */
  unlock() {
    if (!this.ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC({ latencyHint: 'interactive' });
      const c = this.ctx;
      this.master = c.createGain();
      this.musicBus = c.createGain();
      this.fxBus = c.createGain();
      this.worldBus = c.createGain();
      this.ambBus = c.createGain();
      const comp = c.createDynamicsCompressor(); // safety limiter: nothing should ever get loud
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      // everything from the world goes through this filter, so ducking your head under water muffles it
      this.muffle = c.createBiquadFilter();
      this.muffle.type = 'lowpass';
      this.muffle.frequency.value = this.submerged ? MUFFLED_HZ : OPEN_HZ;
      this.worldBus.connect(this.muffle).connect(this.fxBus);
      this.ambBus.connect(this.worldBus);
      this.fxBus.connect(this.master);
      this.musicBus.connect(this.master);
      this.master.connect(comp).connect(c.destination);
      this.meter = c.createAnalyser();
      this.meter.fftSize = 1024;
      comp.connect(this.meter);
      this.applyVolumes();
      this.worker = makeWorker();
      this.worker.onmessage = (e: MessageEvent<{ id: string; chs: Float32Array[] }>) =>
        this.waiting.get(e.data.id)?.(e.data.chs);
      for (const id of PRELOAD) void this.load(id);
    }
    if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
    // first unlock only: later key presses and clicks must not cut the quiet gap between tracks short
    if (this.musicWanted && !this.musicSrc && !this.paused && !this.musicTimer && !this.musicEver)
      this.scheduleMusic(45 + Math.random() * 45);
  }

  /** Head under water: the world sounds dull and close. */
  setSubmerged(on: boolean) {
    if (on === this.submerged) return;
    this.submerged = on;
    if (this.ctx)
      this.muffle.frequency.setTargetAtTime(on ? MUFFLED_HZ : OPEN_HZ, this.ctx.currentTime, 0.08);
  }

  /** Peak output level 0..1 right now (for tests and debugging). */
  level(): number {
    if (!this.meter) return 0;
    const d = new Float32Array(this.meter.fftSize);
    this.meter.getFloatTimeDomainData(d);
    return d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  }
  get loaded() {
    return this.buffers.size;
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const s = getSettings();
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.master, t, 0.03);
    this.fxBus.gain.setTargetAtTime(s.sfx, t, 0.03);
    this.musicBus.gain.setTargetAtTime(s.music * 0.7, t, 0.03);
  }

  /** Decode / render a sound once and cache it. */
  load(id: string): Promise<AudioBuffer> {
    const hit = this.buffers.get(id);
    if (hit) return Promise.resolve(hit);
    const pend = this.pending.get(id);
    if (pend) return pend;
    const ctx = this.ctx;
    if (!ctx) return Promise.reject(new Error('audio locked'));
    const p = id.startsWith('music-')
      ? fetch(`${import.meta.env?.BASE_URL ?? '/'}audio/music/${id}.mp3`)
          .then((r) => {
            if (!r.ok) throw new Error('missing ' + id);
            return r.arrayBuffer();
          })
          .then((ab) => ctx.decodeAudioData(ab))
      : new Promise<AudioBuffer>((resolve) => {
          this.waiting.set(id, (c) => {
            const ab = ctx.createBuffer(c.length, c[0].length, SR);
            c.forEach((ch, i) => ab.copyToChannel(ch as Float32Array<ArrayBuffer>, i));
            resolve(ab);
          });
          this.worker!.postMessage(id);
        });
    const q = p.then((ab) => {
      this.buffers.set(id, ab);
      return ab;
    });
    q.catch(() => this.pending.delete(id));
    this.pending.set(id, q);
    return q;
  }

  /** Fire a one-shot. Safe to call before audio is unlocked (it is simply skipped). */
  play(id: string, o: PlayOpts = {}) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const isUi = id.startsWith('ui-');
    if (this.paused && !isUi) return;
    const buf = this.buffers.get(id);
    if (!buf) {
      void this.load(id).catch(() => {});
      return;
    }
    const now = ctx.currentTime;
    if (now - (this.last.get(id) ?? -1) < 0.04) return; // never stack the same sound within 40 ms
    this.last.set(id, now);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const j = o.jitter ?? 0;
    src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * j);
    const g = ctx.createGain();
    g.gain.value = o.volume ?? 1;
    src.connect(g);
    let tail: AudioNode = g;
    if (o.pos) {
      const p = ctx.createPanner();
      p.panningModel = 'equalpower';
      p.distanceModel = 'inverse';
      p.refDistance = 3;
      p.rolloffFactor = 1.2;
      p.maxDistance = 80;
      p.positionX.value = o.pos[0];
      p.positionY.value = o.pos[1];
      p.positionZ.value = o.pos[2];
      g.connect(p);
      tail = p;
    }
    tail.connect(isUi ? this.fxBus : this.worldBus);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
    };
    src.start();
    this.stats.played++;
    this.stats.ids.set(id, (this.stats.ids.get(id) ?? 0) + 1);
  }

  // ---- held loops (a tool's hum while the trigger is down) -------------------------------------
  private held = new Map<string, Loop>();
  /**
   * Start or keep a looping sound while `on` is true and fade it out when it turns false. Call every frame;
   * volume and rate glide to the new values, so pitch can follow progress.
   */
  sustain(id: string, on: boolean, o: { volume?: number; rate?: number } = {}) {
    const ctx = this.ctx;
    const cur = this.held.get(id);
    if (!ctx || ctx.state !== 'running' || this.paused) on = false;
    if (!on) {
      if (!cur || !ctx) return;
      this.held.delete(id);
      const t = ctx.currentTime;
      cur.gain.gain.cancelScheduledValues(t);
      cur.gain.gain.setTargetAtTime(0, t, 0.05);
      try {
        cur.src.stop(t + 0.4);
      } catch {
        /* ended */
      }
      cur.src.onended = () => {
        cur.src.disconnect();
        cur.gain.disconnect();
      };
      return;
    }
    if (!ctx) return;
    const t = ctx.currentTime;
    const vol = o.volume ?? 1;
    const rate = o.rate ?? 1;
    if (cur) {
      cur.gain.gain.setTargetAtTime(vol, t, 0.08);
      cur.src.playbackRate.setTargetAtTime(rate, t, 0.12);
      return;
    }
    const buf = this.buffers.get(id);
    if (!buf) {
      void this.load(id).catch(() => {});
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(vol, t, 0.03);
    src.connect(gain).connect(this.worldBus);
    src.start(0, Math.random() * buf.duration);
    this.held.set(id, { id, src, gain });
    this.stats.played++;
    this.stats.ids.set(id, (this.stats.ids.get(id) ?? 0) + 1);
  }

  /** Keep the 3D listener on the camera. Call once per frame. */
  listener(pos: { x: number; y: number; z: number }, fwd: { x: number; y: number; z: number }) {
    const l = this.ctx?.listener;
    if (!l || !l.positionX) return;
    l.positionX.value = pos.x;
    l.positionY.value = pos.y;
    l.positionZ.value = pos.z;
    l.forwardX.value = fwd.x;
    l.forwardY.value = fwd.y;
    l.forwardZ.value = fwd.z;
    l.upX.value = 0;
    l.upY.value = 1;
    l.upZ.value = 0;
  }

  // ---- ambience: a few looping layers, each fading to a target level ---------------------------
  /** Set the ambience mix, e.g. [{id:'amb-ruined-day', level:1}, {id:'amb-habitat', level:0.4}]. */
  setAmbience(mix: { id: string; level: number }[]) {
    this.ambTarget = mix;
    this.syncAmbience();
  }
  private syncAmbience() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const want = this.paused ? [] : this.ambTarget;
    for (const w of want) {
      let l = this.amb.find((a) => a.id === w.id);
      if (!l) {
        const buf = this.buffers.get(w.id);
        if (!buf) {
          void this.load(w.id)
            .then(() => this.syncAmbience())
            .catch(() => {});
          continue;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(gain).connect(this.ambBus);
        src.start(0, Math.random() * buf.duration);
        l = { id: w.id, src, gain };
        this.amb.push(l);
      }
      l.gain.gain.setTargetAtTime(w.level * 0.4, t, 2.5);
    }
    for (const l of [...this.amb]) {
      if (want.some((w) => w.id === l.id)) continue;
      l.gain.gain.setTargetAtTime(0, t, this.paused ? 0.05 : 1.6);
      this.amb = this.amb.filter((a) => a !== l);
      setTimeout(
        () => {
          try {
            l.src.stop();
          } catch {
            /* ended */
          }
          l.src.disconnect();
        },
        this.paused ? 400 : 8000,
      );
    }
  }

  // ---- music: one track at a time with long quiet gaps between ---------------------------------
  startMusic() {
    this.musicWanted = true;
    if (this.ctx && !this.musicSrc && !this.paused) this.scheduleMusic(45 + Math.random() * 45);
  }
  stopMusic() {
    this.musicWanted = false;
    clearTimeout(this.musicTimer);
    this.killMusic(1);
  }
  private killMusic(fade: number) {
    const src = this.musicSrc;
    if (!src || !this.ctx) return;
    this.musicSrc = null;
    src.onended = null;
    try {
      src.stop(this.ctx.currentTime + fade);
    } catch {
      /* ended */
    }
  }
  private scheduleMusic(delaySec: number) {
    clearTimeout(this.musicTimer);
    this.musicEver = true;
    this.musicTimer = window.setTimeout(() => {
      this.musicTimer = 0;
      void this.playMusic();
    }, delaySec * 1000);
  }
  private async playMusic(resumeAt = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.musicWanted || this.paused || this.musicSrc) return;
    const id =
      resumeAt && this.musicId
        ? this.musicId
        : (MUSIC.filter((m) => m !== this.lastMusic)[Math.floor(Math.random() * 2)] ?? MUSIC[0]);
    let buf: AudioBuffer;
    try {
      buf = await this.load(id);
    } catch {
      return;
    }
    if (this.paused || this.musicSrc || !this.musicWanted) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(1, ctx.currentTime + 4);
    src.connect(g).connect(this.musicBus);
    this.musicId = id;
    this.lastMusic = id;
    this.musicStart = ctx.currentTime - resumeAt;
    src.start(0, resumeAt);
    this.musicSrc = src;
    src.onended = () => {
      if (this.musicSrc !== src) return;
      this.musicSrc = null;
      this.musicOffset = 0;
      this.musicId = '';
      // music comes and goes: three to six quiet minutes between tracks
      if (this.musicWanted && !this.paused) this.scheduleMusic(180 + Math.random() * 180);
    };
  }
  get musicPlaying() {
    return !!this.musicSrc;
  }

  // ---- pause -----------------------------------------------------------------------------------
  /** Pause: game sounds and music stop (music remembers its place); UI clicks keep working. */
  setPaused(p: boolean) {
    if (p === this.paused) return;
    this.paused = p;
    const ctx = this.ctx;
    if (p) {
      clearTimeout(this.musicTimer);
      this.musicTimer = 0;
      if (ctx && this.musicSrc) {
        this.musicOffset = ctx.currentTime - this.musicStart;
        this.killMusic(0.05);
      }
      this.worldBus?.gain.setTargetAtTime(0, ctx?.currentTime ?? 0, 0.02);
      for (const id of [...this.held.keys()]) this.sustain(id, false);
    } else {
      this.worldBus?.gain.setTargetAtTime(1, ctx?.currentTime ?? 0, 0.05);
      if (this.musicWanted) {
        if (this.musicId && this.musicOffset > 0) void this.playMusic(this.musicOffset);
        else if (!this.musicTimer) this.scheduleMusic(120 + Math.random() * 120);
      }
    }
    this.syncAmbience();
  }
  get isPaused() {
    return this.paused;
  }
}

export const audio = new AudioEngine();
