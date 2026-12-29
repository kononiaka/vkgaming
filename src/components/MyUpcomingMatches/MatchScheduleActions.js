import { useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocale } from '../../i18n/locale-context';
import AuthContext from '../../store/auth-context';
import { getFirebaseUid } from '../../api/authFetch';
import {
    buildParticipantUidMap,
    confirmProposedMatchTime,
    proposeMatchTime,
    withdrawMatchProposal
} from '../../utils/matchScheduleNegotiation';
import {
    formatMatchScheduleWithZone,
    fromDatetimeLocalValue,
    msUntil
} from '../tournaments/homm3/matchScheduleUtils';
import classes from './MatchScheduleActions.module.css';

const formatCountdown = (ms) => {
    if (ms == null || ms <= 0) {
        return null;
    }
    const totalMinutes = Math.floor(ms / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
};

const MatchScheduleActions = ({ match, tournamentsById, onUpdated }) => {
    const { t, locale } = useLocale();
    const authCtx = useContext(AuthContext);
    const inputId = useId();
    const pickerRef = useRef(null);
    const [busy, setBusy] = useState(false);
    const [now, setNow] = useState(() => Date.now());

    const actorUid = getFirebaseUid();
    const schedule = match.schedule || {};
    const tournament = tournamentsById?.[match.tournamentId];
    const canNegotiate = Boolean(actorUid && tournament);

    useEffect(() => {
        if (schedule.status !== 'confirmed' || !schedule.confirmedAt) {
            return undefined;
        }
        const timer = window.setInterval(() => setNow(Date.now()), 60000);
        return () => window.clearInterval(timer);
    }, [schedule.status, schedule.confirmedAt]);

    const countdownLabel = useMemo(() => {
        if (schedule.status !== 'confirmed' || !schedule.confirmedAt) {
            return null;
        }
        const remaining = msUntil(schedule.confirmedAt);
        const formatted = formatCountdown(remaining);
        return formatted ? t('myMatches.schedule.startsIn', { time: formatted }) : t('myMatches.schedule.started');
    }, [schedule.status, schedule.confirmedAt, t, now]);

    const confirmedLabel = schedule.confirmedAt
        ? formatMatchScheduleWithZone(schedule.confirmedAt, locale)
        : null;

    const handlePropose = async (iso) => {
        if (!canNegotiate || !iso) {
            return;
        }
        setBusy(true);
        try {
            await proposeMatchTime({
                matchScheduleId: match.matchScheduleId,
                tournamentId: match.tournamentId,
                stageIndex: match.stageIndex,
                pairIndex: match.pairIndex,
                proposedAtIso: iso,
                actorUid,
                participantUids: buildParticipantUidMap(tournament, match.team1, match.team2),
                actorNickname: authCtx.userNickName || null
            });
            onUpdated?.();
        } catch (error) {
            console.error(error);
            authCtx.setNotificationShown(true, t('myMatches.schedule.saveFailed'), 'error', 4);
        } finally {
            setBusy(false);
        }
    };

    const handleConfirm = async () => {
        if (!canNegotiate) {
            return;
        }
        setBusy(true);
        try {
            await confirmProposedMatchTime({
                matchScheduleId: match.matchScheduleId,
                tournamentId: match.tournamentId,
                stageIndex: match.stageIndex,
                pairIndex: match.pairIndex,
                schedule,
                actorNickname: authCtx.userNickName || null
            });
            onUpdated?.();
        } catch (error) {
            console.error(error);
            authCtx.setNotificationShown(true, t('myMatches.schedule.saveFailed'), 'error', 4);
        } finally {
            setBusy(false);
        }
    };

    const handleWithdraw = async () => {
        if (!canNegotiate) {
            return;
        }
        setBusy(true);
        try {
            await withdrawMatchProposal({
                matchScheduleId: match.matchScheduleId,
                tournamentId: match.tournamentId,
                stageIndex: match.stageIndex,
                pairIndex: match.pairIndex
            });
            onUpdated?.();
        } catch (error) {
            console.error(error);
            authCtx.setNotificationShown(true, t('myMatches.schedule.saveFailed'), 'error', 4);
        } finally {
            setBusy(false);
        }
    };

    const handlePickerChange = async (event) => {
        const iso = fromDatetimeLocalValue(event.target.value);
        await handlePropose(iso);
    };

    const openPicker = () => {
        const input = pickerRef.current;
        if (!input) {
            return;
        }
        if (typeof input.showPicker === 'function') {
            try {
                input.showPicker();
                return;
            } catch {
                input.click();
                return;
            }
        }
        input.click();
    };

    if (!canNegotiate) {
        return null;
    }

    return (
        <div className={classes.wrap} onClick={(event) => event.stopPropagation()}>
            {schedule.status === 'confirmed' && confirmedLabel ? (
                <div className={classes.confirmed}>
                    <span className={classes.badge}>{t('myMatches.schedule.status.confirmed')}</span>
                    <span className={classes.time}>{confirmedLabel}</span>
                    {countdownLabel ? <span className={classes.countdown}>{countdownLabel}</span> : null}
                </div>
            ) : null}

            {schedule.status === 'unscheduled' || !schedule.status ? (
                <div className={classes.row}>
                    <span className={`${classes.badge} ${classes.badgeMuted}`}>
                        {t('myMatches.schedule.status.unscheduled')}
                    </span>
                    <button type="button" className={classes.proposeBtn} onClick={openPicker} disabled={busy}>
                        {t('myMatches.schedule.propose')}
                    </button>
                    <input
                        ref={pickerRef}
                        id={inputId}
                        type="datetime-local"
                        className={classes.hiddenPicker}
                        onChange={handlePickerChange}
                        step={900}
                        disabled={busy}
                        tabIndex={-1}
                        aria-hidden="true"
                    />
                </div>
            ) : null}

            {schedule.status === 'proposed' && schedule.proposedAt ? (
                <div className={classes.proposed}>
                    <span className={classes.badge}>{t('myMatches.schedule.status.proposed')}</span>
                    <span className={classes.time}>{formatMatchScheduleWithZone(schedule.proposedAt, locale)}</span>
                    {schedule.proposedBy === actorUid ? (
                        <div className={classes.actions}>
                            <span className={classes.waiting}>{t('myMatches.schedule.waitingOpponent')}</span>
                            <button type="button" className={classes.btnGhost} onClick={handleWithdraw} disabled={busy}>
                                {t('myMatches.schedule.withdraw')}
                            </button>
                            <button type="button" className={classes.btnGhost} onClick={openPicker} disabled={busy}>
                                {t('myMatches.schedule.change')}
                            </button>
                        </div>
                    ) : (
                        <div className={classes.actions}>
                            <button type="button" className={classes.btnPrimary} onClick={handleConfirm} disabled={busy}>
                                {t('myMatches.schedule.accept')}
                            </button>
                            <button type="button" className={classes.btnGhost} onClick={openPicker} disabled={busy}>
                                {t('myMatches.schedule.counter')}
                            </button>
                        </div>
                    )}
                </div>
            ) : null}
        </div>
    );
};

export default MatchScheduleActions;