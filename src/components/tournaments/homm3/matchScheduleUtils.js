export const toDatetimeLocalValue = (iso) => {
    if (!iso) {
        return '';
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return '';
    }
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export const fromDatetimeLocalValue = (value) => {
    if (!value) {
        return null;
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return null;
    }
    return date.toISOString();
};

export const formatMatchSchedule = (iso, locale = 'en-GB') => {
    if (!iso) {
        return null;
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return null;
    }
    return date.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });
};

export const formatMatchScheduleWithZone = (iso, locale = 'en') => {
    if (!iso) {
        return null;
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return null;
    }
    const formatted = formatMatchSchedule(iso, locale === 'ru' ? 'ru' : 'en');
    const zone =
        new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : 'en-GB', { timeZoneName: 'short' })
            .formatToParts(date)
            .find((part) => part.type === 'timeZoneName')?.value || '';
    return zone ? `${formatted} ${zone}` : formatted;
};

export const msUntil = (iso) => {
    if (!iso) {
        return null;
    }
    const target = new Date(iso).getTime();
    if (Number.isNaN(target)) {
        return null;
    }
    return target - Date.now();
};
