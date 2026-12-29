import {
    getTournamentFormatTagLabels,
    isShowmatchTournament,
    normalizeShowmatchSeries,
    showmatchSeriesToPlayoffGamesValue
} from '../utils/tournamentFormats';
import { translate } from '../i18n/messages';

describe('tournamentFormats', () => {
    test('detects showmatch cups and series mapping', () => {
        expect(isShowmatchTournament({ type: 'showmatch' })).toBe(true);
        expect(normalizeShowmatchSeries('bo-5')).toBe('bo-5');
        expect(showmatchSeriesToPlayoffGamesValue('bo-3')).toBe('3');
    });

    test('builds localized format tags', () => {
        const tags = getTournamentFormatTagLabels(
            { type: 'showmatch', showmatchSeries: 'bo-5', teamFormat: '1v1' },
            (key) => translate('ru', key)
        );
        expect(tags[0].label).toBe('Шоу-матч');
    });
});