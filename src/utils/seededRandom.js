/**
 * Deterministic PRNG and shuffle helpers for synced live bracket draws.
 */

/** @param {number} seed */
export function mulberry32(seed) {
    let state = seed >>> 0;
    return () => {
        state += 0x6d2b79f5;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** @param {number} [preferred] */
export function generateDrawSeed(preferred) {
    if (typeof preferred === 'number' && Number.isFinite(preferred)) {
        return preferred >>> 0;
    }
    return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
}

/**
 * Fisher–Yates shuffle (deterministic).
 * @template T
 * @param {T[]} input
 * @param {number} seed
 * @returns {T[]}
 */
export function seededShuffle(input, seed) {
    const rng = mulberry32(seed);
    const arr = [...input];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}