import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReportGameModal from '../components/tournaments/homm3/ReportGameModal';

jest.mock('../api/api', () => ({
    getAvatar: jest.fn(() => Promise.resolve(null)),
    lookForUserId: jest.fn(() => Promise.resolve(null)),
    fetchCastlesList: jest.fn(() => Promise.resolve([])),
    getPairProgress: jest.fn(() => Promise.resolve(null)),
    savePairProgress: jest.fn(() => Promise.resolve())
}));

const basePair = {
    id: 'pair-1',
    team1: 'Alice',
    team2: 'Bob',
    type: 'bo-1',
    games: [{ gameStatus: 'Not Started' }]
};

const defaultProps = {
    pair: basePair,
    pairId: 'pair-1',
    tournamentId: 'tournament-1',
    onClose: jest.fn(),
    onSubmit: jest.fn(() => Promise.resolve()),
    playoffPairs: []
};

const renderModal = (overrides = {}) =>
    render(<ReportGameModal {...defaultProps} {...overrides} onSubmit={overrides.onSubmit || defaultProps.onSubmit} />);

describe('ReportGameModal strict castle pick', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        window.alert = jest.fn();
    });

    test('hides Castles section when strictCastlePick is false', async () => {
        renderModal({ strictCastlePick: false });

        await waitFor(() => {
            expect(screen.getByRole('button', { name: /Submit Result/i })).toBeInTheDocument();
        });

        expect(screen.queryByText('Castles:')).not.toBeInTheDocument();
    });

    test('shows Castles section when strictCastlePick is true', async () => {
        renderModal({ strictCastlePick: true });

        await waitFor(() => {
            expect(screen.getByText('Castles:')).toBeInTheDocument();
        });
    });

    test('submits BO1 result without castles when strictCastlePick is false', async () => {
        const onSubmit = jest.fn(() => Promise.resolve());
        renderModal({ strictCastlePick: false, onSubmit });

        await waitFor(() => {
            expect(screen.getByText('Alice')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByText('Alice'));
        fireEvent.click(screen.getByRole('button', { name: /Submit Result/i }));

        await waitFor(() => {
            expect(onSubmit).toHaveBeenCalledTimes(1);
        });

        expect(window.alert).not.toHaveBeenCalled();
        const payload = onSubmit.mock.calls[0][0];
        expect(payload.winner).toBe('Alice');
        expect(payload.games[0].castle1).toBe('');
        expect(payload.games[0].castle2).toBe('');
    });

    test('requires castles on BO1 submit when strictCastlePick is true', async () => {
        const onSubmit = jest.fn(() => Promise.resolve());
        renderModal({ strictCastlePick: true, onSubmit });

        await waitFor(() => {
            expect(screen.getByText('Castles:')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByText('Alice'));
        fireEvent.click(screen.getByRole('button', { name: /Submit Result/i }));

        await waitFor(() => {
            expect(window.alert).toHaveBeenCalledWith('Please select castles for both players');
        });
        expect(onSubmit).not.toHaveBeenCalled();
    });

    test('submits BO3 without castle-selection errors when strictCastlePick is false', async () => {
        const onSubmit = jest.fn(() => Promise.resolve());
        const pair = {
            id: 'pair-bo3',
            team1: 'Alice',
            team2: 'Bob',
            type: 'bo-3',
            games: [
                { gameStatus: 'Not Started', gameId: 0 },
                { gameStatus: 'Not Started', gameId: 1 },
                { gameStatus: 'Not Started', gameId: 2 }
            ]
        };

        renderModal({ pair, strictCastlePick: false, onSubmit });

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: /Game 1/i })).toBeInTheDocument();
        });

        expect(screen.queryByText('Castles:')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Submit Result/i }));

        await waitFor(() => {
            expect(onSubmit).toHaveBeenCalledTimes(1);
        });

        expect(window.alert).not.toHaveBeenCalledWith(
            expect.stringMatching(/castles selected|select castles/i)
        );
    });

    test('blocks BO3 submit without castles when strictCastlePick is true', async () => {
        const onSubmit = jest.fn(() => Promise.resolve());
        const pair = {
            id: 'pair-bo3',
            team1: 'Alice',
            team2: 'Bob',
            type: 'bo-3',
            games: [
                { gameStatus: 'Not Started', gameId: 0 },
                { gameStatus: 'Not Started', gameId: 1 },
                { gameStatus: 'Not Started', gameId: 2 }
            ]
        };

        renderModal({ pair, strictCastlePick: true, onSubmit });

        await waitFor(() => {
            expect(screen.getByText('Castles:')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('button', { name: /Submit Result/i }));

        await waitFor(() => {
            expect(window.alert).toHaveBeenCalledWith(
                'BO-3: At least one game must have both castles selected before submitting.'
            );
        });
        expect(onSubmit).not.toHaveBeenCalled();
    });
});