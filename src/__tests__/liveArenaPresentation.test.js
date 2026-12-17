import {
    buildLiveMapContextLines,
    buildSeriesGameLabel,
    formatSeriesBoLabel,
    pickMapTemplateFromGame
} from '../utils/liveArenaPresentation';

describe('liveArenaPresentation', () => {
    test('formatSeriesBoLabel maps match types', () => {
        expect(formatSeriesBoLabel('bo-5')).toBe('BO5');
        expect(formatSeriesBoLabel('bo-3')).toBe('BO3');
        expect(formatSeriesBoLabel('bo-1')).toBe('BO1');
    });

    test('buildSeriesGameLabel includes game number when available', () => {
        expect(buildSeriesGameLabel('bo-5', 2)).toBe('Game 2 of BO5');
        expect(buildSeriesGameLabel('bo-3', null)).toBe('Series · BO3');
    });

    test('pickMapTemplateFromGame reads common template fields', () => {
        expect(pickMapTemplateFromGame({ mapTemplate: 'Jebus Cross' })).toBe('Jebus Cross');
        expect(pickMapTemplateFromGame({ templateName: 'Diamond' })).toBe('Diamond');
        expect(pickMapTemplateFromGame({})).toBeNull();
    });

    test('buildLiveMapContextLines surfaces castles, template, and status', () => {
        const lines = buildLiveMapContextLines({
            type: 'bo-5',
            gameNumber: 2,
            variant: 'live',
            castle1: 'Castle',
            castle2: 'Rampart',
            mapTemplate: 'Jebus Cross',
            gameStatus: 'In Progress'
        });

        expect(lines).toEqual([
            'Game 2 of BO5',
            'Castles: Castle vs Rampart',
            'Map template: Jebus Cross',
            'Map status: In Progress'
        ]);
    });

    test('buildLiveMapContextLines falls back when castles are not selected', () => {
        const lines = buildLiveMapContextLines({
            type: 'bo-3',
            gameNumber: 1,
            variant: 'live',
            gameStatus: 'Not Started'
        });

        expect(lines).toContain('Game 1 of BO3');
        expect(lines).toContain('Waiting for castle picks or map start.');
    });
});
