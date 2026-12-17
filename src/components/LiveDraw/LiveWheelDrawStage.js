import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mulberry32 } from '../../utils/seededRandom';
import { computeLiveWheelSpinRotationDeg, shouldAutoRevealLastWheelPlayer } from '../../utils/liveWheelSpin';
import classes from './LiveDraw.module.css';

const WHEEL_SIZE = 360;
const WHEEL_CENTER = WHEEL_SIZE / 2;

const LiveWheelDrawStage = ({
    seed,
    seedOrder,
    revealedCount,
    playersById,
    isHost,
    autoDraw,
    onRevealNext,
    spinDurationSec = 3
}) => {
    const canvasRef = useRef(null);
    const [rotation, setRotation] = useState(0);
    const [isSpinning, setIsSpinning] = useState(false);
    const [wheelTransition, setWheelTransition] = useState(true);
    const spinTimeoutRef = useRef(null);
    const autoRevealTimeoutRef = useRef(null);

    const remainingIds = useMemo(() => seedOrder.slice(revealedCount), [seedOrder, revealedCount]);
    const remainingNames = useMemo(
        () => remainingIds.map((id) => playersById?.[id]?.name || id),
        [remainingIds, playersById]
    );

    const nextId = seedOrder[revealedCount];
    const nextName = playersById?.[nextId]?.name;

    const drawWheel = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) {
            return;
        }
        const ctx = canvas.getContext('2d');
        const total = remainingNames.length;
        if (total === 0) {
            ctx.clearRect(0, 0, WHEEL_SIZE, WHEEL_SIZE);
            ctx.fillStyle = '#9aa7b8';
            ctx.font = '16px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Draw complete', WHEEL_CENTER, WHEEL_CENTER);
            return;
        }

        ctx.clearRect(0, 0, WHEEL_SIZE, WHEEL_SIZE);
        const sliceAngle = 360 / total;

        remainingNames.forEach((name, index) => {
            const start = index * sliceAngle * (Math.PI / 180);
            const end = start + sliceAngle * (Math.PI / 180);
            ctx.beginPath();
            ctx.moveTo(WHEEL_CENTER, WHEEL_CENTER);
            ctx.arc(WHEEL_CENTER, WHEEL_CENTER, WHEEL_CENTER - 4, start, end);
            ctx.closePath();
            ctx.fillStyle = index % 2 === 0 ? '#1a222e' : '#222c3a';
            ctx.fill();
            ctx.strokeStyle = 'rgba(201, 162, 39, 0.35)';
            ctx.stroke();

            ctx.save();
            ctx.translate(WHEEL_CENTER, WHEEL_CENTER);
            ctx.rotate(start + (sliceAngle * Math.PI) / 180 / 2);
            ctx.fillStyle = '#e8ecf1';
            ctx.font = '600 13px sans-serif';
            ctx.textAlign = 'right';
            const label = name.length > 14 ? `${name.slice(0, 13)}…` : name;
            ctx.fillText(label, WHEEL_CENTER - 14, 5);
            ctx.restore();
        });

        ctx.beginPath();
        ctx.arc(WHEEL_CENTER, WHEEL_CENTER, 18, 0, Math.PI * 2);
        ctx.fillStyle = '#141a24';
        ctx.fill();
        ctx.strokeStyle = 'rgba(201, 162, 39, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();
    }, [remainingNames]);

    const runSpin = useCallback(() => {
        if (isSpinning || !nextId || remainingNames.length <= 1) {
            return;
        }

        const total = remainingNames.length;
        const selectedIndex = remainingIds.indexOf(nextId);
        if (selectedIndex < 0) {
            return;
        }

        const sliceAngle = 360 / total;
        const rng = mulberry32(seed + revealedCount * 997);
        const jitter = (rng() - 0.5) * sliceAngle * 0.35;
        const target = computeLiveWheelSpinRotationDeg(selectedIndex, total, spinDurationSec, jitter);

        setIsSpinning(true);
        setWheelTransition(false);
        setRotation(0);
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                setWheelTransition(true);
                setRotation(target);
            });
        });

        if (spinTimeoutRef.current) {
            clearTimeout(spinTimeoutRef.current);
        }
        spinTimeoutRef.current = setTimeout(() => {
            setIsSpinning(false);
            if (onRevealNext) {
                onRevealNext();
            }
        }, spinDurationSec * 1000);
    }, [isSpinning, nextId, remainingIds, remainingNames, revealedCount, seed, spinDurationSec, onRevealNext]);

    useEffect(() => {
        drawWheel();
    }, [drawWheel]);

    useEffect(() => {
        if (isSpinning) {
            return;
        }
        setWheelTransition(false);
        setRotation(0);
    }, [revealedCount, isSpinning]);

    useEffect(() => {
        if (!autoDraw || !isHost || isSpinning) {
            return undefined;
        }
        if (revealedCount >= seedOrder.length) {
            return undefined;
        }
        if (remainingNames.length <= 1) {
            return undefined;
        }
        const timer = setTimeout(() => runSpin(), 3500);
        return () => clearTimeout(timer);
    }, [autoDraw, isHost, revealedCount, seedOrder.length, isSpinning, nextId, remainingNames.length, runSpin]);

    useEffect(() => {
        if (!shouldAutoRevealLastWheelPlayer(remainingNames.length, isSpinning)) {
            return undefined;
        }
        if (!isHost || !onRevealNext) {
            return undefined;
        }
        autoRevealTimeoutRef.current = setTimeout(() => {
            onRevealNext();
        }, 500);
        return () => {
            if (autoRevealTimeoutRef.current) {
                clearTimeout(autoRevealTimeoutRef.current);
            }
        };
    }, [remainingNames.length, isSpinning, isHost, onRevealNext, revealedCount]);

    useEffect(
        () => () => {
            if (spinTimeoutRef.current) {
                clearTimeout(spinTimeoutRef.current);
            }
            if (autoRevealTimeoutRef.current) {
                clearTimeout(autoRevealTimeoutRef.current);
            }
        },
        []
    );

    return (
        <div className={classes.wheelWrap}>
            <div className={classes.wheelFrame}>
                <div className={classes.wheelPointer} aria-hidden="true" />
                <canvas
                    ref={canvasRef}
                    className={classes.wheelCanvas}
                    width={WHEEL_SIZE}
                    height={WHEEL_SIZE}
                    style={{
                        transform: `rotate(${rotation}deg)`,
                        transition:
                            isSpinning && wheelTransition
                                ? `transform ${spinDurationSec}s cubic-bezier(0.2, 0.8, 0.2, 1)`
                                : 'none'
                    }}
                    aria-label="Spinning wheel bracket draw"
                />
            </div>
            {isHost ? (
                <input
                    type="range"
                    min={2}
                    max={5}
                    value={spinDurationSec}
                    onChange={() => {}}
                    style={{ display: 'none' }}
                    aria-hidden
                />
            ) : null}
            {remainingNames.length === 1 ? (
                <p className={classes.subtitle}>
                    One player left — {remainingNames[0]} fills the final bracket slot automatically
                    {isHost ? '…' : '.'}
                </p>
            ) : nextName ? (
                <p className={classes.subtitle}>Up next: {nextName}</p>
            ) : null}
            {isHost && revealedCount < seedOrder.length && remainingNames.length > 1 ? (
                <button type="button" className={classes.primaryBtn} disabled={isSpinning} onClick={runSpin}>
                    {isSpinning ? 'Spinning…' : 'Spin next'}
                </button>
            ) : null}
        </div>
    );
};

export default LiveWheelDrawStage;
