/**
 * One-Euro Filter (Casiez, Roussel, Vogel — CHI 2012).
 * Low-jitter when hand is steady, ultra-responsive when hand sweeps fast.
 */

function smoothingFactor(te, cutoff) {
  const r = 2 * Math.PI * cutoff * te;
  return r / (r + 1);
}

function exponentialSmoothing(a, x, xPrev) {
  return a * x + (1 - a) * xPrev;
}

export class OneEuroFilter {
  constructor({ minCutoff = 1.6, beta = 0.25, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }

  reset(value = null, tSec = null) {
    this.xPrev = value;
    this.dxPrev = 0;
    this.tPrev = tSec;
  }

  filter(x, tSec) {
    if (this.xPrev === null || this.tPrev === null) {
      this.xPrev = x;
      this.dxPrev = 0;
      this.tPrev = tSec;
      return x;
    }

    const te = Math.max(1e-4, tSec - this.tPrev);
    if (te > 0.5) {
      // Long pause: snap cleanly instead of dividing by huge dt
      this.xPrev = x;
      this.dxPrev = 0;
      this.tPrev = tSec;
      return x;
    }

    const aD = smoothingFactor(te, this.dCutoff);
    const dx = (x - this.xPrev) / te;
    const dxHat = exponentialSmoothing(aD, dx, this.dxPrev);

    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = smoothingFactor(te, cutoff);
    const xHat = exponentialSmoothing(a, x, this.xPrev);

    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrev = tSec;
    return xHat;
  }
}

export class OneEuroFilter2D {
  constructor(opts = {}) {
    this.fx = new OneEuroFilter(opts);
    this.fy = new OneEuroFilter(opts);
  }

  reset(x = null, y = null, tSec = null) {
    this.fx.reset(x, tSec);
    this.fy.reset(y, tSec);
  }

  filter(x, y, tSec) {
    return {
      x: this.fx.filter(x, tSec),
      y: this.fy.filter(y, tSec),
    };
  }
}
