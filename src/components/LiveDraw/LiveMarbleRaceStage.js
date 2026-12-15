import { useEffect, useMemo, useRef } from 'react';
import {
    MARBLE_TRACK_HEIGHT,
    MARBLE_TRACK_WIDTH,
    advanceMarbleRaceEngine,
    autoRevealLastMarbleSlot,
    createMarbleRaceEngine,
    createMarbleRaceWorld
} from '../../utils/marbleRaceSim';
import classes from './LiveDraw.module.css';

const MARBLE_DRAW_RADIUS = 10;
/** Wall-clock frames per one physics tick — higher = slower marble fall */
const FRAMES_PER_PHYSICS_TICK = 2;

const initialsLabel = (name) => {
    const trimmed = String(name || '').trim();
    if (!trimmed) {
        return '?';
    }
    const parts = trimmed.split(/\s+/);
    if (parts.length >= 2) {
        return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return trimmed.slice(0, 3).toUpperCase();
};

const drawTrack = (ctx, world, labelById, seedOrder = []) => {
    ctx.clearRect(0, 0, MARBLE_TRACK_WIDTH, MARBLE_TRACK_HEIGHT);
    const gradient = ctx.createLinearGradient(0, 0, 0, MARBLE_TRACK_HEIGHT);
    gradient.addColorStop(0, '#1a1520');
    gradient.addColorStop(1, '#0a0e14');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, MARBLE_TRACK_WIDTH, MARBLE_TRACK_HEIGHT);

    ctx.strokeStyle = 'rgba(201, 162, 39, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, MARBLE_TRACK_WIDTH - 8, MARBLE_TRACK_HEIGHT - 8);

    for (const peg of world.pegs) {
        ctx.beginPath();
        ctx.arc(peg.x, peg.y, peg.r, 0, Math.PI * 2);
        ctx.fillStyle = '#c9a227';
        ctx.fill();
    }

    ctx.strokeStyle = 'rgba(240, 216, 120, 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(12, world.finishLineY);
    ctx.lineTo(MARBLE_TRACK_WIDTH - 12, world.finishLineY);
    ctx.stroke();

    for (const marble of world.marbles) {
        ctx.globalAlpha = marble.finished ? 0.5 : 1;
        ctx.beginPath();
        ctx.arc(marble.x, marble.y, MARBLE_DRAW_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = `hsl(${marble.colorHue}, 70%, 52%)`;
        ctx.fill();
        ctx.strokeStyle = marble.finished ? '#9aa7b8' : '#f0d878';
        ctx.lineWidth = 2;
        ctx.stroke();

        const label = initialsLabel(labelById[marble.id]);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 8px var(--font-body, system-ui), sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 2;
        ctx.fillText(label, marble.x, marble.y);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
    }

    ctx.fillStyle = '#9aa7b8';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    world.finished.slice(0, 6).forEach((_id, rank) => {
        const displayId = seedOrder[rank] || world.finished[rank];
        ctx.fillText(`${rank + 1}. ${labelById[displayId] || displayId}`, 8, 18 + rank * 14);
    });
};

const LiveMarbleRaceStage = ({
    seed,
    seedOrder = [],
    participantIds,
    revealedCount,
    playersById,
    onFinishIndex,
    pauseRace = false
}) => {
    const canvasRef = useRef(null);
    const engineRef = useRef(null);
    const reportedFinishRef = useRef(0);
    const onFinishIndexRef = useRef(onFinishIndex);
    const labelByIdRef = useRef({});
    const revealedCountRef = useRef(revealedCount);
    const participantIdsRef = useRef(participantIds);
    const seedOrderRef = useRef(seedOrder);

    const participantKey = useMemo(() => participantIds.join('\0'), [participantIds]);

    /** New on each mount / re-run draw — varies bounce paths while bracket order stays on seedOrder. */
    const visualSeed = useMemo(
        () => Math.floor(Math.random() * 0x7fffffff),
        [seed, participantKey]
    );

    const labelById = useMemo(() => {
        const map = {};
        participantIds.forEach((id) => {
            map[id] = playersById?.[id]?.name || id.slice(0, 6);
        });
        return map;
    }, [participantKey, playersById, participantIds]);

    useEffect(() => {
        participantIdsRef.current = participantIds;
    }, [participantKey, participantIds]);

    useEffect(() => {
        onFinishIndexRef.current = onFinishIndex;
    }, [onFinishIndex]);

    useEffect(() => {
        labelByIdRef.current = labelById;
    }, [labelById]);

    useEffect(() => {
        revealedCountRef.current = revealedCount;
    }, [revealedCount]);

    useEffect(() => {
        seedOrderRef.current = Array.isArray(seedOrder) ? seedOrder : [];
    }, [seedOrder]);

    const legendHues = useMemo(() => {
        const world = createMarbleRaceWorld(seed, participantIds, visualSeed);
        return Object.fromEntries(world.marbles.map((m) => [m.id, m.colorHue]));
    }, [seed, participantKey, participantIds, visualSeed]);

    /** Fresh page load (hard refresh): replay from the top with a new visualSeed; bracket uses Firebase revealedCount. */
    useEffect(() => {
        const ids = participantIdsRef.current;
        engineRef.current = createMarbleRaceEngine(seed, ids, visualSeed);
        reportedFinishRef.current = revealedCountRef.current;
    }, [seed, participantKey, visualSeed]);

    const canonicalRevealId = (slotIndex) => {
        const order = seedOrderRef.current;
        if (order?.[slotIndex]) {
            return order[slotIndex];
        }
        return null;
    };

    useEffect(() => {
        let frameId = 0;
        let frameCounter = 0;
        const loop = () => {
            const engine = engineRef.current;
            const canvas = canvasRef.current;
            if (!engine || !canvas) {
                frameId = requestAnimationFrame(loop);
                return;
            }

            frameCounter += 1;
            const world = engine.world;
            const totalSlots = world.marbles.length;
            const revealCap = Math.min(revealedCountRef.current, totalSlots);
            const allFinished = world.finished.length >= totalSlots;
            const freezeRace = pauseRace || revealCap >= totalSlots;

            if (!allFinished && !freezeRace && frameCounter % FRAMES_PER_PHYSICS_TICK === 0) {
                advanceMarbleRaceEngine(engine);

                while (reportedFinishRef.current < world.finished.length) {
                    const index = reportedFinishRef.current;
                    const finisherId = canonicalRevealId(index) || world.finished[index];
                    reportedFinishRef.current += 1;
                    if (finisherId && onFinishIndexRef.current) {
                        onFinishIndexRef.current(index, finisherId);
                    }
                }

                const lastCanonical = canonicalRevealId(totalSlots - 1);
                autoRevealLastMarbleSlot(
                    world,
                    reportedFinishRef.current,
                    (index, finisherId) => {
                        reportedFinishRef.current = totalSlots;
                        if (onFinishIndexRef.current) {
                            onFinishIndexRef.current(index, finisherId);
                        }
                    },
                    lastCanonical
                );
            }

            const ctx = canvas.getContext('2d');
            drawTrack(ctx, world, labelByIdRef.current, seedOrderRef.current);

            if (!allFinished && !freezeRace) {
                frameId = requestAnimationFrame(loop);
            }
        };

        frameId = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(frameId);
    }, [seed, participantKey, visualSeed]);

    const legendEntries = participantIds.map((id) => ({
        id,
        name: labelById[id],
        hue: legendHues[id]
    }));

    return (
        <div className={classes.marbleStageLayout}>
            <canvas
                ref={canvasRef}
                className={classes.marbleCanvas}
                width={MARBLE_TRACK_WIDTH}
                height={MARBLE_TRACK_HEIGHT}
                aria-label="Marble race bracket draw"
            />
            <ul className={classes.marbleLegend} aria-label="Marble colors">
                {legendEntries.map((entry) => (
                    <li key={entry.id} className={classes.marbleLegendItem}>
                        <span
                            className={classes.marbleLegendSwatch}
                            style={{
                                background:
                                    entry.hue != null
                                        ? `hsl(${entry.hue}, 70%, 52%)`
                                        : 'hsl(200, 70%, 52%)'
                            }}
                        />
                        <span className={classes.marbleLegendName}>{entry.name}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
};

export default LiveMarbleRaceStage;