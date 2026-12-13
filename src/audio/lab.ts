import { CATEGORIES, LIBRARY, type SoundDef } from './library';
import { SR, toWav } from './dsp';

/** Sound lab: audition every sound in the library. The worker source is injected by the build. */
declare const __WORKER_SRC__: string | undefined;
/** id -> data URI of a pre-rendered file (set by the standalone build). */
declare const __PRERENDERED__: Record<string, string> | undefined;

const root = document.getElementById('lab')!;
let ctx: AudioContext | null = null;
const cache = new Map<string, AudioBuffer>();
const chans = new Map<string, Float32Array[]>();
let playing: { id: string; src: AudioBufferSourceNode } | null = null;

function makeWorker(): Worker {
  if (typeof __WORKER_SRC__ === 'string' && __WORKER_SRC__) {
    return new Worker(URL.createObjectURL(new Blob([__WORKER_SRC__], { type: 'text/javascript' })));
  }
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
}
const worker = makeWorker();
const waiting = new Map<string, (b: Float32Array[]) => void>();
worker.onmessage = (e: MessageEvent<{ id: string; chs: Float32Array[] }>) =>
  waiting.get(e.data.id)?.(e.data.chs);

async function loadFile(id: string): Promise<AudioBuffer> {
  const url =
    (typeof __PRERENDERED__ !== 'undefined' && __PRERENDERED__?.[id]) ||
    `${import.meta.env?.BASE_URL ?? '/'}audio/music/${id}.mp3`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`missing ${url}; run npm run audio:music`);
  ctx ??= new AudioContext();
  const ab = await ctx.decodeAudioData(await res.arrayBuffer());
  cache.set(id, ab);
  return ab;
}

function render(id: string): Promise<AudioBuffer> {
  const hit = cache.get(id);
  if (hit) return Promise.resolve(hit);
  if (LIBRARY.find((s) => s.id === id)?.category === 'Music') return loadFile(id);
  return new Promise((resolve) => {
    waiting.set(id, (c) => {
      ctx ??= new AudioContext();
      const ab = ctx.createBuffer(c.length, c[0].length, SR);
      c.forEach((ch, i) => ab.copyToChannel(ch as Float32Array<ArrayBuffer>, i));
      cache.set(id, ab);
      chans.set(id, c);
      resolve(ab);
    });
    worker.postMessage(id);
  });
}

let volume = 0.8;
let gain: GainNode | null = null;
function stop() {
  if (playing) {
    try {
      playing.src.stop();
    } catch {
      /* already stopped */
    }
    document.querySelector(`[data-id="${playing.id}"]`)?.classList.remove('on');
    playing = null;
  }
}

async function play(def: SoundDef, card: HTMLElement) {
  ctx ??= new AudioContext();
  await ctx.resume();
  if (playing?.id === def.id) return stop();
  stop();
  card.classList.add('busy');
  const ab = await render(def.id);
  card.classList.remove('busy');
  gain ??= (() => {
    const g = ctx!.createGain();
    g.connect(ctx!.destination);
    return g;
  })();
  gain.gain.value = volume;
  const src = ctx.createBufferSource();
  src.buffer = ab;
  src.loop = !!def.loop;
  src.connect(gain);
  src.onended = () => {
    if (playing?.src === src) {
      card.classList.remove('on');
      playing = null;
    }
  };
  src.start();
  playing = { id: def.id, src };
  card.classList.add('on');
}

async function download(def: SoundDef) {
  await render(def.id);
  if (!chans.has(def.id)) return;
  const blob = new Blob([toWav(chans.get(def.id)!) as BlobPart], { type: 'audio/wav' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${def.id}.wav`;
  a.click();
}

root.innerHTML = `<header><h1>Regrowth sound lab</h1>
<p>Everything here is synthesized in code (no recorded assets). Click a card to play; loops repeat until you click again. First play of each sound takes a moment to render.</p>
<label>Volume <input id="vol" type="range" min="0" max="1" step="0.01" value="${volume}"></label></header>`;
(document.getElementById('vol') as HTMLInputElement).addEventListener('input', (e) => {
  volume = Number((e.target as HTMLInputElement).value);
  if (gain) gain.gain.value = volume;
});
for (const cat of CATEGORIES) {
  const sec = document.createElement('section');
  sec.innerHTML = `<h2>${cat}</h2><div class="grid"></div>`;
  const grid = sec.querySelector('.grid')!;
  for (const def of LIBRARY.filter((s) => s.category === cat)) {
    const card = document.createElement('div');
    card.className = 'card';
    card.dataset.id = def.id;
    card.innerHTML = `<div class="top"><span class="icon">▶</span><b>${def.title}</b>${def.loop ? '<i>loop</i>' : ''}</div><p>${def.desc}</p><button class="dl">WAV</button>`;
    card.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).classList.contains('dl')) return void download(def);
      void play(def, card);
    });
    grid.appendChild(card);
  }
  root.appendChild(sec);
}
