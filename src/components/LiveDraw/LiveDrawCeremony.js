import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AuthContext from '../../store/auth-context';
import { getFirebaseUid } from '../../api/authFetch';
import SpinningWheel from '../SpinningWheel/SpinningWheel';
import {
    clearLocalDrawState,
    completeLiveDraw,
    fetchTournamentDrawState,
    isLiveDrawFirebaseSyncEnabled,
    persistLocalDrawState,
    resolveInitialDrawState,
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
import LiveDrawRevealPopup from './LiveDrawRevealPopup';
import LiveMarbleRaceStage from './LiveMarbleRaceStage';
import LiveWheelDrawStage from './LiveWheelDrawStage';
import classes from './LiveDraw.module.css';

const REVEAL_POPUP_MS = 5000;

const LiveDrawCeremony = ({
    tournamentId,
    tournament,
    players,
    onStartTournament,
    presentationMode = 'wheel',
    compact = false
}) => {
    const authCtx = useContext(AuthContext);
    const [drawState, setDrawState] = useState(() =>
        resolveInitialDrawState(tournamentId, tournament?.drawState || null)
    );
    const [autoDraw, setAutoDraw] = useState(false);
    const [lockedBanner, setLockedBanner] = useState(false);
    const [drawSyncWarning, setDrawSyncWarning] = useState('');
    const drawRunsLocalOnly = !isLiveDrawFirebaseSyncEnabled();
    const [spinDurationSec] = useState(3);
    const [revealPopup, setRevealPopup] = useState(null);

    const drawStateRef = useRef(drawState);
    const lastRevealToastCountRef = useRef(0);
    const revealPopupTimerRef = useRef(null);
    const playersByIdRef = useRef({});
    const isHostRef = useRef(false);
    const finishStartedRef = useRef(false);
    const revealChainRef = useRef(Promise.resolve());
    const pendingRevealMaxRef = useRef(0);
    const onStartTournamentRef = useRef(onStartTournament);

    const drawMode = useMemo(() => resolveDrawMode(tournament), [tournament]);
    const participants = useMemo(() => getLiveDrawParticipants(players), [players]);
    const participantIds = useMemo(() => participants.map((p) => p.id), [participants]);
    const playersById = useMemo(() => {
        const map = {};
        participants.forEach((entry) => {
            map[entry.id] = entry.player;
        });
        return map;
    }, [participants]);
    playersByIdRef.current = playersById;

    const starsByName = useMemo(() => {
        const map = {};
        participants.forEach(({ player }) => {
            const name = player?.name;
            if (!name) {
                return;
            }
            const stars = Number(player.stars);
            map[name] = Number.isFinite(stars) && stars > 0 ? stars : 0;
        });
        return map;
    }, [participants]);

    const drawSessionKey = useMemo(
        () => `${drawState?.seed ?? ''}:${drawState?.startedAt ?? ''}:${drawState?.status ?? ''}`,
        [drawState?.seed, drawState?.startedAt, drawState?.status]
    );

    useEffect(() => {
        lastRevealToastCountRef.current = drawState?.revealedCount ?? 0;
    }, [drawSessionKey]); // eslint-disable-line react-hooks/exhaustive-deps -- sync ref only on session change

    useEffect(() => {
        const count = drawState?.revealedCount || 0;
        const seedOrder = drawState?.seedOrder;
        if (drawState?.status !== 'drawing' || !Array.isArray(seedOrder) || seedOrder.length === 0) {
            return;
        }
        if (count <= lastRevealToastCountRef.current) {
            return;
        }

        const participantId = seedOrder[count - 1];
        const player = participantId ? playersByIdRef.current[participantId] : null;
        const name = player?.name || participantId;
        if (!name) {
            lastRevealToastCountRef.current = count;
            return;
        }

        lastRevealToastCountRef.current = count;
        const stars = Number(player?.stars) || 0;
        setRevealPopup({ name, stars, key: `${drawSessionKey}-${count}` });

        if (revealPopupTimerRef.current) {
            clearTimeout(revealPopupTimerRef.current);
        }
        revealPopupTimerRef.current = setTimeout(() => {
            revealPopupTimerRef.current = null;
            setRevealPopup(null);
        }, REVEAL_POPUP_MS);
    }, [drawState?.revealedCount, drawState?.seedOrder, drawState?.status, drawSessionKey]);

    useEffect(
        () => () => {
            if (revealPopupTimerRef.current) {
                clearTimeout(revealPopupTimerRef.current);
            }
        },
        []
    );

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
        return pairsFromPartialReveal(templatePairs, drawState.seedOrder, playersById, drawState.revealedCount || 0);
    }, [drawState, templatePairs, playersById]);

    const applyDrawState = useCallback(
        (next) => {
            drawStateRef.current = next;
            setDrawState(next);
            if (drawRunsLocalOnly && next) {
                persistLocalDrawState(tournamentId, next);
            }
        },
        [drawRunsLocalOnly, tournamentId]
    );

    const finishDraw = useCallback(
        async (state) => {
            if (finishStartedRef.current) {
                return;
            }
            finishStartedRef.current = true;
            try {
                const completed = await completeLiveDraw(tournamentId, state);
                applyDrawState(completed);
                clearLocalDrawState(tournamentId);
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
                    }
                }
            });
    }, [applyDrawState, tournamentId]);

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
        if (!isLiveDrawFirebaseSyncEnabled()) {
            return;
        }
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
            setDrawSyncWarning(
                drawRunsLocalOnly
                    ? 'Local-only draw (localhost admin). Marbles and bracket preview work here; sign in with Twitch/YouTube to sync spectators and production.'
                    : ''
            );
        } catch (error) {
            console.error('Failed to start live draw', error);
            setDrawSyncWarning(
                drawRunsLocalOnly
                    ? 'Could not start live draw. Try refreshing the page.'
                    : 'Could not start live draw on the server. Sign in as cup host or site admin, deploy database rules (drawState), then retry.'
            );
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
        } catch (error) {
            console.error('Skip to final failed', error);
            setDrawSyncWarning('Could not skip to final bracket on the server.');
        }
    };

    const handleStartTournamentFromDraw = async () => {
        if (!isHost || !drawState?.seedOrder?.length) {
            return;
        }
        const current = drawStateRef.current;
        if (!current || (current.revealedCount || 0) < current.seedOrder.length) {
            setDrawSyncWarning('Reveal every bracket slot before starting the tournament.');
            return;
        }
        await finishDraw({
            ...current,
            revealedCount: current.seedOrder.length,
            status: 'drawing'
        });
    };

    const handleRerunDraw = async () => {
        if (!isHost || !drawMode) {
            return;
        }
        const ok = window.confirm(
            'Run a new marble race? This replaces the current draw order. The bracket preview will reset until the new race finishes.'
        );
        if (!ok) {
            return;
        }
        try {
            finishStartedRef.current = false;
            pendingRevealMaxRef.current = 0;
            const ids = participants.map((p) => p.id);
            const next = await startLiveDraw(tournamentId, drawMode, ids);
            applyDrawState(next);
            setDrawSyncWarning(
                drawRunsLocalOnly
                    ? 'Local-only draw (localhost admin). Marbles and bracket preview work here; sign in with Twitch/YouTube to sync spectators and production.'
                    : ''
            );
        } catch (error) {
            console.error('Failed to re-run live draw', error);
            setDrawSyncWarning(
                drawRunsLocalOnly
                    ? 'Could not re-run live draw. Try refreshing the page.'
                    : 'Could not re-run the draw on the server. Sign in as cup host or site admin, deploy database rules (drawState), then retry.'
            );
        }
    };

    useEffect(() => {
        if (!isHost || !drawMode || drawRunsLocalOnly) {
            return undefined;
        }
        let cancelled = false;
        (async () => {
            try {
                const remote = await fetchTournamentDrawState(tournamentId);
                if (cancelled) {
                    return;
                }
                if (remote) {
                    return;
                }
                if (drawStateRef.current?.status === 'drawing') {
                    return;
                }
                const idle = createIdleDrawState(drawMode);
                await writeTournamentDrawState(tournamentId, idle);
                if (!cancelled && drawStateRef.current?.status !== 'drawing') {
                    applyDrawState(idle);
                }
            } catch (error) {
                console.error('Failed to initialize draw state', error);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [applyDrawState, drawMode, drawRunsLocalOnly, isHost, tournamentId]);

    if (presentationMode === 'champions-league') {
        return <SpinningWheel players={players} onStartTournament={onStartTournament} mode="champions-league" />;
    }

    const status = drawState?.status || 'idle';
    const seedOrderLength = drawState?.seedOrder?.length || 0;
    const allRevealed =
        seedOrderLength > 0 && (drawState?.revealedCount || 0) >= seedOrderLength && status === 'drawing';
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
                        {status === 'drawing' && !allRevealed ? (
                            <button type="button" className={classes.secondaryBtn} onClick={handleSkipToFinal}>
                                Skip to final bracket
                            </button>
                        ) : null}
                        {status === 'drawing' ? (
                            <button type="button" className={classes.secondaryBtn} onClick={handleRerunDraw}>
                                Re-run draw
                            </button>
                        ) : null}
                        {allRevealed ? (
                            <button
                                type="button"
                                className={classes.primaryBtn}
                                onClick={handleStartTournamentFromDraw}
                            >
                                Start tournament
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
                <div className={classes.layoutWithReveal}>
                    {revealPopup ? (
                        <LiveDrawRevealPopup key={revealPopup.key} name={revealPopup.name} stars={revealPopup.stars} />
                    ) : null}
                    <div className={classes.layout}>
                        <div className={classes.stagePanel}>
                            {status === 'drawing' && drawMode === DRAW_MODES.MARBLES ? (
                                <LiveMarbleRaceStage
                                    seed={drawState.seed}
                                    seedOrder={drawState.seedOrder || []}
                                    participantIds={participantIds}
                                    revealedCount={drawState.revealedCount || 0}
                                    playersById={playersById}
                                    onFinishIndex={isHost ? handleMarbleReveal : undefined}
                                    pauseRace={allRevealed}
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
                            {allRevealed ? (
                                <p className={classes.subtitle}>
                                    Bracket order is set — the last player was placed automatically. Start the
                                    tournament when you are ready
                                    {drawMode === DRAW_MODES.MARBLES
                                        ? ', or re-run the draw for a new race'
                                        : ', or re-run the draw'}
                                    .
                                </p>
                            ) : null}
                            {status === 'completed' ? (
                                <p className={classes.subtitle}>Draw complete — bracket is live.</p>
                            ) : null}
                        </div>
                        <LiveDrawBracketPreview pairs={previewPairs} starsByName={starsByName} />
                    </div>
                </div>
            )}
        </div>
    );
};

export default LiveDrawCeremony;
