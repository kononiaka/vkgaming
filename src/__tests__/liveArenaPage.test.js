import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LiveArenaPage from '../components/LiveArena/LiveArenaPage';
import MatchAnnouncementCard from '../components/MatchAnnouncement/MatchAnnouncementCard';
import { fetchMatchCenterMatches } from '../utils/matchCenterData';
import { fetchTwitchLiveLogins } from '../api/twitchStreams';
import { LocaleProvider } from '../i18n/locale-context';
import { DemoViewModeProvider } from '../context/demo-view-mode-context';
import AuthContext from '../store/auth-context';

const renderWithAppProviders = (ui) =>
    render(
        <MemoryRouter>
            <AuthContext.Provider value={{ isAdmin: false }}>
                <LocaleProvider>
                    <DemoViewModeProvider>{ui}</DemoViewModeProvider>
                </LocaleProvider>
            </AuthContext.Provider>
        </MemoryRouter>
    );

jest.mock('../utils/matchCenterData');
jest.mock('../api/twitchStreams');
jest.mock('../hooks/useHotaWinProbs', () => ({
    useHotaWinProbs: () => ({})
}));
jest.mock('../hooks/useHeadToHeadStats', () => ({
    useHeadToHeadStats: () => ({
        stats: null,
        loading: false,
        open: false,
        showHeadToHeadStats: jest.fn(),
        closeHeadToHeadStats: jest.fn()
    }),
    canShowHeadToHeadStats: (team1, team2) => Boolean(team1 && team2 && team1 !== 'TBD' && team2 !== 'TBD')
}));

const featuredLiveMatch = {
    tournamentId: 'cup-live',
    tournamentName: 'PRE-RELEASE TOURNAMENT',
    tournamentType: 'swiss',
    stageLabel: 'Final',
    team1: 'Alice',
    team2: 'Bob',
    team1Avatar: null,
    team2Avatar: null,
    score1: 0,
    score2: 1,
    type: 'bo-5',
    stageIndex: 0,
    pairIndex: 0,
    gameNumber: 2,
    castle1: 'Castle',
    castle2: 'Rampart',
    mapTemplate: 'Jebus Cross',
    gameStatus: 'In Progress',
    variant: 'live',
    sessionActive: true,
    team1Prediction: 48.6,
    team2Prediction: 51.4
};

describe('LiveArenaPage polish', () => {
    beforeEach(() => {
        fetchMatchCenterMatches.mockResolvedValue({
            liveGames: [featuredLiveMatch],
            upcomingMatches: []
        });
        fetchTwitchLiveLogins.mockResolvedValue(new Set());

        global.fetch = jest.fn((url) => {
            if (String(url).includes('/games/heroes3.json')) {
                return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
            }
            return Promise.resolve({ ok: false, json: () => Promise.resolve(null) });
        });
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('renders featured map context instead of placeholder copy when one live match is featured', async () => {
        renderWithAppProviders(<LiveArenaPage />);

        await waitFor(() => {
            expect(screen.getByText('Featured series')).toBeInTheDocument();
        });

        const featuredMapPanel = screen.getByText('Featured series').parentElement;
        expect(within(featuredMapPanel).getByText('Game 2 of BO5')).toBeInTheDocument();
        expect(within(featuredMapPanel).getByText('Castles: Castle vs Rampart')).toBeInTheDocument();
        expect(screen.queryByText('Featured match shown above.')).not.toBeInTheDocument();
    });

    test('Twitch empty state keeps guidance and adds match quick links', async () => {
        renderWithAppProviders(<LiveArenaPage />);

        await waitFor(() => {
            expect(screen.getByText('No Twitch broadcast detected')).toBeInTheDocument();
        });

        expect(screen.getByText(/Link your Twitch account via sign-in to enable Watch buttons/)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Cup bracket' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Match details' })).toBeInTheDocument();
    });

    test('upcoming fixtures empty state links to active tournaments', async () => {
        renderWithAppProviders(<LiveArenaPage />);

        await waitFor(() => {
            expect(screen.getByText('No fixtures on the slate')).toBeInTheDocument();
        });

        expect(screen.getByRole('link', { name: /Find a cup to join/ })).toHaveAttribute(
            'href',
            '/tournaments/homm3?status=registration'
        );
    });
});

describe('MatchAnnouncementCard featured banner', () => {
    test('stacks tournament name and stage meta without single-line clipping label', () => {
        render(
            <MemoryRouter>
                <MatchAnnouncementCard
                    to="/tournaments/homm3/cup-live"
                    team1="Alice"
                    team2="Bob"
                    tournamentName="PRE-RELEASE TOURNAMENT"
                    tournamentType="swiss"
                    stageLabel="Final"
                    variant="live"
                    featured
                    score1={0}
                    score2={1}
                    type="bo-5"
                    team1Prediction={48.6}
                    team2Prediction={51.4}
                />
            </MemoryRouter>
        );

        expect(screen.getAllByText('PRE-RELEASE TOURNAMENT').length).toBeGreaterThan(0);
        expect(screen.getAllByText('SWISS · FINAL').length).toBeGreaterThan(0);
        expect(screen.getByLabelText('Win prediction 48.6% to 51.4%')).toBeInTheDocument();
    });
});
