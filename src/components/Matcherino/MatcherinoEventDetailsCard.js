import { useEffect, useState } from 'react';
import MatcherinoPrizePoolLinkBanner from './MatcherinoPrizePoolLinkBanner';
import { MATCHERINO_PLAYER_PAYOUT_ACCOUNT_NOTE } from './matcherinoComplianceCopy';
import {
    fetchMatcherinoEventDetailsByUrl,
    formatMatcherinoUsd,
    getTournamentMatcherinoUrl,
    normalizeMatcherinoUrl
} from '../../utils/matcherino';
import classes from './MatcherinoEventDetailsCard.module.css';

const formatMatcherinoStart = (startsAt) => {
    if (!startsAt) {
        return null;
    }
    const date = new Date(startsAt);
    if (Number.isNaN(date.getTime())) {
        return null;
    }
    return date.toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short'
    });
};

const MatcherinoEventDetailsCard = ({ matcherinoUrl, tournament = null, compact = false, defaultOpen = true }) => {
    const href = getTournamentMatcherinoUrl(tournament) || normalizeMatcherinoUrl(matcherinoUrl);
    const [loading, setLoading] = useState(Boolean(href));
    const [details, setDetails] = useState(null);

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            if (!href) {
                setDetails(null);
                setLoading(false);
                return;
            }

            setLoading(true);
            const live = await fetchMatcherinoEventDetailsByUrl(href);
            if (cancelled) {
                return;
            }

            setDetails(live.ok ? live : null);
            setLoading(false);
        };

        load();

        return () => {
            cancelled = true;
        };
    }, [href, tournament?.id, tournament?.matcherinoUrl, matcherinoUrl]);

    if (!href) {
        return null;
    }

    if (loading) {
        return (
            <div className={[classes.card, compact ? classes.compact : ''].filter(Boolean).join(' ')} aria-busy="true">
                <p className={classes.loading}>Loading external Matcherino event details…</p>
            </div>
        );
    }

    if (!details) {
        return <MatcherinoPrizePoolLinkBanner href={href} className={compact ? classes.compactBanner : ''} />;
    }

    const progressPct =
        details.goalUsd > 0 ? Math.min(100, Math.round((details.balanceUsd / details.goalUsd) * 100)) : 0;
    const startLabel = formatMatcherinoStart(details.startsAt);
    const recentSupporters = (details.supporters || []).slice(0, 5);
    const showCrowdfunding = !details.hideCrowdfunding && (details.goalUsd > 0 || details.balanceUsd > 0);

    return (
        <section
            className={[classes.card, compact ? classes.compact : ''].filter(Boolean).join(' ')}
            aria-label="External Matcherino event overview"
        >
            <details className={classes.details} open={defaultOpen}>
                <summary className={classes.summary}>
                    <span className={classes.summaryTitle}>External Matcherino Event Overview</span>
                    {details.statusLabel ? (
                        <span className={classes.statusPill}>{details.statusLabel}</span>
                    ) : null}
                </summary>

                <div className={classes.body}>
                    {details.bannerUrl ? (
                        <img
                            className={classes.banner}
                            src={details.bannerUrl}
                            alt=""
                            loading="lazy"
                            decoding="async"
                        />
                    ) : null}

                    <header className={classes.header}>
                        <h4 className={classes.eventTitle}>{details.title || 'Matcherino event'}</h4>
                        {details.organizerName ? (
                            <div className={classes.organizer}>
                                {details.organizerAvatarUrl ? (
                                    <img
                                        className={classes.organizerAvatar}
                                        src={details.organizerAvatarUrl}
                                        alt=""
                                        loading="lazy"
                                        decoding="async"
                                    />
                                ) : null}
                                <span>Organizer on Matcherino: {details.organizerName}</span>
                            </div>
                        ) : null}
                        {startLabel ? <p className={classes.metaLine}>Scheduled on Matcherino: {startLabel}</p> : null}
                    </header>

                    {details.description ? <p className={classes.description}>{details.description}</p> : null}

                    {showCrowdfunding ? (
                        <div className={classes.fundingBlock}>
                            <p className={classes.fundingLabel}>External Matcherino crowdfunding progress</p>
                            <div className={classes.progressTrack} aria-hidden="true">
                                <div className={classes.progressFill} style={{ width: `${progressPct}%` }} />
                            </div>
                            <p className={classes.fundingAmounts}>
                                {formatMatcherinoUsd(details.balanceUsd)}
                                {details.goalUsd > 0 ? ` of ${formatMatcherinoUsd(details.goalUsd)}` : ''}
                                {details.contributorCount > 0
                                    ? ` · ${details.contributorCount} contributor${details.contributorCount === 1 ? '' : 's'}`
                                    : ''}
                            </p>
                            <p className={classes.disclaimer}>
                                Crowdfunding and payouts are managed externally on Matcherino. KonoPlay does not hold
                                or pay prize money. {MATCHERINO_PLAYER_PAYOUT_ACCOUNT_NOTE}
                            </p>
                        </div>
                    ) : null}

                    {!showCrowdfunding ? (
                        <p className={classes.disclaimer}>{MATCHERINO_PLAYER_PAYOUT_ACCOUNT_NOTE}</p>
                    ) : null}

                    {Array.isArray(details.stretchGoals) && details.stretchGoals.length > 0 ? (
                        <ul className={classes.goalsList} aria-label="Matcherino crowdfunding goals">
                            {details.stretchGoals.map((goal) => (
                                <li
                                    key={goal.id}
                                    className={goal.unlocked ? classes.goalUnlocked : classes.goalLocked}
                                >
                                    {goal.thresholdUsd > 0 ? `${formatMatcherinoUsd(goal.thresholdUsd)} — ` : ''}
                                    {goal.title}
                                </li>
                            ))}
                        </ul>
                    ) : null}

                    {recentSupporters.length > 0 ? (
                        <ul className={classes.supportersList} aria-label="Recent Matcherino contributors">
                            {recentSupporters.map((supporter) => (
                                <li key={supporter.id}>
                                    <span className={classes.supporterName}>{supporter.nickname}</span>
                                    <span className={classes.supporterAmt}>
                                        {formatMatcherinoUsd(supporter.amountUsd)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    ) : null}

                    {details.participantsOnMatcherino > 0 ? (
                        <p className={classes.metaLine}>
                            {details.participantsOnMatcherino} participant
                            {details.participantsOnMatcherino === 1 ? '' : 's'} registered on Matcherino
                        </p>
                    ) : null}
                </div>
            </details>

            <MatcherinoPrizePoolLinkBanner href={href} className={classes.footerBanner} />
        </section>
    );
};

export default MatcherinoEventDetailsCard;