import { useContext, useState } from 'react';
import Modal from '../Modal/Modal';
import AuthContext from '../../store/auth-context';

import classes from './modalDonate.module.css';

const BMC_URL = process.env.REACT_APP_BMC_URL || 'https://buymeacoffee.com/konoplay';
const DONATION_ALERTS_URL = 'https://www.donationalerts.com/r/konoplay';
const MONOBANK_URL = 'https://send.monobank.ua/jar/834ApdUfdC';

const ModalDonate = (props) => {
    const authCtx = useContext(AuthContext);
    const [loginPrompt, setLoginPrompt] = useState(false);

    const requireLogin = (event) => {
        if (!authCtx.isLogged) {
            event.preventDefault();
            setLoginPrompt(true);
        }
    };

    return (
        <Modal onClick={props.onClose} donate={props.donate}>
            <div className={classes.donate_block}>
                <p>
                    <b>Support the creator</b>
                </p>
                <p>
                    Tips via Donation Alerts or Buy Me a Coffee are personal support for konoplay — they do not fund
                    tournament prize pools.
                </p>
            </div>

            <div className={classes.nicknameInstruction}>
                <p>
                    Log in and use your supporter name from Profile when tipping so we can credit your account on the
                    leaderboard.
                </p>
                {authCtx.isLogged && authCtx.userNickName && (
                    <p className={classes.yourNickname}>
                        Your account: <strong>{authCtx.userNickName}</strong>
                    </p>
                )}
                {!authCtx.isLogged && (
                    <p className={classes.loginPromptInline}>Log in first to link tips to your account.</p>
                )}
            </div>

            <p className={classes.donate_title}>via Donation Alerts</p>
            <p className={classes.customNote}>
                Personal creator tips — use your supporter name from Profile as the donor name.
            </p>
            <div className={classes.donate_logo_block}>
                <a
                    href={DONATION_ALERTS_URL}
                    target="_blank"
                    rel="noreferrer"
                    onClick={requireLogin}
                >
                    Open Donation Alerts →
                </a>
            </div>

            <p className={classes.donate_title}>via Buy Me a Coffee</p>
            <p className={classes.customNote}>
                International creator tips — use the same supporter name from Profile.
            </p>
            <div className={classes.donate_logo_block}>
                <a href={BMC_URL} target="_blank" rel="noreferrer" onClick={requireLogin}>
                    Open Buy Me a Coffee →
                </a>
            </div>

            <p className={classes.donate_title}>Other</p>
            <div className={classes.donate_logo_block}>
                <a href={MONOBANK_URL} target="_blank" rel="noreferrer">
                    Donate via MonoBank
                </a>
            </div>

            {loginPrompt && (
                <div className={classes.loginPromptBanner}>
                    <span>Please log in first to link tips to your account.</span>
                    <button className={classes.loginPromptClose} onClick={() => setLoginPrompt(false)}>
                        ✕
                    </button>
                </div>
            )}
        </Modal>
    );
};

export default ModalDonate;