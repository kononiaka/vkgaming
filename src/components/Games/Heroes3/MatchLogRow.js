import { useMemo, useState } from 'react';
import { getCastleImage } from '../../../utils/castleImages';
import {
    buildMatchLogExpandedMaps,
    buildMatchLogRowTags,
    formatMatchLogGameType,
    formatMatchLogListDate,
    getMatchLogRowCastles,
    getMatchLogRowColors,
    getMatchLogRowPlayerStats,
    isMatchLogWinner,
    namesMatch
} from '../../../utils/matchLogDetails';
import { getHomm3SideFlagAlt, getHomm3SideFlagSrc, normalizeHomm3SideColor } from '../../../utils/homm3SideFlags';
import { formatCastleDisplayName } from '../../../utils/castleDisplayName';
import { useLocale } from '../../../i18n/locale-context';
import classes from './Heroes3.module.css';

const formatScoreDisplay = (score) => {
    if (!score) {
        return '—';
    }
    return String(score).replace(/-/g, ' – ').trim();
};

const SideFlag = ({ color }) => {
    const src = getHomm3SideFlagSrc(color);
    if (!src) {
        return null;
    }
    const normalized = normalizeHomm3SideColor(color);
    return (
        <img
            src={src}
            alt={getHomm3SideFlagAlt(color)}
            className={`${classes.sideFlag} ${normalized === 'red' ? classes.sideFlagRed : classes.sideFlagBlue}`}
        />
    );
};

const goldChipToneClass = (formattedGold) => {
    const value = String(formattedGold || '').trim();
    if (value.startsWith('+')) {
        return classes.statChipGoldPositive;
    }
    if (value.startsWith('−') || value.startsWith('-')) {
        return classes.statChipGoldNegative;
    }
    return classes.statChipGoldNeutral;
};

const GoldCell = ({ gold }) => (
    <div className={classes.colGold}>
        {gold ? (
            <span className={`${classes.statChipGold} ${goldChipToneClass(gold)}`} title="Gold bid">
                <span className={classes.statIcon} aria-hidden="true">
                    ⌁
                </span>
                {gold}
            </span>
        ) : (
            <span className={classes.colEmpty}>—</span>
        )}
    </div>
);

const ColorCell = ({ color }) => (
    <div className={classes.colSide}>{color ? <SideFlag color={color} /> : <span className={classes.colEmpty}>—</span>}</div>
);

const CastleCell = ({ castle, locale, alignEnd = false }) => {
    if (!castle) {
        return (
            <div className={`${classes.colCastle} ${alignEnd ? classes.colAlignEnd : ''}`}>
                <span className={classes.colEmpty}>—</span>
            </div>
        );
    }

    const image = getCastleImage(castle);
    const label = formatCastleDisplayName(castle, locale);

    return (
        <div className={`${classes.colCastle} ${alignEnd ? classes.colAlignEnd : ''}`} title={label}>
            <span className={classes.castleBadge}>
                {image ? <img src={image} alt="" className={classes.castleIcon} /> : null}
                <span className={classes.castleLabel}>{label}</span>
            </span>
        </div>
    );
};

const RestartCell = ({ restarts, alignEnd = false }) => (
    <div className={`${classes.colRestart} ${alignEnd ? classes.colAlignEnd : ''}`}>
        {restarts ? (
            <span className={classes.statChipRestart} title="Restarts">
                <span className={classes.statIcon} aria-hidden="true">
                    ↻
                </span>
                {restarts}
            </span>
        ) : (
            <span className={classes.colEmpty}>—</span>
        )}
    </div>
);

const PLAYER_STAT_COLUMNS = [
    { key: 'gold', labelKey: 'matchLog.col.gold' },
    { key: 'side', labelKey: 'matchLog.col.side' },
    { key: 'castle', labelKey: 'matchLog.col.castle' },
    { key: 'restarts', labelKey: 'matchLog.col.restarts' }
];

const PlayerSideBlock = ({
    name,
    isWinner,
    gold,
    color,
    castle,
    restarts,
    locale,
    alignEnd = false,
    extraClass = '',
    t
}) => (
    <div className={`${classes.playerSideBlock} ${alignEnd ? classes.playerSideBlockEnd : ''} ${extraClass}`.trim()}>
        <div className={`${classes.rowPlayerMain} ${isWinner ? classes.rowPlayerWinner : ''}`}>
            <span className={classes.rowPlayerName}>{name || '—'}</span>
            {isWinner ? (
                <span className={classes.winMark} aria-label="Winner">
                    ★
                </span>
            ) : null}
        </div>
        <div className={classes.playerStatLegend} aria-hidden="true">
            {PLAYER_STAT_COLUMNS.map((col) => (
                <span key={col.key} className={classes.playerStatLegendCell}>
                    {t(col.labelKey)}
                </span>
            ))}
        </div>
        <div className={classes.playerStatGrid}>
            <GoldCell gold={gold} />
            <ColorCell color={color} />
            <CastleCell castle={castle} locale={locale} />
            <RestartCell restarts={restarts} />
        </div>
    </div>
);

const MapCastleBadge = ({ castle, locale }) => {
    if (!castle) {
        return null;
    }
    const image = getCastleImage(castle);
    const label = formatCastleDisplayName(castle, locale);
    return (
        <span className={classes.castleBadge} title={label}>
            {image ? <img src={image} alt="" className={classes.castleIcon} /> : null}
            <span className={classes.castleLabel}>{label}</span>
        </span>
    );
};

const MapPlayerSide = ({ name, castle, sideColor: sideColorRaw, gold, restarts, isWinner, align = 'left', locale }) => (
    <div className={`${classes.mapSide} ${align === 'right' ? classes.mapSideRight : ''}`}>
        <div className={classes.mapSideStats}>
            {gold ? (
                <span className={`${classes.statChipGold} ${goldChipToneClass(gold)}`} title="Gold bid">
                    {gold}
                </span>
            ) : null}
            {restarts ? <span className={classes.statChipRestart}>{restarts}</span> : null}
        </div>
        <MapCastleBadge castle={castle} locale={locale} />
        <SideFlag color={sideColorRaw} />
        <span className={`${classes.mapSideName} ${isWinner ? classes.mapSideWinner : ''}`}>
            {name}
            {isWinner ? <span className={classes.winMark}> ★</span> : null}
        </span>
    </div>
);

const matchMapHasDetails = (map) =>
    Boolean(map.template || map.gold1 || map.gold2 || map.restart1 || map.restart2 || map.castle1 || map.castle2);

const MatchLogRow = ({ game, onSelect }) => {
    const { locale, t } = useLocale();
    const [expanded, setExpanded] = useState(false);
    const seriesLabel = formatMatchLogGameType(game.gameType);
    const { castle1, castle2 } = getMatchLogRowCastles(game);
    const { color1, color2 } = getMatchLogRowColors(game);
    const { gold1, gold2, restart1, restart2 } = getMatchLogRowPlayerStats(game);
    const tags = buildMatchLogRowTags(game);
    const player1Won = isMatchLogWinner(game, game.opponent1);
    const player2Won = isMatchLogWinner(game, game.opponent2);
    const expandedMaps = useMemo(() => buildMatchLogExpandedMaps(game), [game]);
    const canExpand = expandedMaps.some(matchMapHasDetails);

    return (
        <article className={`${classes.matchEntry} ${expanded ? classes.matchEntryExpanded : ''}`}>
            <div className={classes.matchRow}>
                <span className={classes.rowDate}>{formatMatchLogListDate(game.date)}</span>

                <div className={classes.rowContext}>
                    {game.tournamentName ? <span className={classes.rowTournament}>{game.tournamentName}</span> : null}
                    <div className={classes.rowBadges}>
                        {seriesLabel ? <span className={classes.rowBadge}>{seriesLabel}</span> : null}
                        {game.stage ? <span className={classes.rowBadgeMuted}>{game.stage}</span> : null}
                        {tags.map((tag) => (
                            <span key={`${tag.kind}-${tag.label}`} className={classes.rowTag}>
                                {tag.label}
                            </span>
                        ))}
                    </div>
                </div>

                <PlayerSideBlock
                    name={game.opponent1}
                    isWinner={player1Won}
                    gold={gold1}
                    color={color1}
                    castle={castle1}
                    restarts={restart1}
                    locale={locale}
                    extraClass={classes.rowPlayerOne}
                    t={t}
                />

                <span className={classes.rowScore}>{formatScoreDisplay(game.score)}</span>

                <PlayerSideBlock
                    name={game.opponent2}
                    isWinner={player2Won}
                    gold={gold2}
                    color={color2}
                    castle={castle2}
                    restarts={restart2}
                    locale={locale}
                    alignEnd
                    extraClass={classes.rowPlayerTwo}
                    t={t}
                />

                {canExpand ? (
                    <button
                        type="button"
                        className={classes.rowExpand}
                        aria-expanded={expanded}
                        aria-label={expanded ? 'Collapse maps' : 'Expand maps'}
                        onClick={() => setExpanded((open) => !open)}
                    >
                        {expanded ? '▾' : '▸'}
                    </button>
                ) : (
                    <button
                        type="button"
                        className={classes.rowExpand}
                        aria-label="View match details"
                        onClick={() => onSelect(game)}
                    >
                        ›
                    </button>
                )}
            </div>

            {expanded ? (
                <div className={classes.matchExpanded}>
                    {expandedMaps.map((map) => (
                        <div key={map.label} className={classes.mapPanel}>
                            <div className={classes.mapPanelHead}>
                                <div className={classes.mapPanelTitle}>
                                    {map.template ? <span className={classes.mapTemplate}>{map.template}</span> : null}
                                    <span className={classes.mapLabel}>{map.label}</span>
                                </div>
                                {map.mapWinner ? (
                                    <span className={classes.mapPanelWinner}>{map.mapWinner} won</span>
                                ) : null}
                            </div>
                            <div className={classes.mapVersus}>
                                <MapPlayerSide
                                    name={game.opponent1}
                                    castle={map.castle1}
                                    sideColor={map.color1}
                                    gold={map.gold1}
                                    restarts={map.restart1}
                                    isWinner={namesMatch(map.mapWinner, game.opponent1)}
                                    locale={locale}
                                />
                                <span className={classes.mapVsBadge}>VS</span>
                                <MapPlayerSide
                                    align="right"
                                    name={game.opponent2}
                                    castle={map.castle2}
                                    sideColor={map.color2}
                                    gold={map.gold2}
                                    restarts={map.restart2}
                                    isWinner={namesMatch(map.mapWinner, game.opponent2)}
                                    locale={locale}
                                />
                            </div>
                        </div>
                    ))}
                    <button type="button" className={classes.matchDetailsBtn} onClick={() => onSelect(game)}>
                        View match details
                    </button>
                </div>
            ) : null}
        </article>
    );
};

export default MatchLogRow;