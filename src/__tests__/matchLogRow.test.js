import { fireEvent, render, screen } from '@testing-library/react';
import MatchLogRow from '../components/Games/Heroes3/MatchLogRow';
import { LocaleProvider } from '../i18n/locale-context';
import { normalizeMatchLogGame } from '../utils/matchLogDetails';

const renderMatchLogRow = (game, { locale = 'en' } = {}) => {
    if (locale) {
        window.localStorage.setItem('konoplay-locale', locale);
    }
    return render(
        <LocaleProvider>
            <MatchLogRow game={game} onSelect={() => {}} />
        </LocaleProvider>
    );
};

describe('MatchLogRow', () => {
    test('renders compact row with formatted date, badges, and winner highlight', () => {
        const game = normalizeMatchLogGame(
            {
                date: '2026-11-20T23:24:35.878Z',
                tournamentName: 'Autumn Cup',
                gameType: '3',
                stage: 'THIRD PLACE',
                opponent1: 'Alice',
                opponent2: 'Bob',
                opponent1Castle: 'Cove-Пиратская бухта',
                opponent2Castle: 'Fortress-Болото',
                score: '2-0',
                winner: 'Alice',
                games: [
                    {
                        color1: 'red',
                        color2: 'blue',
                        castle1: 'Cove',
                        castle2: 'Fortress',
                        gold1: 900,
                        gold2: -2100,
                        restart1_111: 1,
                        restart2_111: 2
                    }
                ]
            },
            'row-1'
        );

        renderMatchLogRow(game);

        expect(screen.getByText(/Nov/i)).toBeInTheDocument();
        expect(screen.getByText('Autumn Cup')).toBeInTheDocument();
        expect(screen.getByText('BO-3')).toBeInTheDocument();
        expect(screen.getByText('THIRD PLACE')).toBeInTheDocument();
        expect(screen.getByText('Cove')).toBeInTheDocument();
        expect(screen.getByText('Fortress')).toBeInTheDocument();
        expect(screen.getByAltText('Red flag')).toBeInTheDocument();
        expect(screen.getByAltText('Blue flag')).toBeInTheDocument();
        expect(screen.getByText('+900')).toBeInTheDocument();
        expect(screen.getByText('−2,100')).toBeInTheDocument();
        expect(screen.getByText('1×1.11')).toBeInTheDocument();
        expect(screen.getByText('2×1.11')).toBeInTheDocument();
        expect(screen.queryByText(/Winner:/i)).not.toBeInTheDocument();
    });

    test('expands to show per-map gold and restart chips', () => {
        const game = normalizeMatchLogGame(
            {
                opponent1: 'Alice',
                opponent2: 'Bob',
                games: [
                    {
                        castle1: 'Castle',
                        castle2: 'Rampart',
                        gold1: 900,
                        gold2: -2100,
                        restart1_111: 1,
                        restart2_111: 2,
                        restart2_112: 0
                    }
                ]
            },
            'row-expand'
        );

        renderMatchLogRow(game);

        fireEvent.click(screen.getByRole('button', { name: 'Expand maps' }));

        expect(screen.getAllByText('+900').length).toBeGreaterThanOrEqual(2);
        expect(screen.getAllByText('−2,100').length).toBeGreaterThanOrEqual(2);
        expect(screen.getByRole('button', { name: 'View match details' })).toBeInTheDocument();
    });

    test('renders without optional analytics fields', () => {
        const game = normalizeMatchLogGame(
            {
                date: '2026-01-01T12:00:00.000Z',
                tournamentName: 'Mini Cup',
                opponent1: 'X',
                opponent2: 'Y',
                score: '1-0'
            },
            'row-2'
        );

        renderMatchLogRow(game);

        expect(screen.getByText('Mini Cup')).toBeInTheDocument();
        expect(screen.getByText('X')).toBeInTheDocument();
        expect(screen.getByText('Y')).toBeInTheDocument();
        expect(screen.queryByText('BO-')).not.toBeInTheDocument();
    });

    test('shows Russian castle names when locale is ru', () => {
        const game = normalizeMatchLogGame(
            {
                opponent1: 'Alice',
                opponent2: 'Bob',
                opponent1Castle: 'Cove',
                opponent2Castle: 'Fortress-Болото',
                games: [{ castle1: 'Conflux', castle2: 'Dungeon' }]
            },
            'row-ru'
        );

        renderMatchLogRow(game, { locale: 'ru' });

        expect(screen.getByText('Пиратская бухта')).toBeInTheDocument();
        expect(screen.getByText('Болото')).toBeInTheDocument();
        expect(screen.queryByText('Cove')).not.toBeInTheDocument();
        expect(screen.queryByText('Fortress')).not.toBeInTheDocument();
    });
});
