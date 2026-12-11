import Modal from '../../../UI/Modal/Modal';
import MatcherinoEventDetailsCard from '../../Matcherino/MatcherinoEventDetailsCard';
import { MATCHERINO_PLAYER_PAYOUT_ACCOUNT_NOTE } from '../../Matcherino/matcherinoComplianceCopy';
import { getTournamentMatcherinoUrl } from '../../../utils/matcherino';
import { tournamentRequiresHostConfirmation, WAITLIST_PLAYER_NOTICE } from '../../../utils/tournamentParticipantStatus';
import {
    canSelfRegisterWithMinRating,
    getSelfRegistrationBlockMessage,
    getTournamentMinRating
} from '../../../utils/tournamentMinRating';
import classes from './TournamentRegistrationModal.module.css';

const TournamentRegistrationModal = ({
    tournament,
    registering = false,
    ratingEligibility = null,
    ratingLookupReady = true,
    onClose,
    onConfirm
}) => {
    if (!tournament) {
        return null;
    }

    const matcherinoUrl = getTournamentMatcherinoUrl(tournament);
    const usesWaitlist = tournamentRequiresHostConfirmation(tournament);
    const minRating = getTournamentMinRating(tournament);
    const blockMessage = getSelfRegistrationBlockMessage(ratingEligibility);
    const canConfirm =
        ratingLookupReady &&
        !registering &&
        (ratingEligibility ? canSelfRegisterWithMinRating(ratingEligibility, tournament) : true);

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

                {minRating ? (
                    <p className={classes.ratingRequirement}>
                        Minimum HotA Meta rating for this cup: <strong>{minRating}+</strong>
                    </p>
                ) : null}

                {minRating && !ratingLookupReady ? (
                    <p className={classes.ratingWarning}>Loading HotA Meta rating data…</p>
                ) : null}

                {ratingEligibility?.kind === 'eligible' ? (
                    <p className={classes.ratingMatch}>
                        Your HotA Meta rating: <strong>{Math.round(ratingEligibility.rating)}</strong>
                        {ratingEligibility.username ? ` (${ratingEligibility.username})` : ''}
                    </p>
                ) : null}

                {ratingEligibility?.kind === 'unranked' && usesWaitlist ? (
                    <p className={classes.ratingWarning}>
                        Your nickname was not found in the current HotA Meta dataset. You can join the waitlist with an{' '}
                        <strong>Unranked / Rating unverified</strong> flag so the host can confirm or decline.
                    </p>
                ) : null}

                {blockMessage ? <p className={classes.ratingBlock}>{blockMessage}</p> : null}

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
                    <button type="button" className={classes.confirmBtn} disabled={!canConfirm} onClick={onConfirm}>
                        {registering
                            ? 'Registering…'
                            : usesWaitlist
                              ? ratingEligibility?.kind === 'unranked'
                                ? 'Join waitlist (unverified)'
                                : 'Join waitlist'
                              : 'Register'}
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