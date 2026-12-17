import { useContext, useEffect, useState } from 'react';
import { FIREBASE_DATABASE_URL } from '../../config/firebase';
import { authFetch } from '../../api/authFetch';
import AuthContext from '../../store/auth-context';
import {
    MIN_MATCHERINO_SEED_USD,
    normalizeMatcherinoUrl,
    validateMatcherinoPrizePoolSeed
} from '../../utils/matcherino';

import classes from './MatcherinoUrlEditor.module.css';

const MatcherinoUrlEditor = ({ tournamentId, initialUrl = '', onSaved, className = '' }) => {
    const authCtx = useContext(AuthContext);
    const [value, setValue] = useState(initialUrl || '');
    const [saving, setSaving] = useState(false);
    const [checkingPool, setCheckingPool] = useState(false);
    const [poolFeedback, setPoolFeedback] = useState('');

    useEffect(() => {
        setValue(initialUrl || '');
        setPoolFeedback('');
    }, [initialUrl, tournamentId]);

    const runPoolCheck = async (normalizedUrl) => {
        if (!normalizedUrl) {
            setPoolFeedback('');
            return { allowed: true };
        }

        setCheckingPool(true);
        try {
            const result = await validateMatcherinoPrizePoolSeed(normalizedUrl);
            if (result.status === 'below_minimum') {
                const message = `Matcherino prize pool must be at least $${MIN_MATCHERINO_SEED_USD} (currently $${result.balanceUsd.toFixed(2)}).`;
                setPoolFeedback(message);
                return { allowed: false, message };
            }
            if (result.status === 'skipped') {
                setPoolFeedback(
                    'Could not verify Matcherino balance (network or API). You can still save the link — seed at least $10 on Matcherino.'
                );
                return { allowed: true, skipped: true };
            }
            setPoolFeedback(`Matcherino balance verified: $${result.balanceUsd.toFixed(2)}.`);
            return { allowed: true };
        } finally {
            setCheckingPool(false);
        }
    };

    const handleBlur = async () => {
        const trimmed = value.trim();
        const normalized = trimmed ? normalizeMatcherinoUrl(trimmed) : null;
        if (trimmed && !normalized) {
            setPoolFeedback('Enter a valid Matcherino tournament link.');
            return;
        }
        await runPoolCheck(normalized);
    };

    const handleSave = async () => {
        const trimmed = value.trim();
        const normalized = trimmed ? normalizeMatcherinoUrl(trimmed) : null;

        if (trimmed && !normalized) {
            authCtx.setNotificationShown(
                true,
                'Enter a valid Matcherino tournament link (https://matcherino.com/...).',
                'warning',
                6
            );
            return;
        }

        const poolCheck = await runPoolCheck(normalized);
        if (!poolCheck.allowed) {
            authCtx.setNotificationShown(true, poolCheck.message, 'warning', 8);
            return;
        }

        setSaving(true);
        try {
            const response = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/matcherinoUrl.json`,
                {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(normalized)
                }
            );
            if (!response.ok) {
                throw new Error('Could not save Matcherino link.');
            }
            authCtx.setNotificationShown(true, 'Matcherino prize pool link saved.', 'success', 4);
            onSaved?.(normalized);
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not save Matcherino link.', 'error', 5);
        } finally {
            setSaving(false);
        }
    };

    return (
        <fieldset className={`${classes.editor} ${className}`}>
            <legend className={classes.legend}>Matcherino prize pool (optional)</legend>
            <ol className={classes.steps}>
                <li>
                    Create your cup on{' '}
                    <a href="https://matcherino.com" target="_blank" rel="noopener noreferrer">
                        matcherino.com
                    </a>
                    .
                </li>
                <li>Seed the Matcherino bounty with at least $10.</li>
                <li>Paste the public tournament page URL below so players can contribute to the prize pool.</li>
            </ol>
            <label className={classes.label} htmlFor={`matcherino-url-${tournamentId}`}>
                Matcherino page URL
            </label>
            <input
                id={`matcherino-url-${tournamentId}`}
                className={classes.input}
                type="url"
                value={value}
                onChange={(event) => {
                    setValue(event.target.value);
                    setPoolFeedback('');
                }}
                onBlur={handleBlur}
                placeholder="https://matcherino.com/t/tournament/…"
                autoComplete="off"
            />
            {poolFeedback ? (
                <p
                    className={`${classes.poolFeedback} ${poolFeedback.includes('must be at least') ? classes.poolError : classes.poolHint}`}
                >
                    {checkingPool ? 'Checking Matcherino balance…' : poolFeedback}
                </p>
            ) : checkingPool ? (
                <p className={classes.poolHint}>Checking Matcherino balance…</p>
            ) : null}
            <button type="button" className={classes.saveBtn} onClick={handleSave} disabled={saving || checkingPool}>
                {saving ? 'Saving…' : 'Save Matcherino link'}
            </button>
        </fieldset>
    );
};

export default MatcherinoUrlEditor;
