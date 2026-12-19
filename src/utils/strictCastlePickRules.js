import { HOTA_TEMPLATE_PRESET_IDS } from '../constants/hotaPresets';

/** @typedef {{ name: string, total?: number, liveGames?: number }} AvailableCastleRow */

/**
 * @param {object | null | undefined} tournament
 */
export const resolveStrictCastlePick = (tournament) =>
    tournament?.strictCastlePick === true ||
    (tournament?.templatePreset === HOTA_TEMPLATE_PRESET_IDS.JC_OUTCAST && tournament?.strictCastlePick !== false);

/**
 * @param {Record<string, string | null> | null | undefined} castleMarkOverrides
 */
export const isElevenTwelveCastleMarkState = (castleMarkOverrides) =>
    Object.keys(castleMarkOverrides || {}).some((key) => castleMarkOverrides[key] === null);

/**
 * @param {AvailableCastleRow[] | null | undefined} availableCastles
 */
export const getCastleUsageTotals = (availableCastles) => {
    if (!availableCastles?.length) {
        return { minTotal: 0, maxTotal: 0, getTotal: () => 0 };
    }

    const totals = availableCastles.map((c) => (c.total || 0) + (c.liveGames || 0));
    const minTotal = Math.min(...totals);
    const maxTotal = Math.max(...totals);

    const getTotal = (castleName) => {
        const row = availableCastles.find((c) => c.name === castleName);
        if (!row) {
            return null;
        }
        return (row.total || 0) + (row.liveGames || 0);
    };

    return { minTotal, maxTotal, getTotal };
};

/**
 * Border colors for strict castle pick UI (matches ReportGameModal).
 * @param {{
 *   castleName: string,
 *   strictCastlePick?: boolean,
 *   mockMode?: boolean,
 *   availableCastles?: AvailableCastleRow[],
 *   castleMarkOverrides?: Record<string, string | null>
 * }} params
 */
export const getStrictCastleBorderColor = ({
    castleName,
    strictCastlePick = false,
    mockMode = false,
    availableCastles = [],
    castleMarkOverrides = {}
}) => {
    if (mockMode) {
        const manualMark = castleMarkOverrides[castleName];
        if (manualMark === 'selected') {
            return '#4ade80';
        }
        if (manualMark === 'deactivated') {
            return '#f87171';
        }
        return '#CCCCCC';
    }

    const manualMark = castleMarkOverrides[castleName];
    if (manualMark === 'selected') {
        return '#4ade80';
    }
    if (manualMark === 'deactivated') {
        return '#f87171';
    }

    if (!strictCastlePick) {
        return '#CCCCCC';
    }

    if (isElevenTwelveCastleMarkState(castleMarkOverrides)) {
        const { minTotal, maxTotal, getTotal } = getCastleUsageTotals(availableCastles);
        const castleTotal = getTotal(castleName);
        if (castleTotal != null) {
            if (castleTotal === minTotal) {
                return '#4ade80';
            }
            if (castleTotal === maxTotal) {
                return '#FFD700';
            }
        }
        return '#CCCCCC';
    }

    if (!availableCastles.length) {
        return '#CCCCCC';
    }

    const { minTotal, maxTotal, getTotal } = getCastleUsageTotals(availableCastles);
    const castleTotal = getTotal(castleName);
    if (castleTotal == null) {
        return '#CCCCCC';
    }

    if (castleTotal === minTotal) {
        return '#4ade80';
    }
    if (castleTotal === maxTotal) {
        return '#f87171';
    }
    return '#FFD700';
};

/**
 * Whether a new pick should trigger strict-pick UI warning (colors + optional confirm).
 * @param {{
 *   castleName: string,
 *   strictCastlePick?: boolean,
 *   mockMode?: boolean,
 *   availableCastles?: AvailableCastleRow[],
 *   castleMarkOverrides?: Record<string, string | null>,
 * }} params
 */
export const isStrictCastlePickBlocked = ({
    castleName,
    strictCastlePick = false,
    mockMode = false,
    availableCastles = [],
    castleMarkOverrides = {}
}) => {
    if (!strictCastlePick || mockMode) {
        return false;
    }

    if (castleMarkOverrides[castleName] === 'deactivated') {
        return true;
    }

    const borderColor = getStrictCastleBorderColor({
        castleName,
        strictCastlePick,
        mockMode,
        availableCastles,
        castleMarkOverrides
    });

    if (borderColor === '#f87171') {
        return true;
    }

    if (isElevenTwelveCastleMarkState(castleMarkOverrides) && borderColor === '#FFD700') {
        const { minTotal, maxTotal, getTotal } = getCastleUsageTotals(availableCastles);
        const castleTotal = getTotal(castleName);
        if (castleTotal != null && maxTotal > minTotal && castleTotal === maxTotal) {
            return true;
        }
    }

    return false;
};

/**
 * @param {string} castleName
 */
export const getStrictCastlePickConfirmMessage = (castleName) => {
    const label = castleName.split('-')[0];
    return `This town is not on the recommended list for strict castle pick (11/12). Select ${label} anyway?`;
};

/**
 * Server-side style validation for a single castle name at submit time.
 * @param {{
 *   castleName: string,
 *   strictCastlePick?: boolean,
 *   mockMode?: boolean,
 *   availableCastles?: AvailableCastleRow[],
 *   castleMarkOverrides?: Record<string, string | null>
 * }} params
 * @returns {{ ok: true } | { ok: false, message: string }}
 */
export const validateStrictCastleSelection = ({
    castleName,
    strictCastlePick = false,
    mockMode = false,
    availableCastles = [],
    castleMarkOverrides = {}
}) => {
    if (!strictCastlePick || mockMode || !castleName) {
        return { ok: true };
    }

    if (
        isStrictCastlePickBlocked({
            castleName,
            strictCastlePick,
            mockMode,
            availableCastles,
            castleMarkOverrides
        })
    ) {
        const label = castleName.split('-')[0];
        return {
            ok: false,
            message: `${label} is not allowed under strict castle pick (11/12) for this cup.`
        };
    }

    return { ok: true };
};

/**
 * @param {{
 *   castle1?: string,
 *   castle2?: string,
 *   strictCastlePick?: boolean,
 *   mockMode?: boolean,
 *   availableCastles?: AvailableCastleRow[],
 *   castleMarkOverrides?: Record<string, string | null>,
 *   gameLabel?: string
 * }} params
 * @returns {string[]}
 */
export const validateGameCastlePair = ({
    castle1 = '',
    castle2 = '',
    strictCastlePick = false,
    mockMode = false,
    availableCastles = [],
    castleMarkOverrides = {},
    gameLabel = 'Game'
}) => {
    if (!strictCastlePick || mockMode) {
        return [];
    }

    if (!castle1 && !castle2) {
        return [];
    }

    const errors = [];
    if (castle1 && castle2 && castle1 === castle2) {
        errors.push(`${gameLabel}: players must pick different castles.`);
    }

    const ctx = { strictCastlePick, mockMode, availableCastles, castleMarkOverrides };
    if (castle1) {
        const r = validateStrictCastleSelection({ castleName: castle1, ...ctx });
        if (!r.ok) {
            errors.push(`${gameLabel} (player 1): ${r.message}`);
        }
    }
    if (castle2) {
        const r = validateStrictCastleSelection({ castleName: castle2, ...ctx });
        if (!r.ok) {
            errors.push(`${gameLabel} (player 2): ${r.message}`);
        }
    }

    return errors;
};

/**
 * @param {{
 *   strictCastlePick?: boolean,
 *   mockMode?: boolean,
 *   isSeriesMatch?: boolean,
 *   gameResults?: Array<{ castle1?: string, castle2?: string, winner?: string }>,
 *   castle1?: string,
 *   castle2?: string,
 *   availableCastles?: AvailableCastleRow[],
 *   castleMarkOverrides?: Record<string, string | null>
 * }} params
 * @returns {string[]}
 */
export const validateReportStrictCastles = ({
    strictCastlePick = false,
    mockMode = false,
    isSeriesMatch = false,
    gameResults = [],
    castle1 = '',
    castle2 = '',
    availableCastles = [],
    castleMarkOverrides = {}
}) => {
    if (!strictCastlePick || mockMode) {
        return [];
    }

    const base = {
        strictCastlePick,
        mockMode,
        availableCastles,
        castleMarkOverrides
    };

    if (isSeriesMatch) {
        const errors = [];
        gameResults.forEach((game, idx) => {
            if (!game.castle1 && !game.castle2) {
                return;
            }
            errors.push(
                ...validateGameCastlePair({
                    ...base,
                    castle1: game.castle1,
                    castle2: game.castle2,
                    gameLabel: `Game ${idx + 1}`
                })
            );
        });
        return errors;
    }

    return validateGameCastlePair({
        ...base,
        castle1,
        castle2,
        gameLabel: 'Match'
    });
};
