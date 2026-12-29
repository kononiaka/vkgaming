import { localizeGazetteCastleText, localizeGazetteIssueView } from '../utils/gazetteLocale';

describe('gazetteLocale', () => {
    test('strips bilingual castle tokens for RU', () => {
        expect(localizeGazetteCastleText('Tower-Башня held against Cove-Пиратская бухта', 'ru')).toBe(
            'Башня held against Пиратская бухта'
        );
    });

    test('uses English town names for EN locale', () => {
        expect(localizeGazetteCastleText('Tower-Башня vs Inferno', 'en')).toBe('Tower vs Inferno');
    });

    test('localizeGazetteIssueView formats headline and castle fields', () => {
        const view = localizeGazetteIssueView(
            {
                headline: 'Upset on Tower-Башня',
                body: 'Line with Tower-Башня',
                winnerCastle: 'Tower-Башня',
                loserCastle: 'Cove-Пиратская бухта'
            },
            'ru'
        );
        expect(view.headline).toBe('Upset on Башня');
        expect(view.winnerCastle).toBe('Башня');
        expect(view.loserCastle).toBe('Пиратская бухта');
    });
});