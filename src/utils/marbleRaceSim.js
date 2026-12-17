import { mulberry32 } from './seededRandom';

export const MARBLE_RACE_DT = 1 / 60;
export const MARBLE_TRACK_WIDTH = 360;
export const MARBLE_TRACK_HEIGHT = 560;
/** ~90 s of physics before gentle force-finish (very slow fall for stream) */
export const MARBLE_RACE_MAX_TICKS = 60 * 90;
/** Extra ticks to slide stragglers across the finish line */
export const MARBLE_RACE_FORCE_FINISH_TICKS = 120;

const MARBLE_RADIUS = 10;
/** vs original prototype: slower gravity & horizontal motion for stream-friendly pacing */
const GRAVITY_PACE = 1 / 11;
const HORIZONTAL_PACE = 0.55;
const GRAVITY = 0.42 * GRAVITY_PACE;
const MIN_GRAVITY = 0.14 * GRAVITY_PACE;
const STUCK_SPEED_THRESHOLD = 0.22;
const STUCK_TICKS_LIMIT = Math.round(0.5 / MARBLE_RACE_DT);

const PEGS = (() => {
    const pegs = [];
    const rows = 9;
    for (let row = 0; row < rows; row++) {
        const y = 110 + row * 46;
        const count = row % 2 === 0 ? 7 : 6;
        const offset = row % 2 === 0 ? 0 : MARBLE_TRACK_WIDTH / (count + 1) / 2;
        for (let col = 0; col < count; col++) {
            const x = offset + ((col + 1) * MARBLE_TRACK_WIDTH) / (count + 1);
            pegs.push({ x, y, r: 5 });
        }
    }
    return pegs;
})();

function hashId(id) {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) {
        h ^= id.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

function marbleRng(seed, tick, marbleId, salt = 0) {
    return mulberry32((seed ^ tick ^ hashId(marbleId) ^ salt) >>> 0);
}

const combinePhysicsSeed = (drawSeed, visualSeed = 0) => (drawSeed ^ (visualSeed >>> 0)) >>> 0;

export function markMarbleFinished(world, marble) {
    if (marble.finished) {
        return;
    }
    marble.finished = true;
    marble.y = world.finishLineY;
    marble.vx = 0;
    marble.vy = 0;
    world.finished.push(marble.id);
}

/**
 * Once N−1 finishers are known, the last seed slot is predetermined — skip the final marble drop.
 * @returns {string|null} last finisher id if revealed
 */
export function autoRevealLastMarbleSlot(world, reportedCount, onLastSlot, canonicalLastId = null) {
    const n = world.marbles.length;
    if (n <= 1 || reportedCount >= n) {
        return null;
    }
    if (world.finished.length < n - 1 || reportedCount < n - 1) {
        return null;
    }
    const lastMarble = world.marbles.find((m) => !m.finished);
    if (!lastMarble) {
        return null;
    }
    markMarbleFinished(world, lastMarble);
    const revealId = canonicalLastId || lastMarble.id;
    if (typeof onLastSlot === 'function') {
        onLastSlot(n - 1, revealId);
    }
    return revealId;
}

function forceFinishStep(world, seed, tick) {
    const unfinished = world.marbles.filter((m) => !m.finished);
    if (!unfinished.length) {
        return;
    }

    unfinished.sort((a, b) => {
        if (b.y !== a.y) {
            return b.y - a.y;
        }
        return a.id.localeCompare(b.id);
    });

    for (const marble of unfinished) {
        const rng = marbleRng(seed, tick, marble.id, 9001);
        const targetX = MARBLE_TRACK_WIDTH / 2 + (rng() - 0.5) * 24;
        marble.x += (targetX - marble.x) * 0.12;
        const gap = world.finishLineY - marble.y;
        marble.y += Math.max(2.8, gap * 0.18);
        marble.vy = 2.5;
        marble.vx += (rng() - 0.5) * 0.4;

        if (marble.y >= world.finishLineY) {
            markMarbleFinished(world, marble);
        }
    }
}

/**
 * @param {number} seed
 * @param {string[]} participantIds stable-sorted ids
 */
export function runMarbleRaceToCompletion(seed, participantIds) {
    const world = createMarbleRaceWorld(seed, participantIds);
    let tick = 0;
    const absoluteMax = MARBLE_RACE_MAX_TICKS + MARBLE_RACE_FORCE_FINISH_TICKS;

    while (world.finished.length < participantIds.length && tick < absoluteMax) {
        const forceFinish = tick >= MARBLE_RACE_MAX_TICKS;
        stepMarbleRaceWorld(world, tick, seed, { forceFinish });
        tick += 1;
    }

    for (const marble of world.marbles) {
        if (!marble.finished) {
            markMarbleFinished(world, marble);
        }
    }

    return {
        world,
        ticks: tick,
        finishOrder: [...world.finished]
    };
}

/**
 * @param {number} seed
 * @param {string[]} participantIds stable-sorted ids
 */
export function simulateMarbleRaceFinishOrder(seed, participantIds) {
    return runMarbleRaceToCompletion(seed, participantIds).finishOrder;
}

/**
 * @param {number} seed
 * @param {string[]} participantIds
 */
export function createMarbleRaceEngine(seed, participantIds, visualSeed = 0) {
    const visual = visualSeed >>> 0;
    return {
        seed,
        visualSeed: visual,
        world: createMarbleRaceWorld(seed, participantIds, visual),
        tick: 0
    };
}

export function advanceMarbleRaceEngine(engine) {
    const forceFinish = engine.tick >= MARBLE_RACE_MAX_TICKS;
    stepMarbleRaceWorld(engine.world, engine.tick, combinePhysicsSeed(engine.world.seed, engine.world.visualSeed), {
        forceFinish
    });
    engine.tick += 1;

    if (
        engine.tick >= MARBLE_RACE_MAX_TICKS + MARBLE_RACE_FORCE_FINISH_TICKS &&
        engine.world.finished.length < engine.world.marbles.length
    ) {
        for (const marble of engine.world.marbles) {
            if (!marble.finished) {
                markMarbleFinished(engine.world, marble);
            }
        }
    }

    return engine.world;
}

/** Advance deterministic sim until at least `finishCount` marbles have crossed (for draw resume / sync). */
export function fastForwardMarbleRaceToFinishCount(engine, finishCount) {
    const target = Math.max(0, Number(finishCount) || 0);
    if (!engine || target <= 0) {
        return engine?.world;
    }
    const maxTick = MARBLE_RACE_MAX_TICKS + MARBLE_RACE_FORCE_FINISH_TICKS;
    while (engine.world.finished.length < target && engine.tick < maxTick) {
        advanceMarbleRaceEngine(engine);
    }
    return engine.world;
}

export function createMarbleRaceWorld(seed, participantIds, visualSeed = 0) {
    const visual = visualSeed >>> 0;
    const rng = mulberry32(combinePhysicsSeed(seed, visual));
    const marbles = participantIds.map((id, index) => ({
        id,
        x: MARBLE_TRACK_WIDTH / 2 + (rng() - 0.5) * 60 + (index % 5) * 3,
        y: 28 + index * 5,
        vx: (rng() - 0.5) * 2.2 * HORIZONTAL_PACE,
        vy: 0.35 * GRAVITY_PACE,
        colorHue: Math.floor(rng() * 360),
        finished: false,
        stuckTicks: 0
    }));
    return {
        seed,
        visualSeed: visual,
        marbles,
        finished: [],
        finishLineY: MARBLE_TRACK_HEIGHT - 36,
        pegs: PEGS
    };
}

function applyStuckNudge(marble, seed, tick) {
    const rng = marbleRng(seed, tick, marble.id, 4242);
    marble.vx += (rng() - 0.5) * 2.6 * HORIZONTAL_PACE;
    marble.vy += (0.55 + rng() * 0.45) * GRAVITY_PACE * 2;
    marble.stuckTicks = 0;
}

function resolveMarbleCollisions(marbles, seed, tick) {
    for (let i = 0; i < marbles.length; i++) {
        for (let j = i + 1; j < marbles.length; j++) {
            const a = marbles[i];
            const b = marbles[j];
            if (a.finished || b.finished) {
                continue;
            }
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy) || 0.001;
            const minDist = MARBLE_RADIUS * 2;
            if (dist >= minDist) {
                continue;
            }
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;
            a.x -= nx * overlap * 0.5;
            a.y -= ny * overlap * 0.5;
            b.x += nx * overlap * 0.5;
            b.y += ny * overlap * 0.5;

            const relVx = a.vx - b.vx;
            const relVy = a.vy - b.vy;
            const relDot = relVx * nx + relVy * ny;
            if (relDot > 0) {
                continue;
            }

            const impulse = -relDot * 0.55;
            a.vx += impulse * nx;
            a.vy += impulse * ny;
            b.vx -= impulse * nx;
            b.vy -= impulse * ny;

            const rng = marbleRng(seed, tick, `${a.id}:${b.id}`, 1337);
            a.vx += (rng() - 0.5) * 1.4 * HORIZONTAL_PACE;
            b.vx += (rng() - 0.5) * 1.4 * HORIZONTAL_PACE;
            a.vy += 0.2 * GRAVITY_PACE * 3;
            b.vy += 0.2 * GRAVITY_PACE * 3;
        }
    }
}

/**
 * @param {{ marbles: object[], finished: string[], finishLineY: number, pegs: object[], seed: number }} world
 * @param {number} tick
 * @param {number} seed
 * @param {{ forceFinish?: boolean }} options
 */
export function stepMarbleRaceWorld(
    world,
    tick,
    seed = combinePhysicsSeed(world.seed, world.visualSeed),
    options = {}
) {
    if (options.forceFinish) {
        forceFinishStep(world, seed, tick);
        return;
    }

    const paddleX = MARBLE_TRACK_WIDTH / 2 + Math.sin(tick * 0.045) * (MARBLE_TRACK_WIDTH / 2 - 40);

    for (const marble of world.marbles) {
        if (marble.finished) {
            continue;
        }

        marble.vy += GRAVITY + MIN_GRAVITY;
        marble.x += marble.vx;
        marble.y += marble.vy;

        if (marble.x < MARBLE_RADIUS) {
            marble.x = MARBLE_RADIUS;
            marble.vx = Math.abs(marble.vx) * 0.85 + 0.35 * HORIZONTAL_PACE;
        } else if (marble.x > MARBLE_TRACK_WIDTH - MARBLE_RADIUS) {
            marble.x = MARBLE_TRACK_WIDTH - MARBLE_RADIUS;
            marble.vx = -Math.abs(marble.vx) * 0.85 - 0.35 * HORIZONTAL_PACE;
        }

        for (const peg of world.pegs) {
            const dx = marble.x - peg.x;
            const dy = marble.y - peg.y;
            const dist = Math.hypot(dx, dy) || 0.001;
            const minDist = MARBLE_RADIUS + peg.r;
            if (dist < minDist) {
                const nx = dx / dist;
                const ny = dy / dist;
                marble.x = peg.x + nx * minDist;
                marble.y = peg.y + ny * minDist;
                const dot = marble.vx * nx + marble.vy * ny;
                marble.vx = (marble.vx - 2 * dot * nx) * 0.9;
                marble.vy = (marble.vy - 2 * dot * ny) * 0.9;

                const rng = marbleRng(seed, tick, marble.id, 771);
                marble.vx += (rng() - 0.5) * 2.2 * HORIZONTAL_PACE;
                marble.vy += (0.32 + rng() * 0.38) * GRAVITY_PACE * 2;
            }
        }

        const paddleY = 320;
        const paddleHalfW = 44;
        if (
            Math.abs(marble.y - paddleY) < MARBLE_RADIUS + 6 &&
            marble.x > paddleX - paddleHalfW &&
            marble.x < paddleX + paddleHalfW
        ) {
            marble.vx += (marble.x < paddleX ? -2.4 : 2.4) * HORIZONTAL_PACE;
            marble.vy = Math.max(marble.vy, 0.6 * GRAVITY_PACE * 3);
        }

        marble.vx *= 0.996;
        marble.vy *= 0.999;

        const speed = Math.abs(marble.vx) + Math.abs(marble.vy);
        if (speed < STUCK_SPEED_THRESHOLD) {
            marble.stuckTicks = (marble.stuckTicks || 0) + 1;
            if (marble.stuckTicks >= STUCK_TICKS_LIMIT) {
                applyStuckNudge(marble, seed, tick);
            }
        } else {
            marble.stuckTicks = 0;
        }

        if (marble.y >= world.finishLineY) {
            markMarbleFinished(world, marble);
        }
    }

    resolveMarbleCollisions(world.marbles, seed, tick);
}
