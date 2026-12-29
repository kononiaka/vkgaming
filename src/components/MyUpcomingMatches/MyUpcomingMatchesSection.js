import { useMemo, useState } from 'react';
import { useLocale } from '../../i18n/locale-context';
import { splitMyMatchesByTab } from '../../utils/myUpcomingMatches';
import { getFirebaseUid } from '../../api/authFetch';
import PlayerMatchCard from './PlayerMatchCard';
import MatchAnnouncementCard from '../MatchAnnouncement/MatchAnnouncementCard';
import { getCastleImage } from '../../utils/castleImages';
import { getTournamentMatchLink } from '../../utils/tournamentBracketNavigation';
import classes from './MyUpcomingMatchesSection.module.css';

const TAB_KEYS = ['upcoming', 'pending', 'finished'];

const MyUpcomingMatchesSection = ({
    matches = [],
    finishedMatches = [],
    title,
    className = '',
    variant = 'compact',
    tournamentsById = {},
    onRefresh,
    enableTabs = false,
    currentUid = null,
    embedded = false,
    titleClassName = '',
    listClassName = ''
}) => {
    const { t } = useLocale();
    const [activeTab, setActiveTab] = useState('upcoming');
    const resolvedUid = currentUid || getFirebaseUid();

    const tabbedLists = useMemo(() => {
        const { upcoming, pending } = splitMyMatchesByTab(matches, resolvedUid);
        return {
            upcoming,
            pending,
            finished: finishedMatches
        };
    }, [matches, finishedMatches, resolvedUid]);

    const resolvedTitle = title || t('myMatches.section.title');
    const usePlayerCards = variant === 'player';

    const visibleMatches = enableTabs ? tabbedLists[activeTab] || [] : matches;

    if (!matches.length && !finishedMatches.length) {
        return null;
    }

    if (!enableTabs && !matches.length) {
        return null;
    }

    const TitleTag = embedded ? 'h3' : 'h2';
    const resolvedTitleClass = titleClassName || classes.title;
    const resolvedListClass = listClassName || classes.list;

    return (
        <section className={`${classes.section} ${embedded ? classes.embedded : ''} ${className}`.trim()}>
            {embedded ? (
                <TitleTag className={resolvedTitleClass}>{resolvedTitle}</TitleTag>
            ) : (
                <div className={classes.headerRow}>
                    <TitleTag className={resolvedTitleClass}>{resolvedTitle}</TitleTag>
                </div>
            )}

            {enableTabs ? (
                <div className={classes.tabs} role="tablist" aria-label={resolvedTitle}>
                    {TAB_KEYS.map((tab) => {
                        const count = tabbedLists[tab]?.length || 0;
                        if (tab === 'finished' && count === 0 && activeTab !== tab) {
                            return null;
                        }
                        return (
                            <button
                                key={tab}
                                type="button"
                                role="tab"
                                aria-selected={activeTab === tab}
                                className={`${classes.tab} ${activeTab === tab ? classes.tabActive : ''}`}
                                onClick={() => setActiveTab(tab)}
                            >
                                {t(`myMatches.tabs.${tab}`)}
                                {count > 0 ? <span className={classes.tabCount}>{count}</span> : null}
                            </button>
                        );
                    })}
                </div>
            ) : null}

            {!visibleMatches.length ? (
                <p className={classes.empty}>{t(`myMatches.empty.${activeTab}`)}</p>
            ) : (
                <div className={resolvedListClass}>
                    {visibleMatches.map((match, index) =>
                        usePlayerCards ? (
                            <PlayerMatchCard
                                key={`${match.tournamentId}-${match.stageIndex}-${match.pairIndex}-${index}`}
                                match={match}
                                tournamentsById={tournamentsById}
                                onScheduleUpdated={onRefresh}
                                showScheduleActions={activeTab !== 'finished'}
                            />
                        ) : (
                            <MatchAnnouncementCard
                                key={`${match.tournamentId}-${match.stageIndex}-${match.pairIndex}-${index}`}
                                to={getTournamentMatchLink(match)}
                                team1={match.team1}
                                team2={match.team2}
                                team1Avatar={match.team1Avatar}
                                team2Avatar={match.team2Avatar}
                                team1CountryCode={match.team1CountryCode}
                                team2CountryCode={match.team2CountryCode}
                                score1={match.score1}
                                score2={match.score2}
                                tournamentName={match.tournamentName}
                                tournamentType={match.tournamentType}
                                stageLabel={match.stageLabel}
                                tournamentDate={match.tournamentDate}
                                variant={match.variant || 'upcoming'}
                                statusLabel={match.statusLabel || 'Upcoming'}
                                type={match.type}
                                castle1Image={getCastleImage(match.castle1)}
                                castle2Image={getCastleImage(match.castle2)}
                                gameNumber={match.gameNumber}
                                team1Stars={match.team1Stars}
                                team2Stars={match.team2Stars}
                                team1TwitchLogin={match.team1TwitchLogin}
                                team2TwitchLogin={match.team2TwitchLogin}
                                compact
                            />
                        )
                    )}
                </div>
            )}
        </section>
    );
};

export default MyUpcomingMatchesSection;