import type { Ball } from '../physics/ball';

/**
 * Uniform grid built with a counting sort each substep (no per-frame allocations once warmed up).
 * Neighbour queries are O(1) per ball, so ball–ball collision is O(n) for evenly sized balls.
 */
export class SpatialHash {
  private cellSize = 20;
  private cols = 1;
  private rows = 1;
  private originX = 0;
  private originY = 0;
  private cellStart = new Int32Array(2);
  private cellCount = new Int32Array(1);
  private sorted = new Int32Array(64);
  private ballCell = new Int32Array(64);

  build(balls: Ball[], minX: number, minY: number, maxX: number, maxY: number, cellSize: number): void {
    this.cellSize = Math.max(1, cellSize);
    this.originX = minX - this.cellSize;
    this.originY = minY - this.cellSize;
    this.cols = Math.max(1, Math.ceil((maxX - minX) / this.cellSize) + 2);
    this.rows = Math.max(1, Math.ceil((maxY - minY) / this.cellSize) + 2);
    const nCells = this.cols * this.rows;
    if (this.cellCount.length < nCells) {
      this.cellCount = new Int32Array(nCells);
      this.cellStart = new Int32Array(nCells + 1);
    } else {
      this.cellCount.fill(0, 0, nCells);
    }
    const n = balls.length;
    if (this.sorted.length < n) {
      this.sorted = new Int32Array(n * 2);
      this.ballCell = new Int32Array(n * 2);
    }
    for (let i = 0; i < n; i++) {
      const c = this.cellOf(balls[i].x, balls[i].y);
      this.ballCell[i] = c;
      this.cellCount[c]++;
    }
    let acc = 0;
    for (let c = 0; c < nCells; c++) {
      this.cellStart[c] = acc;
      acc += this.cellCount[c];
    }
    this.cellStart[nCells] = acc;
    // reuse cellCount as write cursor
    for (let c = 0; c < nCells; c++) this.cellCount[c] = this.cellStart[c];
    for (let i = 0; i < n; i++) {
      this.sorted[this.cellCount[this.ballCell[i]]++] = i;
    }
  }

  private cellOf(x: number, y: number): number {
    let cx = Math.floor((x - this.originX) / this.cellSize);
    let cy = Math.floor((y - this.originY) / this.cellSize);
    if (cx < 0) cx = 0;
    else if (cx >= this.cols) cx = this.cols - 1;
    if (cy < 0) cy = 0;
    else if (cy >= this.rows) cy = this.rows - 1;
    return cy * this.cols + cx;
  }

  /** Calls fn(i, j) once for each candidate pair with i < j (indices into the balls array). */
  forEachPair(fn: (i: number, j: number) => void): void {
    const cols = this.cols;
    const rows = this.rows;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const c = cy * cols + cx;
        const s0 = this.cellStart[c];
        const e0 = this.cellStart[c + 1];
        if (s0 === e0) continue;
        // pairs inside this cell
        for (let a = s0; a < e0; a++) {
          for (let b = a + 1; b < e0; b++) fn(this.sorted[a], this.sorted[b]);
        }
        // forward neighbours: (1,0) (-1,1) (0,1) (1,1) — every neighbouring pair is visited once
        for (let k = 0; k < 4; k++) {
          const nx = cx + (k === 0 ? 1 : k - 2);
          const ny = cy + (k === 0 ? 0 : 1);
          if (nx < 0 || nx >= cols || ny >= rows) continue;
          const nc = ny * cols + nx;
          const s1 = this.cellStart[nc];
          const e1 = this.cellStart[nc + 1];
          if (s1 === e1) continue;
          for (let a = s0; a < e0; a++) {
            for (let b = s1; b < e1; b++) fn(this.sorted[a], this.sorted[b]);
          }
        }
      }
    }
  }
}
