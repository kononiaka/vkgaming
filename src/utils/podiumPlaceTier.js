/** Map winner slot / ordinal labels to podium cup tiers (SWOS-style gold / silver / bronze). */

export const PODIUM_TIER_GOLD = 'gold';
export const PODIUM_TIER_SILVER = 'silver';
export const PODIUM_TIER_BRONZE = 'bronze';

const PLACE_TIER_RULES = [
    { tier: PODIUM_TIER_GOLD, test: (raw) => raw === '1' || raw.startsWith('1st') || raw.includes('1st ') },
    { tier: PODIUM_TIER_SILVER, test: (raw) => raw === '2' || raw.startsWith('2nd') || raw.includes('2nd ') },
    { tier: PODIUM_TIER_BRONZE, test: (raw) => raw === '3' || raw.startsWith('3rd') || raw.includes('3rd ') }
];

export const getPodiumTierFromPlace = (place) => {
    const raw = String(place || '')
        .toLowerCase()
        .trim();
    const match = PLACE_TIER_RULES.find((rule) => rule.test(raw));
    return match ? match.tier : null;
};

export const getPodiumTierFromRank = (rank) => {
    const value = Number(rank);
    if (value === 1) {
        return PODIUM_TIER_GOLD;
    }
    if (value === 2) {
        return PODIUM_TIER_SILVER;
    }
    if (value === 3) {
        return PODIUM_TIER_BRONZE;
    }
    return null;
};

export const podiumTierAriaLabel = (tier) => {
    if (tier === PODIUM_TIER_GOLD) {
        return '1st place';
    }
    if (tier === PODIUM_TIER_SILVER) {
        return '2nd place';
    }
    if (tier === PODIUM_TIER_BRONZE) {
        return '3rd place';
    }
    return '';
};