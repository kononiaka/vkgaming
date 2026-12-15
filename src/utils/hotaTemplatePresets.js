import { HOTA_TEMPLATE_PRESET_IDS, HOTA_TEMPLATE_PRESETS, HOTA_TEMPLATE_PRESET_ORDER } from '../constants/hotaPresets';

/**
 * @typedef {import('../constants/hotaPresets').HotaTemplatePresetId} HotaTemplatePresetId
 */

/**
 * @typedef {Object} HotaRulesFormFields
 * @property {string} templateName
 * @property {string} turnTimer
 * @property {'111' | '112' | string} restartRule
 * @property {boolean} strictCastlePick
 * @property {string} rulesSummary
 */

/**
 * @returns {{ id: HotaTemplatePresetId, label: string }[]}
 */
export const listHotaTemplatePresetOptions = () =>
    HOTA_TEMPLATE_PRESET_ORDER.map((id) => ({
        id,
        label: HOTA_TEMPLATE_PRESETS[id].label
    }));

/**
 * @param {string | null | undefined} presetId
 */
export const getHotaPresetById = (presetId) => {
    const id = presetId && HOTA_TEMPLATE_PRESETS[presetId] ? presetId : HOTA_TEMPLATE_PRESET_IDS.CUSTOM;
    return HOTA_TEMPLATE_PRESETS[id];
};

/**
 * @param {HotaTemplatePresetId | string} presetId
 * @returns {HotaRulesFormFields & { templatePreset: HotaTemplatePresetId }}
 */
export const applyHotaTemplatePreset = (presetId) => {
    const preset = getHotaPresetById(presetId);
    if (preset.id === HOTA_TEMPLATE_PRESET_IDS.CUSTOM) {
        return {
            templatePreset: HOTA_TEMPLATE_PRESET_IDS.CUSTOM,
            templateName: '',
            turnTimer: '',
            restartRule: '111',
            strictCastlePick: false,
            rulesSummary: ''
        };
    }

    return {
        templatePreset: preset.id,
        templateName: preset.templateName,
        turnTimer: preset.turnTimer,
        restartRule: preset.restartRule,
        strictCastlePick: preset.strictCastlePick,
        rulesSummary: preset.rulesSummary
    };
};

/**
 * @param {Partial<HotaRulesFormFields>} fields
 * @param {HotaTemplatePresetId | string} presetId
 */
export const hotaFieldsMatchPreset = (fields, presetId) => {
    const preset = HOTA_TEMPLATE_PRESETS[presetId];
    if (!preset || preset.id === HOTA_TEMPLATE_PRESET_IDS.CUSTOM) {
        return false;
    }

    return (
        String(fields.templateName || '').trim() === preset.templateName &&
        String(fields.turnTimer || '').trim() === preset.turnTimer &&
        String(fields.restartRule || '').trim() === preset.restartRule &&
        Boolean(fields.strictCastlePick) === preset.strictCastlePick &&
        String(fields.rulesSummary || '').trim() === preset.rulesSummary
    );
};

/**
 * Infer preset id from current form values (falls back to custom).
 * @param {Partial<HotaRulesFormFields> & { templatePreset?: string }} input
 * @returns {HotaTemplatePresetId}
 */
export const resolveHotaTemplatePresetId = (input) => {
    const fields = {
        templateName: input.templateName,
        turnTimer: input.turnTimer,
        restartRule: input.restartRule,
        strictCastlePick: input.strictCastlePick,
        rulesSummary: input.rulesSummary
    };

    if (
        input.templatePreset &&
        input.templatePreset !== HOTA_TEMPLATE_PRESET_IDS.CUSTOM &&
        hotaFieldsMatchPreset(fields, input.templatePreset)
    ) {
        return input.templatePreset;
    }

    for (const id of HOTA_TEMPLATE_PRESET_ORDER) {
        if (id !== HOTA_TEMPLATE_PRESET_IDS.CUSTOM && hotaFieldsMatchPreset(fields, id)) {
            return id;
        }
    }

    return HOTA_TEMPLATE_PRESET_IDS.CUSTOM;
};

/**
 * @param {'111' | '112' | string | null | undefined} restartRule
 */
export const formatHotaRestartRuleLabel = (restartRule) => {
    const code = String(restartRule || '').trim();
    if (code === '112') {
        return '1-12 (×1)';
    }
    if (code === '111') {
        return '1-11 (×3)';
    }
    return code || '—';
};

/**
 * @param {boolean | null | undefined} strictCastlePick
 */
export const formatHotaCastleRulesLabel = (strictCastlePick) => (strictCastlePick ? '11/12 strict pick' : 'Open pick');

/**
 * Human label for the template column on the public card.
 * @param {object | null | undefined} tournament
 */
export const getHotaTemplateDisplayLabel = (tournament) => {
    if (!tournament || typeof tournament !== 'object') {
        return null;
    }

    const storedPreset = tournament.templatePreset;
    if (storedPreset && storedPreset !== HOTA_TEMPLATE_PRESET_IDS.CUSTOM) {
        const preset = HOTA_TEMPLATE_PRESETS[storedPreset];
        if (preset) {
            return preset.label;
        }
    }

    const name = String(tournament.templateName || '').trim();
    return name || null;
};

/**
 * Whether a saved tournament document includes hosted HotA match regulations.
 * @param {object | null | undefined} tournament
 */
export const tournamentUsesHotaMatchRegulations = (tournament) => {
    if (!tournament || typeof tournament !== 'object') {
        return false;
    }

    const preset = tournament.templatePreset;
    if (preset && preset !== HOTA_TEMPLATE_PRESET_IDS.CUSTOM) {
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
};

/**
 * @param {Partial<HotaRulesFormFields> & { templatePreset?: string }} form
 */
export const hotaRulesFormUsesMatchRegulations = (form) =>
    tournamentUsesHotaMatchRegulations({
        templatePreset: form.templatePreset,
        templateName: form.templateName,
        turnTimer: form.turnTimer,
        rulesSummary: form.rulesSummary
    });

/**
 * @param {object | null | undefined} tournament
 */
export const hasHotaMatchRegulations = (tournament) => tournamentUsesHotaMatchRegulations(tournament);

/**
 * @param {object | null | undefined} tournament
 */
export const buildHotaMatchRegulationsView = (tournament) => {
    if (!hasHotaMatchRegulations(tournament)) {
        return null;
    }

    const strictCastlePick =
        tournament.strictCastlePick === true ||
        (tournament.templatePreset === HOTA_TEMPLATE_PRESET_IDS.JC_OUTCAST && tournament.strictCastlePick !== false);

    return {
        templateLabel: getHotaTemplateDisplayLabel(tournament),
        templateName: String(tournament.templateName || '').trim() || null,
        turnTimer: String(tournament.turnTimer || '').trim() || null,
        restartRule: String(tournament.restartRule || '').trim() || null,
        restartLabel: formatHotaRestartRuleLabel(tournament.restartRule),
        castleLabel: formatHotaCastleRulesLabel(strictCastlePick),
        strictCastlePick,
        rulesSummary: String(tournament.rulesSummary || '').trim() || null
    };
};

/**
 * Pick persisted tournament fields from form state (drops empty optional strings).
 * @param {HotaRulesFormFields & { templatePreset: string }} form
 */
export const hotaRulesToTournamentPayload = (form) => {
    if (!hotaRulesFormUsesMatchRegulations(form)) {
        return {};
    }

    const templatePreset = resolveHotaTemplatePresetId(form);
    const payload = { templatePreset };

    const templateName = String(form.templateName || '').trim();
    if (templateName) {
        payload.templateName = templateName;
    }

    const turnTimer = String(form.turnTimer || '').trim();
    if (turnTimer) {
        payload.turnTimer = turnTimer;
    }

    const restartRule = String(form.restartRule || '').trim();
    if (restartRule === '111' || restartRule === '112') {
        payload.restartRule = restartRule;
    }

    const rulesSummary = String(form.rulesSummary || '').trim();
    if (rulesSummary) {
        payload.rulesSummary = rulesSummary;
    }

    return payload;
};
