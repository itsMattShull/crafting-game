import { LIBRARY } from './library';

// Renders one sound off the main thread and posts back its channels.
self.onmessage = (e: MessageEvent<string>) => {
  const def = LIBRARY.find((s) => s.id === e.data);
  if (!def) return;
  const chs = def.make();
  (self as unknown as Worker).postMessage(
    { id: def.id, chs },
    chs.map((c) => c.buffer),
  );
};
