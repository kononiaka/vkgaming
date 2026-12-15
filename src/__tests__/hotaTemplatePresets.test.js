import { HOTA_TEMPLATE_PRESET_IDS, HOTA_TEMPLATE_PRESETS, HOTA_TEMPLATE_PRESET_ORDER } from '../constants/hotaPresets';
import {
    applyHotaTemplatePreset,
    buildHotaMatchRegulationsView,
    formatHotaCastleRulesLabel,
    formatHotaRestartRuleLabel,
    hasHotaMatchRegulations,
    hotaFieldsMatchPreset,
    hotaRulesFormUsesMatchRegulations,
    hotaRulesToTournamentPayload,
    resolveHotaTemplatePresetId,
    tournamentUsesHotaMatchRegulations
} from '../utils/hotaTemplatePresets';

describe('HotA template presets config', () => {
    const expectedById = {
        [HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC]: {
            turnTimer: '12-6-2',
            restartRule: '111',
            strictCastlePick: false
        },
        [HOTA_TEMPLATE_PRESET_IDS.JC_BLITZ]: {
            turnTimer: '8-4-2',
            restartRule: '112',
            strictCastlePick: false
        },
        [HOTA_TEMPLATE_PRESET_IDS.MT_JEBUS]: {
            turnTimer: '12-6-2',
            restartRule: '111',
            strictCastlePick: false
        },
        [HOTA_TEMPLATE_PRESET_IDS.JC_OUTCAST]: {
            turnTimer: '10-5-2',
            restartRule: '111',
            strictCastlePick: true
        },
        [HOTA_TEMPLATE_PRESET_IDS.JC_AMAZONKI]: {
            turnTimer: '12-6-2',
            restartRule: '111',
            strictCastlePick: false
        }
    };

    test.each(Object.entries(expectedById))(
        'preset %s has expected timer, restart, and castle flag',
        (presetId, expected) => {
            const preset = HOTA_TEMPLATE_PRESETS[presetId];
            expect(preset.turnTimer).toBe(expected.turnTimer);
            expect(preset.restartRule).toBe(expected.restartRule);
            expect(preset.strictCastlePick).toBe(expected.strictCastlePick);
            expect(preset.rulesSummary.length).toBeGreaterThan(10);
        }
    );

    test('ordered presets include custom last', () => {
        expect(HOTA_TEMPLATE_PRESET_ORDER[HOTA_TEMPLATE_PRESET_ORDER.length - 1]).toBe(HOTA_TEMPLATE_PRESET_IDS.CUSTOM);
    });
});

describe('applyHotaTemplatePreset', () => {
    test('applies jc_blitz fields', () => {
        const applied = applyHotaTemplatePreset(HOTA_TEMPLATE_PRESET_IDS.JC_BLITZ);
        expect(applied).toMatchObject({
            templatePreset: HOTA_TEMPLATE_PRESET_IDS.JC_BLITZ,
            turnTimer: '8-4-2',
            restartRule: '112',
            strictCastlePick: false,
            templateName: 'Jebus Cross'
        });
    });

    test('custom preset clears editable fields', () => {
        const applied = applyHotaTemplatePreset(HOTA_TEMPLATE_PRESET_IDS.CUSTOM);
        expect(applied).toMatchObject({
            templatePreset: HOTA_TEMPLATE_PRESET_IDS.CUSTOM,
            templateName: '',
            turnTimer: '',
            restartRule: '111',
            strictCastlePick: false,
            rulesSummary: ''
        });
    });
});

describe('resolveHotaTemplatePresetId and overrides', () => {
    test('detects matching preset from fields', () => {
        const classic = applyHotaTemplatePreset(HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC);
        expect(resolveHotaTemplatePresetId(classic)).toBe(HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC);
    });

    test('switches to custom when timer is overridden', () => {
        const classic = applyHotaTemplatePreset(HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC);
        expect(
            resolveHotaTemplatePresetId({
                ...classic,
                turnTimer: '9-5-2'
            })
        ).toBe(HOTA_TEMPLATE_PRESET_IDS.CUSTOM);
    });

    test('hotaFieldsMatchPreset is false after override', () => {
        const classic = applyHotaTemplatePreset(HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC);
        expect(hotaFieldsMatchPreset(classic, HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC)).toBe(true);
        expect(hotaFieldsMatchPreset({ ...classic, strictCastlePick: true }, HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC)).toBe(
            false
        );
    });
});

describe('hotaRulesToTournamentPayload', () => {
    test('persists custom overrides', () => {
        const payload = hotaRulesToTournamentPayload({
            templatePreset: HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC,
            templateName: 'Jebus Cross',
            turnTimer: '9-5-2',
            restartRule: '112',
            strictCastlePick: true,
            rulesSummary: 'House rules.'
        });

        expect(payload).toEqual({
            templatePreset: HOTA_TEMPLATE_PRESET_IDS.CUSTOM,
            templateName: 'Jebus Cross',
            turnTimer: '9-5-2',
            restartRule: '112',
            rulesSummary: 'House rules.'
        });
    });

    test('stores preset id when fields still match', () => {
        const blitz = applyHotaTemplatePreset(HOTA_TEMPLATE_PRESET_IDS.JC_BLITZ);
        const payload = hotaRulesToTournamentPayload(blitz);
        expect(payload.templatePreset).toBe(HOTA_TEMPLATE_PRESET_IDS.JC_BLITZ);
        expect(payload.turnTimer).toBe('8-4-2');
        expect(payload.restartRule).toBe('112');
    });
});

describe('display helpers', () => {
    test('formatHotaRestartRuleLabel', () => {
        expect(formatHotaRestartRuleLabel('111')).toBe('1-11 (×3)');
        expect(formatHotaRestartRuleLabel('112')).toBe('1-12 (×1)');
    });

    test('formatHotaCastleRulesLabel', () => {
        expect(formatHotaCastleRulesLabel(false)).toBe('Open pick');
        expect(formatHotaCastleRulesLabel(true)).toBe('11/12 strict pick');
    });

    test('buildHotaMatchRegulationsView from tournament document', () => {
        const view = buildHotaMatchRegulationsView({
            templatePreset: HOTA_TEMPLATE_PRESET_IDS.JC_OUTCAST,
            templateName: 'Jebus Outcast',
            turnTimer: '10-5-2',
            restartRule: '111',
            strictCastlePick: true,
            rulesSummary: 'Outcast cup.'
        });

        expect(view).toMatchObject({
            templateLabel: 'Jebus Outcast',
            turnTimer: '10-5-2',
            restartRule: '111',
            castleLabel: '11/12 strict pick',
            rulesSummary: 'Outcast cup.'
        });
    });

    test('hasHotaMatchRegulations is false for legacy cups without fields', () => {
        expect(hasHotaMatchRegulations({ name: 'Old Cup' })).toBe(false);
        expect(hasHotaMatchRegulations({ templatePreset: HOTA_TEMPLATE_PRESET_IDS.CUSTOM })).toBe(false);
        expect(
            hasHotaMatchRegulations({
                turnTimer: '12-6-2',
                restartRule: '111'
            })
        ).toBe(true);
    });

    test('hotaRulesFormUsesMatchRegulations ignores empty custom form', () => {
        const empty = applyHotaTemplatePreset(HOTA_TEMPLATE_PRESET_IDS.CUSTOM);
        expect(hotaRulesFormUsesMatchRegulations(empty)).toBe(false);
        expect(hotaRulesToTournamentPayload(empty)).toEqual({});
    });

    test('tournamentUsesHotaMatchRegulations detects stored preset id', () => {
        expect(tournamentUsesHotaMatchRegulations({ templatePreset: HOTA_TEMPLATE_PRESET_IDS.JC_BLITZ })).toBe(true);
    });
});
