import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AuthContext from '../../store/auth-context';
import { getFirebaseUid } from '../../api/authFetch';
import SpinningWheel from '../SpinningWheel/SpinningWheel';
import {
    completeLiveDraw,
    fetchTournamentDrawState,
    startLiveDraw,
    syncDrawRevealedCount,
    writeTournamentDrawState
} from '../../api/liveDrawApi';
import {
    DRAW_MODES,
    createIdleDrawState,
    getLiveDrawParticipants,
    pairsFromPartialReveal,
    resolveDrawMode,
    buildKickoffPairsFromSeedOrder
} from '../../utils/liveDraw';
import LiveDrawBracketPreview from './LiveDrawBracketPreview';
import LiveMarbleRaceStage from './LiveMarbleRaceStage';
import LiveWheelDrawStage from './LiveWheelDrawStage';
import classes from './LiveDraw.module.css';

const LiveDrawCeremony = ({
    tournamentId,
    tournament,
    players,
    onStartTournament,
    presentationMode = 'wheel',
    compact = false
}) => {
    const authCtx = useContext(AuthContext);
    const [drawState, setDrawState] = useState(tournament?.drawState || null);
    const [autoDraw, setAutoDraw] = useState(false);
    const [lockedBanner, setLockedBanner] = useState(false);
    const [drawSyncWarning, setDrawSyncWarning] = useState('');
    const [spinDurationSec] = useState(3);

    const drawStateRef = useRef(drawState);
    const isHostRef = useRef(false);
    const finishStartedRef = useRef(false);
    const revealChainRef = useRef(Promise.resolve());
    const pendingRevealMaxRef = useRef(0);
    const onStartTournamentRef = useRef(onStartTournament);

    const drawMode = useMemo(() => resolveDrawMode(tournament), [tournament]);
    const participants = useMemo(() => getLiveDrawParticipants(players), [players]);
    const playersById = useMemo(() => {
        const map = {};
        participants.forEach((entry) => {
            map[entry.id] = entry.player;
        });
        return map;
    }, [participants]);

    const firebaseUid = getFirebaseUid();
    const isHost =
        Boolean(authCtx.isAdmin) ||
        (firebaseUid && tournament?.createdByUid && firebaseUid === tournament.createdByUid);

    useEffect(() => {
        drawStateRef.current = drawState;
    }, [drawState]);

    useEffect(() => {
        isHostRef.current = isHost;
    }, [isHost]);

    useEffect(() => {
        onStartTournamentRef.current = onStartTournament;
    }, [onStartTournament]);

    const templatePairs = useMemo(() => {
        const count = participants.length;
        if (count < 2 || count % 2 !== 0) {
            return [];
        }
        return Array.from({ length: count / 2 }, () => ['TBD', 'TBD']);
    }, [participants.length]);

    const previewPairs = useMemo(() => {
        if (!drawState?.seedOrder?.length || !templatePairs.length) {
            return templatePairs;
        }
        return pairsFromPartialReveal(
            templatePairs,
            drawState.seedOrder,
            playersById,
            drawState.revealedCount || 0
        );
    }, [drawState, templatePairs, playersById]);

    const applyDrawState = useCallback((next) => {
        drawStateRef.current = next;
        setDrawState(next);
    }, []);

    const finishDraw = useCallback(
        async (state) => {
            if (finishStartedRef.current) {
                return;
            }
            finishStartedRef.current = true;
            try {
                const completed = await completeLiveDraw(tournamentId, state);
                applyDrawState(completed);
                setDrawSyncWarning('');
                if (!templatePairs.length || !state.seedOrder?.length) {
                    return;
                }
                const finalPairs = buildKickoffPairsFromSeedOrder(templatePairs, state.seedOrder, playersById);
                if (onStartTournamentRef.current) {
                    await onStartTournamentRef.current(finalPairs);
                }
            } catch (error) {
                console.error('Failed to complete live draw', error);
                setDrawSyncWarning(
                    'Draw finished locally but could not save to the server. Deploy RTDB rules (drawState) and retry Skip to final bracket.'
                );
                finishStartedRef.current = false;
            }
        },
        [applyDrawState, playersById, templatePairs, tournamentId]
    );

    const flushRevealWrites = useCallback(() => {
        revealChainRef.current = revealChainRef.current
            .catch(() => undefined)
            .then(async () => {
                while (pendingRevealMaxRef.current > 0) {
                    const targetCount = pendingRevealMaxRef.current;
                    pendingRevealMaxRef.current = 0;

                    const current = drawStateRef.current;
                    if (!current || current.status !== 'drawing') {
                        return;
                    }
                    if (targetCount <= (current.revealedCount || 0)) {
                        continue;
                    }

                    try {
                        const next = await syncDrawRevealedCount(tournamentId, targetCount);
                        applyDrawState(next);
                        setDrawSyncWarning('');
                        if (targetCount >= (next.seedOrder?.length || 0)) {
                            await finishDraw(next);
                        }
                    } catch (error) {
                        console.error('Live draw reveal sync failed', error);
                        const optimistic = {
                            ...current,
                            revealedCount: targetCount
                        };
                        applyDrawState(optimistic);
                        setDrawSyncWarning(
                            'Could not sync draw progress to Firebase. Bracket preview updates locally — deploy database rules for drawState or sign in as cup host.'
                        );
                        if (targetCount >= (current.seedOrder?.length || 0)) {
                            await finishDraw(optimistic);
                        }
                    }
                }
            });
    }, [applyDrawState, finishDraw, tournamentId]);

    const scheduleRevealCount = useCallback(
        (targetCount) => {
            const current = drawStateRef.current;
            if (!current || current.status !== 'drawing') {
                return;
            }
            if (targetCount <= (current.revealedCount || 0)) {
                return;
            }
            pendingRevealMaxRef.current = Math.max(pendingRevealMaxRef.current, targetCount);
            flushRevealWrites();
        },
        [flushRevealWrites]
    );

    const handleMarbleReveal = useCallback(
        (finishIndex) => {
            if (!isHostRef.current) {
                return;
            }
            scheduleRevealCount(finishIndex + 1);
        },
        [scheduleRevealCount]
    );

    const pollDrawState = useCallback(async () => {
        try {
            const remote = await fetchTournamentDrawState(tournamentId);
            if (!remote) {
                return;
            }
            setDrawState((prev) => {
                if (!prev) {
                    return remote;
                }
                if (
                    isHostRef.current &&
                    prev.status === 'drawing' &&
                    (prev.revealedCount || 0) > (remote.revealedCount || 0)
                ) {
                    return { ...remote, revealedCount: prev.revealedCount };
                }
                return remote;
            });
        } catch (error) {
            console.error('Live draw poll failed', error);
        }
    }, [tournamentId]);

    useEffect(() => {
        pollDrawState();
        const interval = setInterval(pollDrawState, 2000);
        return () => clearInterval(interval);
    }, [pollDrawState]);

    useEffect(() => {
        if (drawState?.status === 'completed' && !lockedBanner) {
            setLockedBanner(true);
            const timer = setTimeout(() => setLockedBanner(false), 3000);
            return () => clearTimeout(timer);
        }
        return undefined;
    }, [drawState?.status, lockedBanner]);

    const handleStartLiveDraw = async () => {
        if (!isHost || !drawMode) {
            return;
        }
        try {
            finishStartedRef.current = false;
            const ids = participants.map((p) => p.id);
            const next = await startLiveDraw(tournamentId, drawMode, ids);
            applyDrawState(next);
            setDrawSyncWarning('');
        } catch (error) {
            console.error('Failed to start live draw', error);
            setDrawSyncWarning('Could not start live draw on the server. Check host login and RTDB rules for drawState.');
        }
    };

    const handleRevealNext = async () => {
        if (!isHost) {
            return;
        }
        const current = drawStateRef.current;
        if (!current || current.status !== 'drawing') {
            return;
        }
        const nextCount = Math.min((current.revealedCount || 0) + 1, current.seedOrder.length);
        scheduleRevealCount(nextCount);
    };

    const handleSkipToFinal = async () => {
        if (!isHost || !drawState?.seedOrder?.length) {
            return;
        }
        try {
            const jumped = {
                ...drawState,
                revealedCount: drawState.seedOrder.length,
                status: 'drawing'
            };
            await writeTournamentDrawState(tournamentId, jumped);
            applyDrawState(jumped);
            setDrawSyncWarning('');
            await finishDraw(jumped);
        } catch (error) {
            console.error('Skip to final failed', error);
            setDrawSyncWarning('Could not skip to final bracket on the server.');
        }
    };

    useEffect(() => {
        if (!isHost || !drawMode) {
            return undefined;
        }
        let cancelled = false;
        (async () => {
            try {
                const remote = await fetchTournamentDrawState(tournamentId);
                if (cancelled || remote) {
                    return;
                }
                const idle = createIdleDrawState(drawMode);
                await writeTournamentDrawState(tournamentId, idle);
                if (!cancelled) {
                    applyDrawState(idle);
                }
            } catch (error) {
                console.error('Failed to initialize draw state', error);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [applyDrawState, drawMode, isHost, tournamentId]);

    if (presentationMode === 'champions-league') {
        return (
            <SpinningWheel players={players} onStartTournament={onStartTournament} mode="champions-league" />
        );
    }

    const status = drawState?.status || 'idle';
    const participantIds = participants.map((p) => p.id);
    const shellClass = compact ? `${classes.ceremony} ${classes.compactCeremony}` : classes.ceremony;

    return (
        <div className={shellClass}>
            <div className={classes.header}>
                <div>
                    <h2 className={classes.title}>Live bracket draw</h2>
                    <p className={classes.subtitle}>
                        {drawMode === DRAW_MODES.MARBLES ? 'Marble race' : 'Spinning wheel'} — synced for streamers &
                        spectators
                    </p>
                </div>
                {isHost ? (
                    <div className={classes.actions}>
                        {status === 'idle' ? (
                            <button type="button" className={classes.primaryBtn} onClick={handleStartLiveDraw}>
                                Start live draw
                            </button>
                        ) : null}
                        {status === 'drawing' && drawMode === DRAW_MODES.WHEEL ? (
                            <button
                                type="button"
                                className={classes.secondaryBtn}
                                onClick={() => setAutoDraw((v) => !v)}
                            >
                                {autoDraw ? 'Manual pacing' : 'Auto-draw all'}
                            </button>
                        ) : null}
                        {status === 'drawing' ? (
                            <button type="button" className={classes.secondaryBtn} onClick={handleSkipToFinal}>
                                Skip to final bracket
                            </button>
                        ) : null}
                    </div>
                ) : null}
            </div>

            {drawSyncWarning ? <p className={classes.drawSyncWarning}>{drawSyncWarning}</p> : null}

            {lockedBanner ? <div className={classes.lockedBanner}>Bracket locked!</div> : null}

            {status === 'idle' ? (
                <p className={classes.subtitle}>Waiting for the host to start the live draw ceremony…</p>
            ) : (
                <div className={classes.layout}>
                    <div className={classes.stagePanel}>
                        {status === 'drawing' && drawMode === DRAW_MODES.MARBLES ? (
                            <LiveMarbleRaceStage
                                seed={drawState.seed}
                                participantIds={participantIds}
                                revealedCount={drawState.revealedCount || 0}
                                playersById={playersById}
                                onFinishIndex={isHost ? handleMarbleReveal : undefined}
                            />
                        ) : null}
                        {status === 'drawing' && drawMode === DRAW_MODES.WHEEL ? (
                            <LiveWheelDrawStage
                                seed={drawState.seed}
                                seedOrder={drawState.seedOrder || []}
                                revealedCount={drawState.revealedCount || 0}
                                playersById={playersById}
                                isHost={isHost}
                                autoDraw={autoDraw}
                                spinDurationSec={spinDurationSec}
                                onRevealNext={handleRevealNext}
                            />
                        ) : null}
                        {status === 'completed' ? (
                            <p className={classes.subtitle}>Draw complete — bracket is live.</p>
                        ) : null}
                    </div>
                    <LiveDrawBracketPreview pairs={previewPairs} />
                </div>
            )}
        </div>
    );
};

export default LiveDrawCeremony;