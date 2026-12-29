import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Heroes3Stats from '../components/Games/Heroes3/Stats/Heroes3Stats';
import { LocaleProvider } from '../i18n/locale-context';
import { FIREBASE_DATABASE_URL, FIREBASE_FUNCTIONS_BASE } from '../config/firebase';
import { useIncludeDemoContent } from '../context/demo-view-mode-context';

jest.mock('../context/demo-view-mode-context', () => ({
    useIncludeDemoContent: jest.fn(() => false)
}));

const renderStats = () =>
    render(
        <LocaleProvider>
            <MemoryRouter>
                <Heroes3Stats />
            </MemoryRouter>
        </LocaleProvider>
    );

describe('Heroes3Stats view', () => {
    beforeEach(() => {
        useIncludeDemoContent.mockReturnValue(false);
        global.fetch = jest.fn((url) => {
            const href = String(url);

            if (href.includes(`${FIREBASE_DATABASE_URL}/statistic/heroes3/castles.json`)) {
                return Promise.resolve({
                    ok: true,
                    json: () =>
                        Promise.resolve({
                            Castle: { win: 5, lose: 5, total: 10 },
                            Bulwark: { win: 2, lose: 3, total: 5 }
                        })
                });
            }

            if (href.includes(`${FIREBASE_DATABASE_URL}/tournaments.json`)) {
                return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
            }

            if (href.endsWith('/hotaSummary')) {
                return Promise.resolve({
                    ok: true,
                    json: () =>
                        Promise.resolve({
                            result: {
                                summary: { total_matches: 100, total_players: 50 }
                            }
                        })
                });
            }

            if (href.endsWith('/hotaFactions')) {
                return Promise.resolve({
                    ok: true,
                    json: () =>
                        Promise.resolve({
                            result: {
                                factions: [
                                    {
                                        faction_id: 0,
                                        faction_name: 'Castle',
                                        games: 500,
                                        winrate: 49.5,
                                        pick_rate: 10
                                    }
                                ]
                            }
                        })
                });
            }

            if (href.startsWith(FIREBASE_FUNCTIONS_BASE)) {
                return Promise.resolve({ ok: true, json: () => Promise.resolve({ result: {} }) });
            }

            return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
        });
    });

    test('renders HotA faction rows when stats are available', async () => {
        renderStats();

        await waitFor(() => {
            expect(screen.getAllByText('Castle').length).toBeGreaterThan(0);
        });
        expect(screen.getByText('Ranked matches')).toBeInTheDocument();
        expect(screen.getByText('100')).toBeInTheDocument();
        expect(screen.queryByText(/Faction breakdown unavailable/i)).not.toBeInTheDocument();
    });

    test('shows HotA fallback when faction stats are missing', async () => {
        global.fetch = jest.fn((url) => {
            const href = String(url);

            if (href.includes('castles.json')) {
                return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
            }
            if (href.includes('tournaments.json')) {
                return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
            }
            if (href.endsWith('/hotaSummary')) {
                return Promise.resolve({
                    ok: true,
                    json: () =>
                        Promise.resolve({
                            result: { summary: { total_matches: 100, total_players: 50 } }
                        })
                });
            }
            if (href.endsWith('/hotaFactions')) {
                return Promise.resolve({
                    ok: true,
                    json: () =>
                        Promise.resolve({
                            result: {
                                factions: [{ id: 0, name: 'Castle', icon: 'https://example.com/x.webp' }]
                            }
                        })
                });
            }
            return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
        });

        renderStats();

        await waitFor(() => {
            expect(screen.getByText(/Faction breakdown unavailable from HotA Meta/i)).toBeInTheDocument();
        });
    });

    test('merges Bulwark into Kronverk in konoplay cups table', async () => {
        useIncludeDemoContent.mockReturnValue(true);
        renderStats();

        await waitFor(() => {
            expect(screen.getByText('Kronverk')).toBeInTheDocument();
        });
        expect(screen.queryByText('Bulwark')).not.toBeInTheDocument();
        expect(screen.getByText('Map games')).toBeInTheDocument();
        expect(screen.queryByText(/Live match/i)).not.toBeInTheDocument();
    });
});
