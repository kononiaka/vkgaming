import blueFlagImg from '../image/flags/blue.jpg';
import redFlagImg from '../image/flags/red.jpg';

export const normalizeHomm3SideColor = (color) => {
    const normalized = String(color || '')
        .trim()
        .toLowerCase();
    if (normalized === 'red' || normalized === 'blue') {
        return normalized;
    }
    return null;
};

export const getHomm3SideFlagSrc = (color) => {
    const normalized = normalizeHomm3SideColor(color);
    if (normalized === 'red') {
        return redFlagImg;
    }
    if (normalized === 'blue') {
        return blueFlagImg;
    }
    return null;
};

export const getHomm3SideFlagAlt = (color) => {
    const normalized = normalizeHomm3SideColor(color);
    if (normalized === 'red') {
        return 'Red flag';
    }
    if (normalized === 'blue') {
        return 'Blue flag';
    }
    return '';
};
