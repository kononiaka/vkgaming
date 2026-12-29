import { normalizeCastleName } from './tournamentMetaStats';

/** Russian UI labels (matches bilingual DB values in ReportGameModal). */
const CASTLE_RU_BY_ENGLISH = {
    Castle: 'Замок',
    Rampart: 'Оплот',
    Tower: 'Башня',
    Inferno: 'Инферно',
    Necropolis: 'Некрополис',
    Dungeon: 'Подземелье',
    Stronghold: 'Цитадель',
    Fortress: 'Болото',
    Conflux: 'Сопряжение',
    Cove: 'Пиратская бухта',
    Factory: 'Фабрика',
    Kronverk: 'Кронверк'
};

/**
 * Locale-aware castle/town label for UI. Storage may be English ("Cove") or bilingual ("Cove-Пиратская бухта").
 * @param {string} castleName
 * @param {'en' | 'ru'} [locale]
 */
export const formatCastleDisplayName = (castleName, locale = 'en') => {
    const raw = String(castleName || '').trim();
    if (!raw) {
        return '';
    }

    const english = normalizeCastleName(raw) || raw.split('-')[0].trim();

    if (locale !== 'ru') {
        return english;
    }

    const dash = raw.indexOf('-');
    if (dash > 0) {
        const embeddedRu = raw.slice(dash + 1).trim();
        if (embeddedRu) {
            return embeddedRu;
        }
    }

    return CASTLE_RU_BY_ENGLISH[english] || english;
};

/** Canonical English slug for castle artwork lookup (handles RU labels and bilingual storage). */
export const resolveCastleImageKey = (castleName) => {
    const raw = String(castleName || '').trim();
    if (!raw) {
        return '';
    }

    const english = normalizeCastleName(raw) || raw.split('-')[0].trim();
    const lowerEn = english.toLowerCase();
    if (CASTLE_RU_BY_ENGLISH[english] || /^[a-z]/i.test(english)) {
        return (normalizeCastleName(english) || english).toLowerCase();
    }

    const ruNeedle = raw.toLowerCase();
    const fromRu = Object.entries(CASTLE_RU_BY_ENGLISH).find(
        ([, ru]) => ru.toLowerCase() === ruNeedle || ru.toLowerCase() === lowerEn
    );
    if (fromRu) {
        return fromRu[0].toLowerCase();
    }

    return lowerEn;
};