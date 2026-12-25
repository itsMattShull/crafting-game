/** Messages between the flight's main-thread controller and the crossing worker. */
export type CrossingIn =
  | {
      type: 'start';
      canvas: OffscreenCanvas;
      base: string;
      home: boolean;
      /** how long the first pass of the crossing is meant to take */
      seconds: number;
      width: number;
      height: number;
      dpr: number;
    }
  | { type: 'resize'; width: number; height: number; dpr: number }
  /** the player may now skip */
  | { type: 'skippable' }
  | { type: 'skip'; down: boolean }
  /** go to white, so the landing can take over */
  | { type: 'finish' }
  | { type: 'stop' };

export type CrossingOut =
  /** the first frames are on screen */
  | { type: 'shown' }
  | { type: 'skipped' }
  /** fully white: the main canvas can be swapped in underneath */
  | { type: 'white' }
  | { type: 'failed'; why: string };
