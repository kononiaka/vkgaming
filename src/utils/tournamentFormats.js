import { isDoublesTournament } from './tournamentDoubles';

const isChampionsLeagueType = (type) => type === 'champions-league' || type === 'champions-league-2gs';
const isChampionsLeagueTwoGroupType = (type) => type === 'champions-league-2gs';

export const TOURNAMENT_TYPE_SHOWMATCH = 'showmatch';
export const SHOWMATCH_SERIES_OPTIONS = ['bo-1', 'bo-3', 'bo-5'];

export const isShowmatchTournament = (tournament) => tournament?.type === TOURNAMENT_TYPE_SHOWMATCH;

export const normalizeShowmatchSeries = (raw) => {
    const value = String(raw || 'bo-3').toLowerCase();
    if (value === 'bo-1' || value === 'bo-5') {
        return value;
    }
    return 'bo-3';
};

export const showmatchSeriesToPlayoffGamesValue = (series) => {
    const normalized = normalizeShowmatchSeries(series);
    if (normalized === 'bo-5') {
        return '5';
    }
    if (normalized === 'bo-1') {
        return '1';
    }
    return '3';
};

/**
 * @param {object} tournament
 * @param {(key: string) => string} t
 */
export const getTournamentFormatTagLabels = (tournament, t = (key) => key) => {
    const tags = [];
    if (isShowmatchTournament(tournament)) {
        const series = normalizeShowmatchSeries(tournament.showmatchSeries);
        tags.push({
            key: 'showmatch',
            label: t('format.showmatch'),
            hint: series.toUpperCase()
        });
        return tags;
    }
    if (isDoublesTournament(tournament)) {
        tags.push({ key: '2v2', label: t('format.doubles') });
    } else {
        tags.push({ key: '1v1', label: t('format.solo') });
    }
    if (tournament?.loserBracket) {
        tags.push({ key: 'double', label: t('format.doubleElim') });
    }
    if (tournament?.type === 'cs-swiss') {
        tags.push({ key: 'cs-swiss', label: t('format.csSwiss') });
    }
    if (isChampionsLeagueType(tournament?.type)) {
        tags.push({
            key: 'cl',
            label: isChampionsLeagueTwoGroupType(tournament.type) ? t('format.clTwoGroups') : t('format.championsLeague')
        });
    } else if (tournament?.type === 'kick-off' && !tournament?.loserBracket) {
        tags.push({ key: 'kickoff', label: t('format.kickoff') });
    }
    return tags;
};