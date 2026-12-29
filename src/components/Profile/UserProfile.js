import { useContext, useEffect, useState } from 'react';
import { FIREBASE_DATABASE_URL } from '../../config/firebase';
import { getFirebaseUid } from '../../api/authFetch';
import AuthContext from '../../store/auth-context';
import { useLocale } from '../../i18n/locale-context';
import AdminPanel from '../AdminPanel/AdminPanel';
import { PlayerProfileContent } from '../Players/Players';
import ProfileCommentatorRequestsSection from './ProfileCommentatorRequestsSection';
import ProfileForm from './ProfileForm';
import HostPlansEntry from './HostPlansEntry';

const UserProfile = () => {
    const authCtx = useContext(AuthContext);
    const { t } = useLocale();
    const userNickName = authCtx.userNickName || localStorage.getItem('userName') || '';
    const [playerId, setPlayerId] = useState(null);
    const [playerIdReady, setPlayerIdReady] = useState(false);
    const [avatarRefreshKey, setAvatarRefreshKey] = useState(0);

    useEffect(() => {
        let cancelled = false;

        const resolvePlayerId = async () => {
            setPlayerIdReady(false);

            const uid = getFirebaseUid();
            if (!userNickName && !uid) {
                if (!cancelled) {
                    setPlayerId(null);
                    setPlayerIdReady(true);
                }
                return;
            }

            try {
                if (uid) {
                    const byUid = await fetch(`${FIREBASE_DATABASE_URL}/users/${uid}.json`);
                    if (byUid.ok) {
                        const row = await byUid.json();
                        if (row && !cancelled) {
                            setPlayerId(uid);
                            setPlayerIdReady(true);
                            return;
                        }
                    }
                    if (!cancelled) {
                        setPlayerId(uid);
                        setPlayerIdReady(true);
                        return;
                    }
                }

                if (userNickName) {
                    const response = await fetch(`${FIREBASE_DATABASE_URL}/users.json`);
                    if (!response.ok) {
                        throw new Error('Unable to fetch user data.');
                    }
                    const data = await response.json();
                    const entry = Object.entries(data || {}).find(
                        ([, user]) => user?.enteredNickname === userNickName
                    );
                    if (!cancelled) {
                        setPlayerId(entry ? entry[0] : uid || null);
                    }
                }
            } catch (error) {
                console.error('Error resolving profile id:', error);
                if (!cancelled) {
                    setPlayerId(uid || null);
                }
            } finally {
                if (!cancelled) {
                    setPlayerIdReady(true);
                }
            }
        };

        resolvePlayerId();

        return () => {
            cancelled = true;
        };
    }, [userNickName]);

    return (
        <>
            <PlayerProfileContent
                playerId={playerId}
                playerIdReady={playerIdReady}
                title={t('players.yourProfileTitle')}
                subtitle={t('players.yourProfileSubtitle')}
                loadingMessage={t('players.loadingProfile')}
                avatarRefreshKey={avatarRefreshKey}
                upcomingMatchesTitle="My upcoming matches"
                attendedTournamentsTitle="My tournaments"
                attendedTournamentsEmptyMessage="You have not joined any tournaments yet."
                profileActionsSlot={<HostPlansEntry variant="compact" />}
                settingsSlot={
                    <>
                        <ProfileCommentatorRequestsSection userId={playerId} />
                        <ProfileForm
                            userId={playerId}
                            embedded
                            onAvatarUpdated={() => setAvatarRefreshKey((key) => key + 1)}
                        />
                    </>
                }
            />
            {authCtx.isAdmin && <AdminPanel />}
        </>
    );
};

export default UserProfile;
