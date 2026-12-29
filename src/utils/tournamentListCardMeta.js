import { getHotaTemplateDisplayLabel } from './hotaTemplatePresets';
import { getTournamentFormatTagLabels } from './tournamentFormats';

const joinMetaParts = (parts) => parts.filter((part) => part != null && String(part).trim() !== '');

/**
 * Compact list-card ribbon: Status · Format · Slots · Prize
 * @param {object} params
 */
export const buildTournamentListMetaParts = ({
    statusLabel,
    tournament,
    confirmedCount,
    maxPlayers,
    prizeLabel,
    t = (key) => key
}) => {
    const formatTags = getTournamentFormatTagLabels(tournament, t)
        .map((tag) => tag.label)
        .join(' · ');
    const templateLabel = getHotaTemplateDisplayLabel(tournament);
    const format = joinMetaParts([formatTags, templateLabel]).join(' · ') || null;

    const slots =
        maxPlayers != null && maxPlayers > 0
            ? `${confirmedCount}/${maxPlayers}`
            : `${confirmedCount}`;

    return joinMetaParts([statusLabel, format, slots, prizeLabel]);
};