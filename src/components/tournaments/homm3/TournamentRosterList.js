import TournamentPlayerChip from './TournamentPlayerChip';
import MatcherinoEventDetailsCard from '../../Matcherino/MatcherinoEventDetailsCard';
import { WAITLIST_HOST_NOTE, partitionTournamentRosterEntries } from '../../../utils/tournamentParticipantStatus';
import { findMatcherinoContributionForPlayer } from '../../../utils/matcherino';
import { getBossBountyLabel, isBountyModeEnabled, isBossParticipant } from '../../../utils/tournamentBounty';
import { formatDoublesRosterLine, isDoublesTournament } from '../../../utils/tournamentDoubles';
import { BountyBossBadge } from './TournamentCompetitiveBadges';
import classes from './TournamentRosterList.module.css';
import chipClasses from './TournamentPlayerChip.module.css';

const TournamentRosterList = ({
    players,
    maxPlayers,
    kickOptions = null,
    rosterManagement = null,
    matcherinoUrl = null,
    tournament = null
}) => {
    const safePlayers = players && typeof players === 'object' ? players : {};
    const { confirmed, pending } = partitionTournamentRosterEntries(safePlayers);
    const confirmedCount = confirmed.length;
    const pendingCount = pending.length;
    const matcherinoSupporters = rosterManagement?.matcherinoSupporters || [];
    const slotsFull = Number.isFinite(Number(maxPlayers)) && confirmedCount >= Number(maxPlayers);
    const canManage = Boolean(rosterManagement?.canManage);
    const canManageBounty = Boolean(rosterManagement?.canManageBounty);
    const rosterActionKey = rosterManagement?.rosterActionKey || null;
    const bountyEnabled = isBountyModeEnabled(tournament);
    const doublesEnabled = isDoublesTournament(tournament);

    const renderBountyBossControls = (playerKey, player) => {
        if (!canManageBounty || !bountyEnabled || !rosterManagement?.onToggleBoss) {
            return null;
        }

        const busy = rosterActionKey === `${rosterManagement?.actionKeyPrefix || ''}${playerKey}:boss`;
        const isBoss = isBossParticipant(player);

        return (
            <div className={classes.bountyControls}>
                <label className={classes.bountyCheck}>
                    <input
                        type="checkbox"
                        checked={isBoss}
                        disabled={busy}
                        onChange={() => rosterManagement.onToggleBoss(playerKey, player, !isBoss)}
                    />
                    Boss / target
                </label>
                {isBoss ? (
                    <input
                        type="text"
                        className={classes.bountyLabelInput}
                        defaultValue={player?.bountyLabel || ''}
                        placeholder="e.g. $10 Bounty"
                        disabled={busy}
                        onBlur={(event) => rosterManagement.onSetBountyLabel?.(playerKey, event.target.value.trim())}
                    />
                ) : null}
            </div>
        );
    };

    const renderDoublesMeta = (player) => {
        if (!doublesEnabled) {
            return null;
        }
        const line = formatDoublesRosterLine(player);
        if (!line || line === player?.name) {
            return null;
        }
        return <span className={classes.doublesLine}>{line}</span>;
    };

    const renderHostActions = (playerKey, player, { mode }) => {
        if (!canManage) {
            return null;
        }

        const actionPrefix = rosterManagement?.actionKeyPrefix || '';
        const isBusy = (suffix) => rosterActionKey === `${actionPrefix}${suffix}`;

        if (mode === 'pending') {
            const match = findMatcherinoContributionForPlayer(player?.name, matcherinoSupporters);
            return (
                <div className={classes.rowActions}>
                    {player?.ratingUnverified ? (
                        <span
                            className={classes.ratingUnverified}
                            title="Not found in HotA Meta top leaderboard at signup"
                        >
                            Unranked / Rating unverified
                        </span>
                    ) : null}
                    {match ? (
                        <span
                            className={classes.matcherinoMatch}
                            title={`Matcherino contribution $${match.amountUsd.toFixed(2)}${match.message ? ` — “${match.message}”` : ''}`}
                        >
                            $10+ Matcherino
                        </span>
                    ) : null}
                    <button
                        type="button"
                        className={`${classes.actionBtn} ${classes.actionConfirm}`}
                        disabled={slotsFull || isBusy(`${playerKey}:confirm`)}
                        title={slotsFull ? 'Confirmed bracket slots are full' : 'Confirm into bracket'}
                        onClick={() => rosterManagement?.onConfirm?.(playerKey, player.name)}
                    >
                        {isBusy(`${playerKey}:confirm`) ? 'Confirming…' : 'Confirm Slot'}
                    </button>
                    <button
                        type="button"
                        className={`${classes.actionBtn} ${classes.actionDecline}`}
                        disabled={isBusy(`${playerKey}:decline`)}
                        onClick={() => rosterManagement?.onDecline?.(playerKey, player.name)}
                    >
                        {isBusy(`${playerKey}:decline`) ? 'Removing…' : 'Remove / Decline'}
                    </button>
                </div>
            );
        }

        if (mode === 'confirmed') {
            return (
                <div className={classes.rowActions}>
                    <button
                        type="button"
                        className={`${classes.actionBtn} ${classes.actionDemote}`}
                        disabled={isBusy(`${playerKey}:demote`)}
                        onClick={() => rosterManagement?.onDemote?.(playerKey, player.name)}
                    >
                        {isBusy(`${playerKey}:demote`) ? 'Moving…' : 'Move to waitlist'}
                    </button>
                </div>
            );
        }

        return null;
    };

    return (
        <div className={classes.roster}>
            {canManage ? <p className={classes.hostNote}>{WAITLIST_HOST_NOTE}</p> : null}
            {canManageBounty && bountyEnabled && rosterManagement?.onToggleBountyMode ? (
                <label className={classes.formatToggle}>
                    <input
                        type="checkbox"
                        checked={bountyEnabled}
                        onChange={(event) => rosterManagement.onToggleBountyMode(event.target.checked)}
                    />
                    Bounty mode (Headhunter) enabled for this cup
                </label>
            ) : null}
            {canManageBounty && bountyEnabled ? (
                <p className={classes.formatBanner}>
                    Mark boss targets below before you start the cup — claims happen when a boss loses on the bracket.
                </p>
            ) : null}
            {bountyEnabled && !canManageBounty ? (
                <p className={classes.formatBanner}>Headhunter bounty mode — boss targets are marked on the bracket.</p>
            ) : null}
            {doublesEnabled ? (
                <p className={classes.formatBanner}>2v2 doubles — bracket slots are teams of two players.</p>
            ) : null}

            <section className={classes.section}>
                <h4 className={classes.sectionTitle}>
                    Confirmed Bracket Slots{' '}
                    <span className={classes.sectionCount}>
                        {confirmedCount} / {maxPlayers ?? '—'}
                    </span>
                </h4>
                {confirmed.length === 0 ? (
                    <p className={classes.emptyHint}>No confirmed players yet.</p>
                ) : (
                    <ul className={chipClasses.list}>
                        {confirmed.map(([playerKey, player]) => (
                            <li key={playerKey} className={classes.rosterRow}>
                                <div className={classes.rosterMain}>
                                    <TournamentPlayerChip
                                        asListItem={false}
                                        player={player}
                                        canKick={Boolean(kickOptions?.canKick)}
                                        onKick={
                                            kickOptions?.onKick
                                                ? () => kickOptions.onKick(playerKey, player.name)
                                                : undefined
                                        }
                                        kicking={kickOptions?.kickingPlayerKey === playerKey}
                                    />
                                    {isBossParticipant(player) ? (
                                        <BountyBossBadge label={getBossBountyLabel(player)} />
                                    ) : null}
                                    {renderDoublesMeta(player)}
                                </div>
                                {renderBountyBossControls(playerKey, player)}
                                {renderHostActions(playerKey, player, { mode: 'confirmed' })}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className={classes.section}>
                <div className={classes.sectionHeadingRow}>
                    <h4 className={classes.sectionTitle}>
                        Waitlist / Pending Confirmation{' '}
                        <span className={classes.sectionCount}>{pendingCount} waiting</span>
                    </h4>
                    {canManage && pendingCount > 0 ? (
                        <button
                            type="button"
                            className={classes.clearBtn}
                            disabled={rosterActionKey === `${rosterManagement?.actionKeyPrefix || ''}:clear`}
                            onClick={() => rosterManagement?.onClearUnconfirmed?.()}
                        >
                            {rosterActionKey === `${rosterManagement?.actionKeyPrefix || ''}:clear`
                                ? 'Clearing…'
                                : 'Clear Unconfirmed'}
                        </button>
                    ) : null}
                </div>
                {pending.length === 0 ? (
                    <p className={classes.emptyHint}>No players on the waitlist.</p>
                ) : (
                    <ul className={chipClasses.list}>
                        {pending.map(([playerKey, player]) => (
                            <li key={playerKey} className={classes.rosterRow}>
                                <div className={classes.rosterMain}>
                                    <TournamentPlayerChip asListItem={false} player={player} />
                                    {isBossParticipant(player) ? (
                                        <BountyBossBadge label={getBossBountyLabel(player)} />
                                    ) : null}
                                    {renderDoublesMeta(player)}
                                </div>
                                {renderBountyBossControls(playerKey, player)}
                                {renderHostActions(playerKey, player, { mode: 'pending' })}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {matcherinoUrl ? (
                <MatcherinoEventDetailsCard matcherinoUrl={matcherinoUrl} compact defaultOpen={false} />
            ) : null}
        </div>
    );
};

export default TournamentRosterList;
