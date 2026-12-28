import React from 'react';

import { Navigate, Route, Routes } from 'react-router-dom';

import Layout from './Layout/Layout';

import { useContext } from 'react';
import Heroes3Games from './components/Games/Heroes3/Heroes3';
import Heroes3Stats from './components/Games/Heroes3/Stats/Heroes3Stats';
import Leaderboard from './components/Leaderboard/Leaderboard';
import Players from './components/Players/Players';
import PlayersList from './components/Players/PlayersList';
import UserProfile from './components/Profile/UserProfile';
import TournamentList from './components/tournaments/homm3/Tournaments';
import TwitchCallback from './components/Auth/TwitchCallback';
import YouTubeCallback from './components/Auth/YouTubeCallback';
import AuthPage from './pages/AuthPage';
import GazettePage from './pages/GazettePage';
import HomePage from './pages/HomePage';
import NotFound from './pages/NotFound';
import SupportPage from './pages/SupportPage';
import HelpPage from './pages/HelpPage';
import ReportBugPage from './pages/ReportBugPage';
import PilotBugReportsAdminPage from './pages/PilotBugReportsAdminPage';
import RulesPage from './pages/RulesPage';
import TermsPage from './pages/TermsPage';
import PrivacyPage from './pages/PrivacyPage';
import LiveArenaPage from './pages/LiveArenaPage';
import MatchCenterPage from './pages/MatchCenterPage';
import AuthContext from './store/auth-context';
import { shouldHandleTwitchOAuth, shouldHandleYouTubeOAuth } from './utils/appBasePath';

import classes from './App.module.css';

function App() {
    const authCtx = useContext(AuthContext);
    const isTwitchCallback = shouldHandleTwitchOAuth();
    const isYouTubeCallback = shouldHandleYouTubeOAuth();

    if (isTwitchCallback) {
        return <TwitchCallback />;
    }

    if (isYouTubeCallback) {
        return <YouTubeCallback />;
    }

    return (
        <div className={classes.main}>
            <Layout>
                <Routes>
                    <Route path="/games/homm3" element={<Heroes3Games />} />
                    <Route path="/tournaments/homm3" element={<TournamentList />} />
                    <Route path="/tournaments/homm3/:tournamentId" element={<TournamentList />} />
                    <Route path="/videos" element={<Navigate to="/tournaments/homm3" replace />} />
                    <Route path="/games/homm3/statistics" element={<Heroes3Stats />} />
                    <Route path="/leaderboard" element={<Leaderboard />} />
                    <Route path="/support" element={<SupportPage />} />
                    <Route path="/help" element={<HelpPage />} />
                    <Route path="/report-bug" element={<ReportBugPage />} />
                    <Route
                        path="/admin/pilot-bug-reports"
                        element={authCtx.isAdmin ? <PilotBugReportsAdminPage /> : <Navigate to="/" replace />}
                    />
                    <Route path="/rules" element={<RulesPage />} />
                    <Route path="/terms" element={<TermsPage />} />
                    <Route path="/privacy" element={<PrivacyPage />} />
                    <Route path="/players" element={<PlayersList />} />
                    <Route path="/players/:id" element={<Players />} />
                    <Route path="/" element={<HomePage />} />
                    <Route path="/gazette" element={<GazettePage />} />
                    <Route path="/gazette/:issueId" element={<GazettePage />} />
                    <Route path="/live/match/:tournamentId/:stageIndex/:pairIndex" element={<MatchCenterPage />} />
                    <Route path="/live" element={<LiveArenaPage />} />
                    <Route path="/auth/twitch/callback" element={<TwitchCallback />} />
                    <Route path="/auth/youtube/callback" element={<YouTubeCallback />} />
                    <Route
                        path="/auth"
                        element={authCtx.isLogged ? <Navigate to="/profile" replace /> : <AuthPage />}
                    />
                    <Route path="/profile" element={authCtx.isLogged ? <UserProfile /> : <Navigate to="/auth" />} />
                    <Route path="*" element={<NotFound />} />
                </Routes>
            </Layout>
        </div>
    );
}

export default App;
