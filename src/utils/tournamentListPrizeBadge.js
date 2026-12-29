import { formatMatcherinoUsd, getTournamentMatcherinoUrl } from './matcherino';
import { getTournamentPrizeUsdForListFilter } from './tournamentListFilters';

export const getTournamentListPrizeBadge = (tournament, matcherinoByUrl = {}) => {
    const matcherinoLinked = Boolean(getTournamentMatcherinoUrl(tournament));
    const usd = getTournamentPrizeUsdForListFilter(tournament, matcherinoByUrl);
    return {
        matcherinoLinked,
        amountLabel: formatMatcherinoUsd(usd),
        showBadge: matcherinoLinked || usd > 0
    };
};
