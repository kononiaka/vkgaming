import { useMemo, useState } from 'react';
import { getCastleImage } from '../../../utils/castleImages';
import {
    buildMatchLogExpandedMaps,
    buildMatchLogRowTags,
    formatMatchLogGameType,
    formatMatchLogListDate,
    formatMatchLogSideColor,
    getMatchLogRowCastles,
    getMatchLogRowColors,
    isMatchLogWinner,
    namesMatch
} from '../../../utils/matchLogDetails';
import classes from './Heroes3.module.css';

const formatScoreDisplay = (score) => {
    if (!score) {
        return '—';
    }
    return String(score).replace(/-/g, ' – ').trim();
};

const CastleBadge = ({ castle }) => {
    if (!castle) {
        return null;
    }

    const image = getCastleImage(castle);

    return (
        <span className={classes.castleBadge} title={castle}>
            {image ? <img src={image} alt="" className={classes.castleIcon} /> : null}
            <span className={classes.castleLabel}>{castle}</span>
        </span>
    );
};

const PlayerCell = ({ className = '', name, castle, sideColor, isWinner }) => (
    <div className={`${classes.rowPlayer} ${className} ${isWinner ? classes.rowPlayerWinner : ''}`}>
        <div className={classes.rowPlayerMain}>
            <span className={classes.rowPlayerName}>{name || '—'}</span>
            {isWinner ? (
                <span className={classes.winMark} aria-label="Winner">
                    ★
                </span>
            ) : null}
        </div>
        <div className={classes.rowPlayerMeta}>
            {sideColor ? <span className={classes.sideColor}>{sideColor}</span> : null}
            <CastleBadge castle={castle} />
        </div>
    </div>
);

const MapPlayerSide = ({ name, castle, sideColor, gold, restarts, isWinner, align = 'left' }) => (
    <div className={`${classes.mapSide} ${align === 'right' ? classes.mapSideRight : ''}`}>
        <div className={classes.mapSideStats}>
            {gold ? (
                <span className={classes.statChipGold} title="Gold bid">
                    <span className={classes.statIcon} aria-hidden="true">
                        ⌁
                    </span>
                    {gold}
                </span>
            ) : null}
            {restarts ? (
                <span className={classes.statChipRestart} title="Restarts">
                    <span className={classes.statIcon} aria-hidden="true">
                        ↻
                    </span>
                    {restarts}
                </span>
            ) : null}
        </div>
        <CastleBadge castle={castle} />
        {sideColor ? <span className={classes.sideColor}>{sideColor}</span> : null}
        <span className={`${classes.mapSideName} ${isWinner ? classes.mapSideWinner : ''}`}>
            {name}
            {isWinner ? <span className={classes.winMark}> ★</span> : null}
        </span>
    </div>
);

const matchMapHasDetails = (map) =>
    Boolean(map.template || map.gold1 || map.gold2 || map.restart1 || map.restart2 || map.castle1 || map.castle2);

const MatchLogRow = ({ game, onSelect }) => {
    const [expanded, setExpanded] = useState(false);
    const seriesLabel = formatMatchLogGameType(game.gameType);
    const { castle1, castle2 } = getMatchLogRowCastles(game);
    const { color1, color2 } = getMatchLogRowColors(game);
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
                    {game.tournamentName ? (
                        <span className={classes.rowTournament}>{game.tournamentName}</span>
                    ) : null}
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

                <PlayerCell
                    className={classes.rowPlayerOne}
                    name={game.opponent1}
                    castle={castle1}
                    sideColor={formatMatchLogSideColor(color1)}
                    isWinner={player1Won}
                />

                <span className={classes.rowScore}>{formatScoreDisplay(game.score)}</span>

                <PlayerCell
                    className={classes.rowPlayerTwo}
                    name={game.opponent2}
                    castle={castle2}
                    sideColor={formatMatchLogSideColor(color2)}
                    isWinner={player2Won}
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
                                    {map.template ? (
                                        <span className={classes.mapTemplate}>{map.template}</span>
                                    ) : null}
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
                                    sideColor={formatMatchLogSideColor(map.color1)}
                                    gold={map.gold1}
                                    restarts={map.restart1}
                                    isWinner={namesMatch(map.mapWinner, game.opponent1)}
                                />
                                <span className={classes.mapVsBadge}>VS</span>
                                <MapPlayerSide
                                    align="right"
                                    name={game.opponent2}
                                    castle={map.castle2}
                                    sideColor={formatMatchLogSideColor(map.color2)}
                                    gold={map.gold2}
                                    restarts={map.restart2}
                                    isWinner={namesMatch(map.mapWinner, game.opponent2)}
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