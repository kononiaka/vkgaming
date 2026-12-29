import { formatCastleDisplayName, resolveCastleImageKey } from '../utils/castleDisplayName';
import { getCastleImage } from '../utils/castleImages';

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

    test('resolveCastleImageKey maps Russian UI labels back to English slugs', () => {
        expect(resolveCastleImageKey('Инферно')).toBe('inferno');
        expect(resolveCastleImageKey('Болото')).toBe('fortress');
        expect(resolveCastleImageKey('Inferno-Пиратская бухта')).toBe('inferno');
    });

    test('getCastleImage resolves artwork for localized castle names', () => {
        expect(getCastleImage('Инферно')).toBeTruthy();
        expect(getCastleImage('Болото')).toBeTruthy();
    });
});