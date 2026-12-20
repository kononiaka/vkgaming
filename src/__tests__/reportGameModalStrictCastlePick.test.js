import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as api from '../api/api';
import ReportGameModal from '../components/tournaments/homm3/ReportGameModal';

jest.mock('../api/api', () => ({
    getAvatar: jest.fn().mockResolvedValue(null),
    lookForUserId: jest.fn().mockResolvedValue(null),
    fetchCastlesList: jest.fn(),
    getPairProgress: jest.fn(),
    savePairProgress: jest.fn().mockResolvedValue(undefined)
}));

const mockCastles = [
    { name: 'Castle-Замок', total: 5, win: 3, lose: 2 },
    { name: 'Rampart-Оплот', total: 1, win: 1, lose: 0 }
];

describe('ReportGameModal strict castle pick', () => {
    const basePair = {
        id: 'pair-0',
        team1: 'Alice',
        team2: 'Bob',
        type: 'bo-1',
        games: [{ gameId: 0, gameStatus: 'Not Started!', castle1: '', castle2: '' }]
    };

    const onSubmit = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();

    beforeEach(() => {
        jest.clearAllMocks();
        window.alert = jest.fn();
        window.confirm = jest.fn(() => false);
        api.fetchCastlesList.mockResolvedValue(mockCastles);
        api.getPairProgress.mockResolvedValue({});
    });

    const renderModal = (props = {}) =>
        render(
            <ReportGameModal
                pair={basePair}
                pairId="0-0"
                tournamentId="cup-1"
                onClose={onClose}
                onSubmit={onSubmit}
                playoffPairs={[[basePair]]}
                strictCastlePick
                matchRegulationsTournament={{ strictCastlePick: true }}
                {...props}
            />
        );

    test('asks for confirmation before selecting a risky max-use castle', async () => {
        const { container } = renderModal();

        let riskyImg;
        await waitFor(() => {
            riskyImg = container.querySelector('img[alt="Castle-Замок"]');
            expect(riskyImg?.className).toMatch(/castleImgRestricted/);
        });

        const tile = riskyImg.closest('[class*="castleTile"]');
        expect(tile?.className).not.toMatch(/castleTileDisabled/);

        fireEvent.click(riskyImg);
        expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/Select Castle anyway/i));
        expect(riskyImg.className).not.toMatch(/castleImgSelected/);

        window.confirm.mockReturnValueOnce(true);
        fireEvent.click(riskyImg);
        await waitFor(() => {
            expect(container.querySelector('img.castleImgSelected[alt="Castle-Замок"]')).toBeTruthy();
        });
    });

    test('allows submit without validating strict picks', async () => {
        const pairWithRiskyPick = {
            ...basePair,
            games: [
                {
                    gameId: 0,
                    gameStatus: 'In Progress',
                    castle1: 'Castle-Замок',
                    castle2: 'Rampart-Оплот'
                }
            ]
        };

        render(
            <ReportGameModal
                pair={pairWithRiskyPick}
                pairId="0-0"
                tournamentId="cup-1"
                onClose={onClose}
                onSubmit={onSubmit}
                playoffPairs={[[pairWithRiskyPick]]}
                strictCastlePick
                matchRegulationsTournament={{ strictCastlePick: true }}
            />
        );

        await waitFor(() => {
            expect(api.fetchCastlesList).toHaveBeenCalled();
        });

        fireEvent.click(screen.getByRole('button', { name: 'Submit Result' }));

        await waitFor(() => {
            expect(onSubmit).toHaveBeenCalled();
        });
        expect(window.alert).not.toHaveBeenCalledWith(expect.stringMatching(/strict castle pick/i));
    });

    test('open pick legacy mode never shows strict confirm', async () => {
        window.confirm = jest.fn(() => true);
        const { container } = renderModal({ strictCastlePick: false });

        await waitFor(() => {
            expect(container.querySelector('img[alt="Castle-Замок"]')).toBeTruthy();
        });

        fireEvent.click(container.querySelector('img[alt="Castle-Замок"]'));
        expect(window.confirm).not.toHaveBeenCalled();
    });
});
