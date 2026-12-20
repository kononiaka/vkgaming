import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { submitPilotBugReport } from '../../../api/pilotBugReports';
import { useIncludeDemoContent } from '../../../context/demo-view-mode-context';
import AuthContext from '../../../store/auth-context';
import { hasHotaMatchRegulations } from '../../../utils/hotaTemplatePresets';
import { isStrictCastlePickEnabled } from '../../../utils/tournamentVisibility';
import {
    buildPilotBugReportContext,
    formatPilotBugContextBlock,
    getPilotBugReportCooldownRemainingMs,
    markPilotBugReportCooldown,
    PILOT_BUG_DESCRIPTION_MAX,
    validatePilotBugReportForm
} from '../../../utils/pilotBugReport';

import classes from './PilotBugReportButton.module.css';

const STATES = Object.freeze({
    IDLE: 'idle',
    SUBMITTING: 'submitting',
    SENT: 'sent',
    ERROR: 'error'
});

/**
 * Lightweight in-tournament bug report for HotA pilot cups.
 */
const PilotBugReportButton = ({
    tournament,
    tournamentId,
    matchId = null,
    strictCastlePick = null,
    extraContext = null,
    variant = 'default',
    className = ''
}) => {
    const authCtx = useContext(AuthContext);
    const includeDemo = useIncludeDemoContent();
    const viewMode = includeDemo ? 'DEMO' : 'LIVE';

    const resolvedTournamentId = tournamentId || tournament?.id || null;
    const showForTournament = tournament ? hasHotaMatchRegulations(tournament) : true;

    let strictPick = null;
    if (strictCastlePick != null) {
        strictPick = strictCastlePick === true;
    } else if (tournament) {
        strictPick = isStrictCastlePickEnabled(tournament);
    }

    const context = useMemo(
        () =>
            buildPilotBugReportContext({
                tournamentId: resolvedTournamentId,
                matchId,
                strictCastlePick: strictPick,
                viewMode,
                extraContext
            }),
        [resolvedTournamentId, matchId, strictPick, viewMode, extraContext]
    );

    const [open, setOpen] = useState(false);
    const [description, setDescription] = useState('');
    const [screenshotUrl, setScreenshotUrl] = useState('');
    const [state, setState] = useState(STATES.IDLE);
    const [errorMessage, setErrorMessage] = useState('');
    const [reportId, setReportId] = useState('');
    const [cooldownMs, setCooldownMs] = useState(() => getPilotBugReportCooldownRemainingMs());

    useEffect(() => {
        if (!open) {
            return undefined;
        }

        const tick = () => setCooldownMs(getPilotBugReportCooldownRemainingMs());
        tick();
        const id = window.setInterval(tick, 1000);
        return () => window.clearInterval(id);
    }, [open, state]);

    const closeModal = useCallback(() => {
        if (state === STATES.SUBMITTING) {
            return;
        }
        setOpen(false);
        if (state === STATES.SENT) {
            setDescription('');
            setScreenshotUrl('');
            setState(STATES.IDLE);
            setReportId('');
            setErrorMessage('');
        }
    }, [state]);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setErrorMessage('');

        const remaining = getPilotBugReportCooldownRemainingMs();
        if (remaining > 0) {
            setState(STATES.ERROR);
            setErrorMessage(`Please wait ${Math.ceil(remaining / 1000)}s before sending another report.`);
            return;
        }

        const validation = validatePilotBugReportForm({ description, screenshotUrl });
        if (!validation.ok) {
            setState(STATES.ERROR);
            setErrorMessage(validation.message);
            return;
        }

        setState(STATES.SUBMITTING);

        try {
            const result = await submitPilotBugReport({
                description: validation.description,
                screenshotUrl: validation.screenshotUrl,
                context
            });

            markPilotBugReportCooldown();
            setCooldownMs(getPilotBugReportCooldownRemainingMs());
            setReportId(result.reportId || '');
            setState(STATES.SENT);
        } catch (submitError) {
            setState(STATES.ERROR);
            setErrorMessage(submitError.message || 'Could not send the report.');
        }
    };

    if (!showForTournament) {
        return null;
    }

    const triggerClass = [classes.trigger, variant === 'inline' ? classes.triggerInline : '', className]
        .filter(Boolean)
        .join(' ');

    const cooldownBlocked = cooldownMs > 0 && state !== STATES.SENT;

    return (
        <>
            <button
                type="button"
                className={triggerClass}
                onClick={() => {
                    setOpen(true);
                    setState(STATES.IDLE);
                    setErrorMessage('');
                }}
            >
                Report bug
            </button>

            {open ? (
                <div
                    className={classes.backdrop}
                    role="presentation"
                    onClick={() => {
                        closeModal();
                    }}
                >
                    <div
                        className={classes.dialog}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="pilotBugReportTitle"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <h3 id="pilotBugReportTitle" className={classes.title}>
                            Report a bug
                        </h3>
                        <p className={classes.lead}>
                            HotA pilot feedback — we attach page and cup context automatically. No passwords or tokens
                            are collected.
                        </p>

                        {state === STATES.SENT ? (
                            <>
                                <p className={classes.success}>
                                    Thanks! Report received
                                    {reportId ? (
                                        <>
                                            {' '}
                                            (<code>{reportId}</code>)
                                        </>
                                    ) : null}
                                    .
                                </p>
                                <div className={classes.actions}>
                                    <button type="button" className={classes.secondaryBtn} onClick={closeModal}>
                                        Close
                                    </button>
                                </div>
                            </>
                        ) : !authCtx.isLogged ? (
                            <>
                                <p className={classes.lead}>
                                    Sign in so we can attach your reporter ID. <Link to="/auth">Continue with Twitch</Link>
                                </p>
                                <div className={classes.actions}>
                                    <button type="button" className={classes.secondaryBtn} onClick={closeModal}>
                                        Close
                                    </button>
                                </div>
                            </>
                        ) : (
                            <form onSubmit={handleSubmit}>
                                <label className={classes.field}>
                                    <span className={classes.label}>What went wrong?</span>
                                    <textarea
                                        className={classes.textarea}
                                        value={description}
                                        onChange={(event) => setDescription(event.target.value)}
                                        maxLength={PILOT_BUG_DESCRIPTION_MAX}
                                        required
                                        disabled={state === STATES.SUBMITTING}
                                        placeholder="Briefly describe what you expected vs what happened."
                                    />
                                </label>

                                <label className={classes.field}>
                                    <span className={classes.label}>Screenshot / clip link (optional)</span>
                                    <input
                                        type="url"
                                        className={classes.input}
                                        value={screenshotUrl}
                                        onChange={(event) => setScreenshotUrl(event.target.value)}
                                        disabled={state === STATES.SUBMITTING}
                                        placeholder="https://..."
                                    />
                                </label>

                                <pre className={classes.contextPreview} aria-label="Attached context preview">
                                    {formatPilotBugContextBlock(context)}
                                </pre>

                                {errorMessage ? (
                                    <p className={classes.error} role="alert">
                                        {errorMessage}
                                    </p>
                                ) : null}

                                {cooldownBlocked ? (
                                    <p className={classes.lead}>Cooldown: {Math.ceil(cooldownMs / 1000)}s</p>
                                ) : null}

                                <div className={classes.actions}>
                                    <button
                                        type="button"
                                        className={classes.secondaryBtn}
                                        onClick={closeModal}
                                        disabled={state === STATES.SUBMITTING}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className={classes.primaryBtn}
                                        disabled={state === STATES.SUBMITTING || cooldownBlocked}
                                    >
                                        {state === STATES.SUBMITTING ? 'Sending…' : 'Send report'}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            ) : null}
        </>
    );
};

export default PilotBugReportButton;
