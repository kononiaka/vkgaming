import { render, screen, waitFor } from '@testing-library/react';
import MatcherinoEventDetailsCard from '../components/Matcherino/MatcherinoEventDetailsCard';
import * as matcherino from '../utils/matcherino';

jest.mock('../utils/matcherino', () => ({
    ...jest.requireActual('../utils/matcherino'),
    fetchMatcherinoEventDetailsByUrl: jest.fn()
}));

describe('MatcherinoEventDetailsCard', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('renders external overview when Matcherino data loads', async () => {
        matcherino.fetchMatcherinoEventDetailsByUrl.mockResolvedValue({
            ok: true,
            title: 'Winter Cup',
            statusLabel: 'Live',
            balanceUsd: 25,
            goalUsd: 100,
            hideCrowdfunding: false,
            supporters: [],
            stretchGoals: []
        });

        render(<MatcherinoEventDetailsCard matcherinoUrl="https://matcherino.com/tournaments/1" />);

        await waitFor(() => {
            expect(screen.getByText('External Matcherino Event Overview')).toBeInTheDocument();
        });
        expect(screen.getByText('Winter Cup')).toBeInTheDocument();
        expect(
            screen.getByText(/Crowdfunding and payouts are managed externally on Matcherino/i)
        ).toBeInTheDocument();
        expect(
            screen.getByText(/Players need a Matcherino account to receive prize payouts after the tournament/i)
        ).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /Open Matcherino Prize Pool Page/i })).toHaveAttribute(
            'href',
            'https://matcherino.com/tournaments/1'
        );
    });

    test('falls back to outbound link when Matcherino data is unavailable', async () => {
        matcherino.fetchMatcherinoEventDetailsByUrl.mockResolvedValue({ ok: false, reason: 'not_found' });

        render(<MatcherinoEventDetailsCard matcherinoUrl="https://matcherino.com/tournaments/404" />);

        await waitFor(() => {
            expect(screen.getByRole('link', { name: /Open Matcherino Prize Pool Page/i })).toBeInTheDocument();
        });
        expect(
            screen.getByText(/Players need a Matcherino account to receive prize payouts after the tournament/i)
        ).toBeInTheDocument();
        expect(screen.queryByText('External Matcherino Event Overview')).not.toBeInTheDocument();
    });
});