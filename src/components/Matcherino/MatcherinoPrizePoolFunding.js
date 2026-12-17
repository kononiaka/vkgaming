import { useEffect, useMemo, useState } from 'react';
import {
    buildPrizePoolEntryFromSources,
    formatSupporterRowsForUi,
    getFundingProgress,
    formatFundingUsd,
    getTournamentFundingGoalUsd,
    getTournamentPrizePoolBalanceUsd,
    resolveTournamentSupporterRows
} from '../../utils/prizePoolData';
import { fetchMatcherinoBountyByUrl, getTournamentMatcherinoUrl } from '../../utils/matcherino';

import classes from './MatcherinoPrizePoolFunding.module.css';

const useTournamentMatcherinoPrizePool = (tournament) => {
    const matcherinoUrl = getTournamentMatcherinoUrl(tournament);
    const [loading, setLoading] = useState(Boolean(matcherinoUrl));
    const [matcherinoLive, setMatcherinoLive] = useState(null);

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            if (!matcherinoUrl) {
                setMatcherinoLive(null);
                setLoading(false);
                return;
            }

            setLoading(true);
            const live = await fetchMatcherinoBountyByUrl(matcherinoUrl);
            if (!cancelled) {
                setMatcherinoLive(live.ok ? live : null);
                setLoading(false);
            }
        };

        load();
        const interval = setInterval(load, 120_000);

        return () => {
            cancelled = true;
            clearInterval(interval);
        };
    }, [matcherinoUrl, tournament?.id]);

    return useMemo(() => {
        const goalUsd = getTournamentFundingGoalUsd(tournament);
        const collected = getTournamentPrizePoolBalanceUsd(tournament, matcherinoLive);
        const progressPct = getFundingProgress(collected, goalUsd);
        const supporters = formatSupporterRowsForUi(resolveTournamentSupporterRows(tournament, matcherinoLive), {
            limit: 8
        });
        const entry = buildPrizePoolEntryFromSources(tournament, tournament?.id, matcherinoLive);

        return {
            loading,
            goalUsd,
            collected,
            collectedLabel: formatFundingUsd(collected),
            goalLabel: formatFundingUsd(goalUsd),
            progressPct,
            supporters: entry.recentFunding.length ? entry.recentFunding : supporters,
            showProgress: collected > 0 || goalUsd > 0
        };
    }, [loading, matcherinoLive, tournament]);
};

const MatcherinoPrizePoolFunding = ({ tournament }) => {
    const { loading, collectedLabel, goalLabel, progressPct, supporters, showProgress } =
        useTournamentMatcherinoPrizePool(tournament);

    if (loading) {
        return <p className={classes.loading}>Loading prize pool…</p>;
    }

    if (!showProgress && supporters.length === 0) {
        return null;
    }

    return (
        <div className={classes.root}>
            {showProgress ? (
                <div className={classes.progressTrack} aria-hidden="true">
                    <div className={classes.progressFill} style={{ width: `${progressPct}%` }} />
                    <span className={classes.progressLabel}>
                        Collected {collectedLabel}
                        {goalLabel ? <span className={classes.progressGoal}> / {goalLabel}</span> : null}
                    </span>
                </div>
            ) : null}
            {supporters.length > 0 ? (
                <div className={classes.supporters}>
                    <h5 className={classes.supportersTitle}>Supporters</h5>
                    <ul className={classes.supportersList} aria-label="Prize pool supporters">
                        {supporters.map((gift) => (
                            <li key={gift.id} className={classes.supportersItem}>
                                <span className={classes.supportersAmt}>{gift.amountLabel}</span>
                                <span className={classes.supportersMeta}>
                                    <span className={classes.supportersName}>{gift.detail}</span>
                                    {gift.message ? (
                                        <span className={classes.supportersMessage}>{gift.message}</span>
                                    ) : null}
                                    {gift.whenLabel ? (
                                        <span className={classes.supportersWhen}>{gift.whenLabel}</span>
                                    ) : null}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : null}
        </div>
    );
};

export default MatcherinoPrizePoolFunding;
export { useTournamentMatcherinoPrizePool };
