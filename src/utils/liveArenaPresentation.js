import { formatStageLabelForDisplay, formatTournamentTypeLabel } from './matchFixtureLabels';

const MAP_TEMPLATE_KEYS = ['template', 'templateName', 'mapTemplate', 'mapName', 'map'];

export const formatSeriesBoLabel = (seriesType) => {
    if (seriesType === 'bo-5') {
        return 'BO5';
    }
    if (seriesType === 'bo-3') {
        return 'BO3';
    }
    return 'BO1';
};

export const buildSeriesGameLabel = (seriesType, gameNumber) => {
    const boLabel = formatSeriesBoLabel(seriesType);
    const parsedGameNumber = Number(gameNumber);

    if (Number.isFinite(parsedGameNumber) && parsedGameNumber > 0) {
        return `Game ${parsedGameNumber} of ${boLabel}`;
    }

    return `Series · ${boLabel}`;
};

export const pickMapTemplateFromGame = (game) => {
    if (!game) {
        return null;
    }

    for (const key of MAP_TEMPLATE_KEYS) {
        const value = game?.[key];
        if (value != null && String(value).trim() !== '') {
            return String(value).trim();
        }
    }

    return null;
};

export const buildLiveMapContextLines = (match) => {
    if (!match) {
        return [];
    }

    const lines = [buildSeriesGameLabel(match.type, match.gameNumber)];

    if (match.castle1 && match.castle2) {
        lines.push(`Castles: ${match.castle1} vs ${match.castle2}`);
    } else if (match.castle1 || match.castle2) {
        lines.push(`Castles: ${[match.castle1, match.castle2].filter(Boolean).join(' vs ')}`);
    }

    if (match.mapTemplate) {
        lines.push(`Map template: ${match.mapTemplate}`);
    }

    const status = String(match.gameStatus || '').trim();
    if (status && status !== 'Not Started') {
        lines.push(`Map status: ${status}`);
    } else if (match.variant === 'live' && !match.castle1 && !match.castle2) {
        lines.push('Waiting for castle picks or map start.');
    }

    return lines;
};

export const buildFeaturedBannerMeta = ({ tournamentType, stageLabel }) => {
    const typeLabel = formatTournamentTypeLabel(tournamentType);
    const stage = formatStageLabelForDisplay(stageLabel);
    return [typeLabel, stage].filter(Boolean).join(' · ');
};
