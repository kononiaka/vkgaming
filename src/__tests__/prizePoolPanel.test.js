import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PrizePoolPanelItem from '../components/PrizePoolPanel/PrizePoolPanelItem';
import { LocaleProvider } from '../i18n/locale-context';
import { buildPrizePoolEntryFromSources } from '../utils/prizePoolData';

const baseEntry = {
    id: 'cup-1',
    name: 'Matcherino Test Cup',
    tournamentLink: '/tournaments/homm3/cup-1?status=registration',
    statusLabel: 'Registration open',
    collectedLabel: '$25.0 of $100.0',
    progressPct: 25,
    recentFunding: []
};

describe('PrizePoolPanelItem', () => {
    const renderItem = (entry) =>
        render(
            <MemoryRouter>
                <LocaleProvider>
                    <PrizePoolPanelItem entry={entry} />
                </LocaleProvider>
            </MemoryRouter>
        );

    test('renders Matcherino banner and event title alongside the KonoPlay cup name', () => {
        renderItem({
            ...baseEntry,
            matcherinoBannerUrl: 'https://cdn.matcherino.com/art/winter.jpg',
            matcherinoEventTitle: 'Winter Community Bounty'
        });

        expect(screen.getByRole('img')).toHaveAttribute('src', 'https://cdn.matcherino.com/art/winter.jpg');
        expect(screen.getByRole('link', { name: 'Matcherino Test Cup' })).toHaveAttribute(
            'href',
            '/tournaments/homm3/cup-1?status=registration'
        );
        expect(screen.getByText('Winter Community Bounty')).toBeInTheDocument();
        expect(screen.getByText('Registration open')).toBeInTheDocument(); // status.registration
        expect(screen.getByText('$25.0 of $100.0')).toBeInTheDocument();
    });

    test('omits banner when no image URL is provided', () => {
        renderItem({
            ...baseEntry,
            matcherinoEventTitle: 'Offline listing'
        });

        expect(screen.queryByRole('img')).not.toBeInTheDocument();
        expect(screen.getByText('Offline listing')).toBeInTheDocument();
    });

    test('hides banner cleanly when the image fails to load', () => {
        renderItem({
            ...baseEntry,
            matcherinoBannerUrl: 'https://cdn.matcherino.com/broken.jpg',
            matcherinoEventTitle: 'Broken art cup'
        });

        const image = screen.getByRole('img');
        fireEvent.error(image);
        expect(screen.queryByRole('img')).not.toBeInTheDocument();
        expect(screen.getByText('Broken art cup')).toBeInTheDocument();
    });

    test('does not duplicate Matcherino title when it matches the cup name', () => {
        renderItem({
            ...baseEntry,
            matcherinoBannerUrl: 'https://cdn.matcherino.com/art/same.jpg',
            matcherinoEventTitle: 'Matcherino Test Cup'
        });

        expect(screen.getAllByText('Matcherino Test Cup')).toHaveLength(1);
    });
});

describe('prize pool entry Matcherino metadata', () => {
    test('buildPrizePoolEntryFromSources includes Matcherino title, banner, and goal-based progress', () => {
        const entry = buildPrizePoolEntryFromSources(
            {
                name: 'Pre-release tournament',
                status: 'Started!',
                isPublic: true,
                matcherinoUrl: 'https://matcherino.com/tournaments/99'
            },
            'pre',
            {
                ok: true,
                title: 'Matcherino Pre-release Bounty',
                bannerUrl: 'https://cdn.matcherino.com/banners/pre.png',
                balanceUsd: 40,
                goalUsd: 200,
                supporters: [{ id: 's1', nickname: 'Patron', amountUsd: 40 }]
            }
        );

        expect(entry.matcherinoEventTitle).toBe('Matcherino Pre-release Bounty');
        expect(entry.matcherinoBannerUrl).toBe('https://cdn.matcherino.com/banners/pre.png');
        expect(entry.collectedLabel).toBe('$40.0 of $200.0');
        expect(entry.progressPct).toBe(20);
        expect(entry.prizePoolSource).toBe('matcherino');
    });
});
