/** Keep in sync with src/config/hostPlans.js */
/**
 * Host SaaS plan tiers, limits, and pure entitlement helpers (no Firebase I/O).
 */

const HOST_PLAN_TIER_IDS = Object.freeze({
    FREE: 'free',
    STANDARD_10: 'standard_10',
    ALL_ACCESS_20: 'all_access_20',
    PRO_49: 'pro_49'
});

/** Formats included on the $10 Standard pass (single elim kick-off without loser bracket). */
const STANDARD_PASS_TOURNAMENT_TYPES = Object.freeze(['kick-off', 'swiss', 'league']);

/** Only single-elimination kick-off (no loser bracket) on the free tier. */
const FREE_TOURNAMENT_TYPES = Object.freeze(['kick-off', 'showmatch']);

/** Largest kick-off field size on the free tier (keep in sync with src/config/hostPlans.js). */
const FREE_TIER_MAX_PLAYERS = 4;

const HOST_PLAN_BADGE_LABELS = Object.freeze({
    [HOST_PLAN_TIER_IDS.FREE]: 'Free',
    [HOST_PLAN_TIER_IDS.STANDARD_10]: '$10 Standard',
    [HOST_PLAN_TIER_IDS.ALL_ACCESS_20]: '$20 All-Access',
    [HOST_PLAN_TIER_IDS.PRO_49]: 'Pro $49/mo'
});

/**
 * Typical minimum tier for a format (ignoring player count and pro toggles).
 * @param {string} type
 * @returns {'free' | 'standard_10' | 'all_access_20'}
 */
function getBaselineTierForTournamentType(type) {
    if (type === 'kick-off' || type === 'showmatch') {
        return HOST_PLAN_TIER_IDS.FREE;
    }
    if (STANDARD_PASS_TOURNAMENT_TYPES.includes(type)) {
        return HOST_PLAN_TIER_IDS.STANDARD_10;
    }
    return HOST_PLAN_TIER_IDS.ALL_ACCESS_20;
}

const HOST_PLANS = Object.freeze({
    [HOST_PLAN_TIER_IDS.FREE]: Object.freeze({
        tier: HOST_PLAN_TIER_IDS.FREE,
        displayName: 'Free',
        maxPlayers: FREE_TIER_MAX_PLAYERS,
        allowedTournamentTypes: FREE_TOURNAMENT_TYPES,
        allowLoserBracket: false,
        proFeaturesEnabled: false
    }),
    [HOST_PLAN_TIER_IDS.STANDARD_10]: Object.freeze({
        tier: HOST_PLAN_TIER_IDS.STANDARD_10,
        displayName: 'Standard Tournament Pass',
        maxPlayers: 32,
        allowedTournamentTypes: STANDARD_PASS_TOURNAMENT_TYPES,
        allowLoserBracket: false,
        proFeaturesEnabled: false
    }),
    [HOST_PLAN_TIER_IDS.ALL_ACCESS_20]: Object.freeze({
        tier: HOST_PLAN_TIER_IDS.ALL_ACCESS_20,
        displayName: 'All-Access Tournament Pass',
        maxPlayers: Infinity,
        allowedTournamentTypes: null,
        allowLoserBracket: true,
        proFeaturesEnabled: true
    }),
    [HOST_PLAN_TIER_IDS.PRO_49]: Object.freeze({
        tier: HOST_PLAN_TIER_IDS.PRO_49,
        displayName: 'Pro Organizer Subscription',
        maxPlayers: Infinity,
        allowedTournamentTypes: null,
        allowLoserBracket: true,
        proFeaturesEnabled: true
    })
});

const EMPTY_PASSES = Object.freeze({ standard_10: 0, all_access_20: 0 });

/**
 * @typedef {object} TournamentEntitlementConfig
 * @property {number|string} [maxPlayers]
 * @property {string} [type] — tournament `type` (e.g. kick-off, swiss, league, cs-swiss, champions-league)
 * @property {string} [matcherinoUrl]
 * @property {boolean} [requireHostConfirmation] — host waitlist / manual approval mode
 * @property {boolean} [loserBracket]
 * @property {boolean} [strictCastlePick]
 * @property {number|string|null} [minRating]
 * @property {boolean} [hotaMatchRegulations]
 */

/**
 * @param {TournamentEntitlementConfig} config
 */
function normalizeTournamentEntitlementConfig(config = {}) {
    const maxPlayersRaw = config.maxPlayers;
    const maxPlayers = Number(maxPlayersRaw);
    const minRatingRaw = config.minRating;
    const minRatingParsed =
        minRatingRaw === '' || minRatingRaw === null || minRatingRaw === undefined ? null : Number(minRatingRaw);

    return {
        maxPlayers: Number.isFinite(maxPlayers) ? maxPlayers : 0,
        type: typeof config.type === 'string' && config.type ? config.type : 'kick-off',
        matcherinoUrl: typeof config.matcherinoUrl === 'string' ? config.matcherinoUrl.trim() : '',
        requireHostConfirmation: config.requireHostConfirmation === true,
        loserBracket: config.loserBracket === true,
        strictCastlePick: config.strictCastlePick === true,
        minRating:
            minRatingParsed !== null && Number.isFinite(minRatingParsed) && minRatingParsed > 0
                ? minRatingParsed
                : null,
        hotaMatchRegulations: config.hotaMatchRegulations === true
    };
}

function usesHotaMatchRegulations(cfg) {
    return cfg.hotaMatchRegulations === true;
}

const HOTA_TEMPLATE_PRESET_CUSTOM = 'custom';

function tournamentUsesHotaMatchRegulations(tournament) {
    if (!tournament || typeof tournament !== 'object') {
        return false;
    }

    const preset = tournament.templatePreset;
    if (preset && preset !== HOTA_TEMPLATE_PRESET_CUSTOM) {
        return true;
    }
    if (String(tournament.templateName || '').trim()) {
        return true;
    }
    if (String(tournament.turnTimer || '').trim()) {
        return true;
    }
    if (String(tournament.rulesSummary || '').trim()) {
        return true;
    }

    return false;
}

function usesMatcherinoOrWaitlist(cfg) {
    return cfg.matcherinoUrl.length > 0 || cfg.requireHostConfirmation;
}

function usesFreeTierAdvancedSettings(cfg) {
    return cfg.strictCastlePick || cfg.minRating !== null;
}

function isFreeKickOffSingleElim(cfg) {
    return cfg.type === 'kick-off' && !cfg.loserBracket;
}

function isStandardFormat(cfg) {
    if (!STANDARD_PASS_TOURNAMENT_TYPES.includes(cfg.type)) {
        return false;
    }
    if (cfg.type === 'kick-off' && cfg.loserBracket) {
        return false;
    }
    return true;
}

function qualifiesForFreeTier(cfg) {
    if (cfg.maxPlayers > HOST_PLANS.free.maxPlayers) {
        return false;
    }
    if (!isFreeKickOffSingleElim(cfg)) {
        return false;
    }
    if (usesMatcherinoOrWaitlist(cfg)) {
        return false;
    }
    if (usesFreeTierAdvancedSettings(cfg)) {
        return false;
    }
    if (usesHotaMatchRegulations(cfg)) {
        return false;
    }
    return true;
}

function qualifiesForStandardTier(cfg) {
    if (cfg.maxPlayers > HOST_PLANS.standard_10.maxPlayers) {
        return false;
    }
    if (!isStandardFormat(cfg)) {
        return false;
    }
    if (usesMatcherinoOrWaitlist(cfg)) {
        return false;
    }
    return true;
}

/**
 * Minimum pass tier required to host a tournament with this configuration.
 * @param {TournamentEntitlementConfig} config
 * @returns {'free' | 'standard_10' | 'all_access_20'}
 */
function getRequiredTierForTournamentConfig(config) {
    const cfg = normalizeTournamentEntitlementConfig(config);
    if (qualifiesForFreeTier(cfg)) {
        return HOST_PLAN_TIER_IDS.FREE;
    }
    if (qualifiesForStandardTier(cfg)) {
        return HOST_PLAN_TIER_IDS.STANDARD_10;
    }
    return HOST_PLAN_TIER_IDS.ALL_ACCESS_20;
}

/**
 * @param {object} [entitlements]
 * @param {number} [now] — ms timestamp (for tests)
 */
function hasActiveProSubscription(entitlements, now = Date.now()) {
    const subscription = entitlements?.subscription;
    if (!subscription || subscription.tier !== HOST_PLAN_TIER_IDS.PRO_49) {
        return false;
    }
    if (subscription.status !== 'active') {
        return false;
    }
    const periodEnd = Number(subscription.currentPeriodEnd);
    return Number.isFinite(periodEnd) && periodEnd > now;
}

function getPassBalances(entitlements) {
    const passes = entitlements?.passes ?? EMPTY_PASSES;
    return {
        standard_10: Math.max(0, Number(passes.standard_10) || 0),
        all_access_20: Math.max(0, Number(passes.all_access_20) || 0)
    };
}

/**
 * Whether the user holds a pass or Pro that satisfies a minimum tier (admins always true).
 * @param {object} [entitlements]
 * @param {'free' | 'standard_10' | 'all_access_20'} tier
 * @param {boolean} [isAdmin]
 * @param {number} [now]
 */
function hasHostTierAccess(entitlements, tier, isAdmin = false, now = Date.now()) {
    if (isAdmin) {
        return true;
    }
    if (tier === HOST_PLAN_TIER_IDS.FREE) {
        return true;
    }
    if (hasActiveProSubscription(entitlements, now)) {
        return true;
    }
    const balances = getPassBalances(entitlements);
    if (tier === HOST_PLAN_TIER_IDS.STANDARD_10) {
        return balances.standard_10 > 0 || balances.all_access_20 > 0;
    }
    if (tier === HOST_PLAN_TIER_IDS.ALL_ACCESS_20) {
        return balances.all_access_20 > 0;
    }
    return false;
}

/** Assign cups to a season — $20 All-Access pass, Pro, or site admin (mirrors src/config/hostPlans.js). */
function canAssignTournamentSeason(entitlements, isAdmin = false, now = Date.now()) {
    return hasHostTierAccess(entitlements, HOST_PLAN_TIER_IDS.ALL_ACCESS_20, isAdmin, now);
}

/** Kick-off slot count only (no Matcherino / loser bracket). */
function canSelectKickOffMaxPlayers(entitlements, maxPlayers, isAdmin = false, now = Date.now()) {
    const requiredTier = getRequiredTierForTournamentConfig({
        maxPlayers,
        type: 'kick-off',
        loserBracket: false
    });
    return hasHostTierAccess(entitlements, requiredTier, isAdmin, now);
}

/** Format baseline from {@link getBaselineTierForTournamentType}. */
function canSelectTournamentTypeBaseline(entitlements, type, isAdmin = false, now = Date.now()) {
    const baselineTier = getBaselineTierForTournamentType(type);
    return hasHostTierAccess(entitlements, baselineTier, isAdmin, now);
}

/**
 * @param {object} [entitlements]
 * @param {TournamentEntitlementConfig} config
 * @param {boolean} [isAdmin]
 * @param {number} [now]
 * @returns {{
 *   allowed: boolean,
 *   requiredTier: 'free' | 'standard_10' | 'all_access_20',
 *   consumptionSource: 'free' | 'pro_49' | 'standard_10' | 'all_access_20' | null,
 *   reason?: string
 * }}
 */
function canCreateTournamentWithEntitlements(entitlements, config, isAdmin = false, now = Date.now()) {
    const requiredTier = getRequiredTierForTournamentConfig(config);

    if (isAdmin) {
        return {
            allowed: true,
            requiredTier,
            consumptionSource: null
        };
    }

    if (requiredTier === HOST_PLAN_TIER_IDS.FREE) {
        return {
            allowed: true,
            requiredTier,
            consumptionSource: HOST_PLAN_TIER_IDS.FREE
        };
    }

    if (hasActiveProSubscription(entitlements, now)) {
        return {
            allowed: true,
            requiredTier,
            consumptionSource: HOST_PLAN_TIER_IDS.PRO_49
        };
    }

    const balances = getPassBalances(entitlements);

    if (requiredTier === HOST_PLAN_TIER_IDS.STANDARD_10) {
        if (balances.standard_10 > 0) {
            return {
                allowed: true,
                requiredTier,
                consumptionSource: HOST_PLAN_TIER_IDS.STANDARD_10
            };
        }
        if (balances.all_access_20 > 0) {
            return {
                allowed: true,
                requiredTier,
                consumptionSource: HOST_PLAN_TIER_IDS.ALL_ACCESS_20
            };
        }
        return {
            allowed: false,
            requiredTier,
            consumptionSource: null,
            reason: 'A Standard ($10) or All-Access ($20) tournament pass is required for this configuration.'
        };
    }

    if (balances.all_access_20 > 0) {
        return {
            allowed: true,
            requiredTier,
            consumptionSource: HOST_PLAN_TIER_IDS.ALL_ACCESS_20
        };
    }

    return {
        allowed: false,
        requiredTier,
        consumptionSource: null,
        reason: 'An All-Access ($20) tournament pass or active Pro subscription is required for this configuration.'
    };
}
module.exports = {
    HOST_PLAN_TIER_IDS,
    STANDARD_PASS_TOURNAMENT_TYPES,
    FREE_TOURNAMENT_TYPES,
    HOST_PLAN_BADGE_LABELS,
    getBaselineTierForTournamentType,
    HOST_PLANS,
    normalizeTournamentEntitlementConfig,
    getRequiredTierForTournamentConfig,
    hasActiveProSubscription,
    getPassBalances,
    hasHostTierAccess,
    canAssignTournamentSeason,
    canSelectKickOffMaxPlayers,
    canSelectTournamentTypeBaseline,
    canCreateTournamentWithEntitlements,
    tournamentUsesHotaMatchRegulations
};
