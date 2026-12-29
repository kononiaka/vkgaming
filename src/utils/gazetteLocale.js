import { formatCastleDisplayName } from './castleDisplayName';

/** Bilingual bracket values such as `Tower-Башня` embedded in Gazette prose. */
const BILINGUAL_CASTLE_RE = /([A-Za-z][A-Za-z]*?)-([\u0400-\u04FF][^\s,.;:!?)»]*)/g;

export const formatGazetteCastle = (castle, locale = 'en') => formatCastleDisplayName(castle, locale);

export const localizeGazetteCastleText = (text, locale = 'en') => {
    if (!text) {
        return text;
    }
    return String(text).replace(BILINGUAL_CASTLE_RE, (match) => formatCastleDisplayName(match, locale));
};

export const localizeGazetteIssueView = (issue, locale = 'en') => {
    if (!issue) {
        return issue;
    }
    return {
        ...issue,
        headline: localizeGazetteCastleText(issue.headline, locale),
        body: localizeGazetteCastleText(issue.body, locale),
        winnerCastle: formatGazetteCastle(issue.winnerCastle, locale),
        loserCastle: formatGazetteCastle(issue.loserCastle, locale)
    };
};