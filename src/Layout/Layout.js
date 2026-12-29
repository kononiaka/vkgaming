import React, { Fragment, useCallback, useContext, useMemo, useState } from 'react';
import HostPlanModal from '../components/billing/HostPlanModal';
import { HostPlanModalContext } from '../context/host-plan-modal-context';
import { Link } from 'react-router-dom';

import ModalAddGame from '../UI/modalAddGame/modalAddGame';
import ModalAddTournament from '../UI/modalAddTournament/ModalAddTournament';
import Notification from '../components/Notification/Notification';
import DonatorsBar from '../components/DonatorsBar/DonatorsBar';
import AuthContext from '../store/auth-context';
import AddGameContext from '../store/add-game-context';
import AddTournamentContext from '../store/add-tournament-context';
import classes from './Layout.module.css';
import MainHeader from './MainHeader';

const Layout = (props) => {
    const [showAddGame, showSetAddGame] = useState(false);
    const [showAddTournament, showSetAddTournament] = useState(false);
    const [hostPlanModalState, setHostPlanModalState] = useState({ open: false, highlightTier: null });

    const authCtx = useContext(AuthContext);
    const isAddTournamentDisabled = !authCtx.userNickName;

    const handleModalClose = () => {
        showSetAddGame(false);
        showSetAddTournament(false);
    };

    const handleAddGame = () => {
        showSetAddGame(true);
    };

    const handleAddTournament = useCallback(() => {
        if (!authCtx.userNickName) {
            authCtx.setNotificationShown(true, 'Log in to create a tournament.', 'warning', 4);
            return;
        }
        showSetAddTournament(true);
    }, [authCtx]);

    const openHostPlanModal = useCallback((options) => {
        setHostPlanModalState({
            open: true,
            highlightTier: options?.requiredTier || null
        });
    }, []);

    const handleCloseHostPlanModal = useCallback(() => {
        setHostPlanModalState({ open: false, highlightTier: null });
    }, []);

    const handleOpenHostUpgradeModal = useCallback(
        (options) => {
            openHostPlanModal(options);
        },
        [openHostPlanModal]
    );

    const hostPlanModalContextValue = useMemo(() => ({ openHostPlanModal }), [openHostPlanModal]);

    const addTournamentHint = authCtx.isAdmin ? 'Create a new tournament (admin)' : 'Create a tournament';

    const addTournamentValue = useMemo(
        () => ({
            openAddTournament: handleAddTournament,
            isAddTournamentDisabled,
            addTournamentHint
        }),
        [addTournamentHint, handleAddTournament, isAddTournamentDisabled]
    );

    const addGameValue = {
        openAddGame: handleAddGame
    };

    return (
        <AddGameContext.Provider value={addGameValue}>
            <AddTournamentContext.Provider value={addTournamentValue}>
                <HostPlanModalContext.Provider value={hostPlanModalContextValue}>
                    <Fragment>
                        <div className={classes.siteChrome}>
                            <MainHeader />
                            <DonatorsBar />
                        </div>
                        <div className={`scene-page ${classes.pageShell}`}>
                            <main className={classes.mainContent}>{props.children}</main>
                            <footer className={classes.siteFooter}>
                            <span className={classes.footerLine}>
                                Konoplay does not process payments or hold prize funds — cups use external Matcherino
                                bounties; optional creator tips use <Link to="/support">Support</Link> links (Buy Me a
                                Coffee &amp; Donation Alerts).
                            </span>
                            <span className={classes.footerLine}>
                                <Link to="/terms">Terms</Link>
                                {' · '}
                                <Link to="/privacy">Privacy</Link>
                                {' · '}
                                <Link to="/help">Help</Link>
                                {' · '}
                                <a href="mailto:kononiaka.vladimir@gmail.com">Organizer</a>
                                {' · '}
                                Site by{' '}
                                <a
                                    href="https://www.facebook.com/groups/grafwebstudio"
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    Graf Studio
                                </a>
                            </span>
                            </footer>
                        </div>

                        {showAddGame && <ModalAddGame onClose={handleModalClose} addGame />}
                        {showAddTournament && (
                            <ModalAddTournament
                                onClose={handleModalClose}
                                addTournament
                                onOpenUpgradeModal={handleOpenHostUpgradeModal}
                            />
                        )}

                        {hostPlanModalState.open ? (
                            <HostPlanModal
                                onClose={handleCloseHostPlanModal}
                                highlightTier={hostPlanModalState.highlightTier}
                            />
                        ) : null}

                        <Notification />
                    </Fragment>
                </HostPlanModalContext.Provider>
            </AddTournamentContext.Provider>
        </AddGameContext.Provider>
    );
};

export default Layout;
