import { formatCastleDisplayName } from '../utils/castleDisplayName';

describe('formatCastleDisplayName', () => {
    test('keeps canonical English names for en locale', () => {
        expect(formatCastleDisplayName('Cove', 'en')).toBe('Cove');
        expect(formatCastleDisplayName('Cove-Пиратская бухта', 'en')).toBe('Cove');
        expect(formatCastleDisplayName('bulwark', 'en')).toBe('Kronverk');
    });

    test('uses Russian labels for ru locale', () => {
        expect(formatCastleDisplayName('Fortress', 'ru')).toBe('Болото');
        expect(formatCastleDisplayName('Conflux', 'ru')).toBe('Сопряжение');
        expect(formatCastleDisplayName('Cove-Пиратская бухта', 'ru')).toBe('Пиратская бухта');
    });
});