/**
 * HotA Jebus / tournament map template presets for tournament creation.
 */

export const HOTA_TEMPLATE_PRESET_IDS = {
    JC_CLASSIC: 'jc_classic',
    JC_BLITZ: 'jc_blitz',
    MT_JEBUS: 'mt_jebus',
    JC_OUTCAST: 'jc_outcast',
    JC_AMAZONKI: 'jc_amazonki',
    CUSTOM: 'custom'
};

/** @typedef {typeof HOTA_TEMPLATE_PRESET_IDS[keyof typeof HOTA_TEMPLATE_PRESET_IDS]} HotaTemplatePresetId */

/**
 * @typedef {Object} HotaTemplatePreset
 * @property {HotaTemplatePresetId} id
 * @property {string} label
 * @property {string} templateName
 * @property {string} turnTimer
 * @property {'111' | '112'} restartRule
 * @property {boolean} strictCastlePick
 * @property {string} rulesSummary
 */

/** @type {Record<string, HotaTemplatePreset>} */
export const HOTA_TEMPLATE_PRESETS = {
    [HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC]: {
        id: HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC,
        label: 'Jebus Cross (Classic)',
        templateName: 'Jebus Cross',
        turnTimer: '12-6-2',
        restartRule: '111',
        strictCastlePick: false,
        rulesSummary:
            'Standard Jebus Cross: chess timer 12-6-2, up to three 1-11 restarts per player, open castle pick (no 11/12 strict town rule).'
    },
    [HOTA_TEMPLATE_PRESET_IDS.JC_BLITZ]: {
        id: HOTA_TEMPLATE_PRESET_IDS.JC_BLITZ,
        label: 'Jebus Blitz (Fast Cup)',
        templateName: 'Jebus Cross',
        turnTimer: '8-4-2',
        restartRule: '112',
        strictCastlePick: false,
        rulesSummary: 'Fast evening cup: chess timer 8-4-2, single 1-12 restart option per player, open castle pick.'
    },
    [HOTA_TEMPLATE_PRESET_IDS.MT_JEBUS]: {
        id: HOTA_TEMPLATE_PRESET_IDS.MT_JEBUS,
        label: 'mt_Jebus',
        templateName: 'mt_Jebus',
        turnTimer: '12-6-2',
        restartRule: '111',
        strictCastlePick: false,
        rulesSummary:
            'mt_Jebus template: chess timer 12-6-2, 1-11 restarts (×3). Red player hero ban: slots 0–3 on the ban wheel are heroes.'
    },
    [HOTA_TEMPLATE_PRESET_IDS.JC_OUTCAST]: {
        id: HOTA_TEMPLATE_PRESET_IDS.JC_OUTCAST,
        label: 'Jebus Outcast',
        templateName: 'Jebus Outcast',
        turnTimer: '10-5-2',
        restartRule: '111',
        strictCastlePick: true,
        rulesSummary:
            'Single-hero / outcast rules: chess timer 10-5-2, 1-11 restarts, strict castle pick (11/12) enforced in bracket reporting.'
    },
    [HOTA_TEMPLATE_PRESET_IDS.JC_AMAZONKI]: {
        id: HOTA_TEMPLATE_PRESET_IDS.JC_AMAZONKI,
        label: 'Jebus Amazonki',
        templateName: 'Jebus Amazonki',
        turnTimer: '12-6-2',
        restartRule: '111',
        strictCastlePick: false,
        rulesSummary: 'Jebus Amazonki template: chess timer 12-6-2, standard 1-11 restarts, open castle pick.'
    },
    [HOTA_TEMPLATE_PRESET_IDS.CUSTOM]: {
        id: HOTA_TEMPLATE_PRESET_IDS.CUSTOM,
        label: 'Custom rules',
        templateName: '',
        turnTimer: '',
        restartRule: '111',
        strictCastlePick: false,
        rulesSummary: ''
    }
};

export const HOTA_TEMPLATE_PRESET_ORDER = [
    HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC,
    HOTA_TEMPLATE_PRESET_IDS.JC_BLITZ,
    HOTA_TEMPLATE_PRESET_IDS.MT_JEBUS,
    HOTA_TEMPLATE_PRESET_IDS.JC_OUTCAST,
    HOTA_TEMPLATE_PRESET_IDS.JC_AMAZONKI,
    HOTA_TEMPLATE_PRESET_IDS.CUSTOM
];
