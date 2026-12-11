/**
 * How long our own per-frame work takes on the processor, in milliseconds.
 * This is the number that grows when the scene gets heavy. A count of frame callbacks does not:
 * the browser keeps calling at 60 a second even when each frame is nearly late.
 * It does not include time the graphics card spends drawing.
 */
const SIZE = 240;

export interface FrameSummary {
  frames: number;
  p50: number;
  p95: number;
  max: number;
}

export class FrameStats {
  private readonly samples = new Float32Array(SIZE);
  private count = 0;
  /** Draw calls and triangles of the last frame drawn (the main picture; shadow passes included). */
  calls = 0;
  triangles = 0;

  record(milliseconds: number): void {
    this.samples[this.count % SIZE] = milliseconds;
    this.count += 1;
  }

  reset(): void {
    this.count = 0;
  }

  summary(): FrameSummary {
    const n = Math.min(this.count, SIZE);
    if (n === 0) return { frames: 0, p50: 0, p95: 0, max: 0 };
    const sorted = Array.from(this.samples.subarray(0, n)).sort((a, b) => a - b);
    const at = (q: number) => sorted[Math.min(n - 1, Math.floor(q * n))];
    return { frames: this.count, p50: at(0.5), p95: at(0.95), max: sorted[n - 1] };
  }
}

declare global {
  interface Window {
    __stats?: FrameStats;
  }
}
