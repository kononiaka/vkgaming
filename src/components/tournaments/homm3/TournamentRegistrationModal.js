import Modal from '../../../UI/Modal/Modal';
import MatcherinoEventDetailsCard from '../../Matcherino/MatcherinoEventDetailsCard';
import { MATCHERINO_PLAYER_PAYOUT_ACCOUNT_NOTE } from '../../Matcherino/matcherinoComplianceCopy';
import { getTournamentMatcherinoUrl } from '../../../utils/matcherino';
import { tournamentRequiresHostConfirmation, WAITLIST_PLAYER_NOTICE } from '../../../utils/tournamentParticipantStatus';
import classes from './TournamentRegistrationModal.module.css';

const TournamentRegistrationModal = ({ tournament, registering = false, onClose, onConfirm }) => {
    if (!tournament) {
        return null;
    }

    const matcherinoUrl = getTournamentMatcherinoUrl(tournament);
    const usesWaitlist = tournamentRequiresHostConfirmation(tournament);

    return (
        <Modal onClick={onClose}>
            <div className={classes.shell} onClick={(event) => event.stopPropagation()}>
                <header className={classes.header}>
                    <h2 className={classes.title}>Register for {tournament.name}</h2>
                    <p className={classes.lead}>
                        Tournament registration on KonoPlay is free. You are signing up with your logged-in player
                        account.
                    </p>
                </header>

                {usesWaitlist ? (
                    <p className={classes.waitlistNotice}>{WAITLIST_PLAYER_NOTICE}</p>
                ) : (
                    <p className={classes.waitlistNotice}>
                        You will be added to the tournament roster when you confirm below.
                    </p>
                )}

                <div className={classes.actions}>
                    <button type="button" className={classes.cancelBtn} disabled={registering} onClick={onClose}>
                        Cancel
                    </button>
                    <button type="button" className={classes.confirmBtn} disabled={registering} onClick={onConfirm}>
                        {registering ? 'Registering…' : usesWaitlist ? 'Join waitlist' : 'Register'}
                    </button>
                </div>

                {matcherinoUrl ? (
                    <>
                        <p className={classes.matcherinoPayoutNote}>{MATCHERINO_PLAYER_PAYOUT_ACCOUNT_NOTE}</p>
                        <MatcherinoEventDetailsCard matcherinoUrl={matcherinoUrl} tournament={tournament} compact />
                    </>
                ) : null}
            </div>
        </Modal>
    );
};

export default TournamentRegistrationModal;