import { FIREBASE_DATABASE_URL } from '../../../config/firebase';
import { useContext, useEffect, useMemo, useState } from 'react';
import { useIncludeDemoContent } from '../../../context/demo-view-mode-context';
import { isDemoMatchRecord } from '../../../utils/tournamentDemo';

import AuthContext from '../../../store/auth-context';
import { useAddGame } from '../../../store/add-game-context';
import MatchLogDetailsModal from './MatchLogDetailsModal';
import MatchLogRow from './MatchLogRow';
import {
    collectMatchLogCastleNames,
    collectMatchLogTemplateStrings,
    findBracketMatchForGame,
    matchLogIncludesCastle,
    matchLogIncludesTemplate,
    normalizeMatchLogGame
} from '../../../utils/matchLogDetails';
import { CASTLE_CANONICAL } from '../../../utils/tournamentMetaStats';
import { useLocale } from '../../../i18n/locale-context';
import { formatCastleDisplayName } from '../../../utils/castleDisplayName';
import classes from './Heroes3.module.css';

const LINK_PLACEHOLDER = '\u2063';

const insertLink = (text, linkEl) => {
    const parts = text.split(LINK_PLACEHOLDER);
    if (parts.length < 2) {
        return text;
    }
    return (
        <>
            {parts[0]}
            {linkEl}
            {parts[1]}
        </>
    );
};

const Heroes3Games = () => {
    const { locale, t } = useLocale();
    const includeDemo = useIncludeDemoContent();
    const authCtx = useContext(AuthContext);
    const { openAddGame } = useAddGame();
    let [games, setGames] = useState([]);
    const [tournamentsData, setTournamentsData] = useState({});
    const [usersData, setUsersData] = useState({});
    const [selectedGame, setSelectedGame] = useState(null);
    const [sortBy, setSortBy] = useState('date-desc');
    const [searchPlayer, setSearchPlayer] = useState('');
    const [searchTournament, setSearchTournament] = useState('');
    const [filterCastle, setFilterCastle] = useState('');
    const [filterTemplate, setFilterTemplate] = useState('');
    const [tournamentSuggestions, setTournamentSuggestions] = useState([]);
    const [templateSuggestions, setTemplateSuggestions] = useState([]);
    const [activeTournamentIndex, setActiveTournamentIndex] = useState(-1);
    const [activeTemplateIndex, setActiveTemplateIndex] = useState(-1);
    const [isLoaded, setIsLoaded] = useState(false);

    useEffect(() => {
        const fetchGamesList = async () => {
            try {
                const [gamesResponse, tournamentsResponse, usersResponse] = await Promise.all([
                    fetch(`${FIREBASE_DATABASE_URL}/games/heroes3.json`),
                    fetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3.json`),
                    fetch(`${FIREBASE_DATABASE_URL}/users.json`)
                ]);

                const data = gamesResponse.ok ? await gamesResponse.json() : null;
                const tournaments = tournamentsResponse.ok ? await tournamentsResponse.json() : {};
                const users = usersResponse.ok ? await usersResponse.json() : {};

                setTournamentsData(tournaments || {});
                setUsersData(users || {});

                if (data) {
                    const mappedGames = Object.entries(data).map(([id, game]) => normalizeMatchLogGame(game, id));
                    setGames(mappedGames);
                } else {
                    setGames([]);
                }
            } catch (error) {
                console.error(error);
            } finally {
                setIsLoaded(true);
            }
        };

        fetchGamesList();
    }, []);

    const tournamentGames = useMemo(
        () =>
            games.filter((game) => {
                if (typeof game.tournamentName !== 'string' || game.tournamentName.trim() === '') {
                    return false;
                }
                return includeDemo || !isDemoMatchRecord(game, tournamentsData);
            }),
        [games, includeDemo, tournamentsData]
    );

    const uniqueTournamentNames = useMemo(() => {
        const names = tournamentGames.map((game) => game.tournamentName.trim());
        return [...new Set(names)].sort((a, b) => a.localeCompare(b));
    }, [tournamentGames]);

    const uniqueTemplateNames = useMemo(() => {
        const values = new Set();
        tournamentGames.forEach((game) => {
            collectMatchLogTemplateStrings(game).forEach((value) => values.add(value));
        });
        return [...values].sort((a, b) => a.localeCompare(b));
    }, [tournamentGames]);

    const updateTournamentSuggestions = (value) => {
        const query = value.trim().toLowerCase();
        const matches = query
            ? uniqueTournamentNames.filter((name) => name.toLowerCase().includes(query))
            : uniqueTournamentNames;
        setTournamentSuggestions(matches.slice(0, 12));
        setActiveTournamentIndex(-1);
    };

    const updateTemplateSuggestions = (value) => {
        const query = value.trim().toLowerCase();
        const matches = query
            ? uniqueTemplateNames.filter((name) => name.toLowerCase().includes(query))
            : uniqueTemplateNames;
        setTemplateSuggestions(matches.slice(0, 12));
        setActiveTemplateIndex(-1);
    };

    const handleTournamentChange = (value) => {
        setSearchTournament(value);
        updateTournamentSuggestions(value);
    };

    const selectTournament = (name) => {
        setSearchTournament(name);
        setTournamentSuggestions([]);
        setActiveTournamentIndex(-1);
    };

    const handleTemplateChange = (value) => {
        setFilterTemplate(value);
        updateTemplateSuggestions(value);
    };

    const selectTemplate = (name) => {
        setFilterTemplate(name);
        setTemplateSuggestions([]);
        setActiveTemplateIndex(-1);
    };

    const filteredGames = tournamentGames.filter((game) => {
        const tournamentQuery = searchTournament.trim().toLowerCase();
        if (tournamentQuery && !game.tournamentName.toLowerCase().includes(tournamentQuery)) {
            return false;
        }

        const playerQuery = searchPlayer.trim().toLowerCase();
        if (
            playerQuery &&
            !(game.opponent1 || '').toLowerCase().includes(playerQuery) &&
            !(game.opponent2 || '').toLowerCase().includes(playerQuery)
        ) {
            return false;
        }

        if (!matchLogIncludesCastle(game, filterCastle)) {
            return false;
        }

        if (!matchLogIncludesTemplate(game, filterTemplate)) {
            return false;
        }

        return true;
    });

    const sortedGames = [...filteredGames].sort((a, b) => {
        if (sortBy === 'date-desc') {
            return new Date(b.date) - new Date(a.date);
        } else if (sortBy === 'date-asc') {
            return new Date(a.date) - new Date(b.date);
        }
        return 0;
    });

    const selectedBracketContext = useMemo(
        () => (selectedGame ? findBracketMatchForGame(tournamentsData, selectedGame) : null),
        [selectedGame, tournamentsData]
    );

    const castleOptions = useMemo(() => {
        const fromData = new Set();
        tournamentGames.forEach((game) => {
            collectMatchLogCastleNames(game).forEach((name) => fromData.add(name));
        });
        return [...new Set([...CASTLE_CANONICAL, ...fromData])].sort((a, b) => a.localeCompare(b));
    }, [tournamentGames]);

    const hotaMetaLink = (
        <a href="https://hotameta.com/" target="_blank" rel="noopener noreferrer">
            {t('matchLog.hotaMeta')}
        </a>
    );

    return (
        <div className={`${classes.gamesContainer} data-page`}>
            <div className={classes.pageHeader}>
                <div>
                    <h2 className={classes.pageTitle}>{t('matchLog.title')}</h2>
                    <p className={classes.pageSubtitle}>
                        {insertLink(t('matchLog.subtitle', { link: LINK_PLACEHOLDER }), hotaMetaLink)}
                    </p>
                </div>
                {authCtx.isAdmin && (
                    <button
                        type="button"
                        className={classes.addGameBtn}
                        onClick={openAddGame}
                        title={t('matchLog.addGameTitle')}
                    >
                        {t('matchLog.addGame')}
                    </button>
                )}
            </div>
            {!isLoaded ? (
                <p className={classes.loading}>{t('matchLog.loading')}</p>
            ) : tournamentGames.length === 0 ? (
                <p className={classes.loading}>{t('matchLog.empty')}</p>
            ) : (
                <>
                    <div className={classes.controls}>
                        <div className={classes.searchBox}>
                            <label className={classes.controlLabel} htmlFor="games-search-tournament">
                                {t('matchLog.tournamentName')}
                            </label>
                            <div className={classes.combobox}>
                                <input
                                    id="games-search-tournament"
                                    type="text"
                                    className={classes.searchInput}
                                    placeholder={t('matchLog.filterPlaceholder')}
                                    value={searchTournament}
                                    onChange={(e) => handleTournamentChange(e.target.value)}
                                    onFocus={() => updateTournamentSuggestions(searchTournament)}
                                    onBlur={() => {
                                        setTimeout(() => setTournamentSuggestions([]), 150);
                                    }}
                                    onKeyDown={(e) => {
                                        if (!tournamentSuggestions.length) {
                                            return;
                                        }
                                        if (e.key === 'ArrowDown') {
                                            e.preventDefault();
                                            setActiveTournamentIndex((prev) =>
                                                prev < tournamentSuggestions.length - 1 ? prev + 1 : 0
                                            );
                                        } else if (e.key === 'ArrowUp') {
                                            e.preventDefault();
                                            setActiveTournamentIndex((prev) =>
                                                prev > 0 ? prev - 1 : tournamentSuggestions.length - 1
                                            );
                                        } else if (e.key === 'Enter' && activeTournamentIndex >= 0) {
                                            e.preventDefault();
                                            selectTournament(tournamentSuggestions[activeTournamentIndex]);
                                        } else if (e.key === 'Escape') {
                                            setTournamentSuggestions([]);
                                            setActiveTournamentIndex(-1);
                                        }
                                    }}
                                    autoComplete="off"
                                />
                                {tournamentSuggestions.length > 0 && (
                                    <ul className={classes.suggestionsList} role="listbox">
                                        {tournamentSuggestions.map((name, index) => (
                                            <li
                                                key={name}
                                                role="option"
                                                aria-selected={index === activeTournamentIndex}
                                            >
                                                <button
                                                    type="button"
                                                    className={`${classes.suggestionItem} ${
                                                        index === activeTournamentIndex ? classes.suggestionActive : ''
                                                    }`}
                                                    onMouseDown={(e) => {
                                                        e.preventDefault();
                                                        selectTournament(name);
                                                    }}
                                                    onMouseEnter={() => setActiveTournamentIndex(index)}
                                                >
                                                    {name}
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </div>
                        <div className={classes.searchBox}>
                            <label className={classes.controlLabel} htmlFor="games-search-player">
                                {t('matchLog.searchPlayer')}
                            </label>
                            <input
                                id="games-search-player"
                                type="text"
                                className={classes.searchInput}
                                placeholder={t('matchLog.playerPlaceholder')}
                                value={searchPlayer}
                                onChange={(e) => setSearchPlayer(e.target.value)}
                            />
                        </div>
                        <div className={classes.sortBox}>
                            <label className={classes.controlLabel} htmlFor="games-filter-castle">
                                {t('matchLog.faction')}
                            </label>
                            <select
                                id="games-filter-castle"
                                className={classes.sortSelect}
                                value={filterCastle}
                                onChange={(e) => setFilterCastle(e.target.value)}
                            >
                                <option value="">{t('matchLog.allFactions')}</option>
                                {castleOptions.map((name) => (
                                    <option key={name} value={name}>
                                        {formatCastleDisplayName(name, locale)}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className={classes.searchBox}>
                            <label className={classes.controlLabel} htmlFor="games-filter-template">
                                {t('matchLog.template')}
                            </label>
                            <div className={classes.combobox}>
                                <input
                                    id="games-filter-template"
                                    type="text"
                                    className={classes.searchInput}
                                    placeholder={t('matchLog.templatePlaceholder')}
                                    value={filterTemplate}
                                    onChange={(e) => handleTemplateChange(e.target.value)}
                                    onFocus={() => updateTemplateSuggestions(filterTemplate)}
                                    onBlur={() => {
                                        setTimeout(() => setTemplateSuggestions([]), 150);
                                    }}
                                    onKeyDown={(e) => {
                                        if (!templateSuggestions.length) {
                                            return;
                                        }
                                        if (e.key === 'ArrowDown') {
                                            e.preventDefault();
                                            setActiveTemplateIndex((prev) =>
                                                prev < templateSuggestions.length - 1 ? prev + 1 : 0
                                            );
                                        } else if (e.key === 'ArrowUp') {
                                            e.preventDefault();
                                            setActiveTemplateIndex((prev) =>
                                                prev > 0 ? prev - 1 : templateSuggestions.length - 1
                                            );
                                        } else if (e.key === 'Enter' && activeTemplateIndex >= 0) {
                                            e.preventDefault();
                                            selectTemplate(templateSuggestions[activeTemplateIndex]);
                                        } else if (e.key === 'Escape') {
                                            setTemplateSuggestions([]);
                                            setActiveTemplateIndex(-1);
                                        }
                                    }}
                                    autoComplete="off"
                                />
                                {templateSuggestions.length > 0 && (
                                    <ul className={classes.suggestionsList} role="listbox">
                                        {templateSuggestions.map((name, index) => (
                                            <li key={name} role="option" aria-selected={index === activeTemplateIndex}>
                                                <button
                                                    type="button"
                                                    className={`${classes.suggestionItem} ${
                                                        index === activeTemplateIndex ? classes.suggestionActive : ''
                                                    }`}
                                                    onMouseDown={(e) => {
                                                        e.preventDefault();
                                                        selectTemplate(name);
                                                    }}
                                                    onMouseEnter={() => setActiveTemplateIndex(index)}
                                                >
                                                    {name}
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </div>
                        <div className={classes.sortBox}>
                            <label className={classes.controlLabel} htmlFor="games-sort">
                                {t('matchLog.sortBy')}
                            </label>
                            <select
                                id="games-sort"
                                className={classes.sortSelect}
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                            >
                                <option value="date-desc">{t('matchLog.sortNewest')}</option>
                                <option value="date-asc">{t('matchLog.sortOldest')}</option>
                            </select>
                        </div>
                    </div>
                    {sortedGames.length === 0 && <p className={classes.noResults}>{t('matchLog.noResults')}</p>}
                    <div className={classes.matchLogTable}>
                        <div className={classes.matchLogBody}>
                            {sortedGames.map((game) => (
                                <MatchLogRow key={game.id} game={game} onSelect={setSelectedGame} />
                            ))}
                        </div>
                    </div>
                    <MatchLogDetailsModal
                        game={selectedGame}
                        bracketContext={selectedBracketContext}
                        usersData={usersData}
                        onClose={() => setSelectedGame(null)}
                    />
                </>
            )}
        </div>
    );
};

export default Heroes3Games;
