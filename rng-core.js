// Deterministic pseudo-random number generator (seeded). Same seed -> same sequence.
// No unseeded randomness and no clock: generators must be reproducible.

export function hashSeed(seed) {
  const s = String(seed == null ? '' : seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

export function createRng(seed) {
  let a = hashSeed(seed) || 0x9e3779b9;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n) => Math.floor(next() * n),
    range: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    shuffle: (arr) => {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

export function normalizeSeed(seed) {
  const s = String(seed == null ? '' : seed).trim();
  return s || '1';
}

/** Split a word into user-perceived characters (code points). */
export function toChars(word) {
  return Array.from(String(word));
}

export function charLength(word) {
  return toChars(word).length;
}

export function isHangul(ch) {
  return /[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/.test(ch);
}
