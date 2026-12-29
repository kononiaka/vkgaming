import React, { useContext, useEffect, useState } from 'react';

import CartButton from '../UI/LoginBtn/CartButton';

import { Link, useLocation } from 'react-router-dom';

import AuthContext from '../store/auth-context';

import logoWordmark from '../image/konoplay-logo-new-invert.png';
import logoCrest from '../image/konoplay-crest.png';

import AdminDemoViewToggle from '../components/AdminDemoViewToggle/AdminDemoViewToggle';
import LanguageToggle from '../components/Locale/LanguageToggle';
import { useLocale } from '../i18n/locale-context';
import classes from './MainHeader.module.css';

const pathMatches = (pathname, prefixes) =>
    prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

const MainHeader = () => {
    const authCtx = useContext(AuthContext);
    const { t } = useLocale();
    const location = useLocation();
    const [menuOpen, setMenuOpen] = useState(false);
    const path = location.pathname;

    useEffect(() => {
        setMenuOpen(false);
    }, [location.pathname]);

    useEffect(() => {
        document.body.style.overflow = menuOpen ? 'hidden' : '';
        return () => {
            document.body.style.overflow = '';
        };
    }, [menuOpen]);

    const closeMenu = () => setMenuOpen(false);
    const toggleMenu = () => setMenuOpen((open) => !open);

    const navClass = (prefixes) =>
        `${classes['navLink-link']}${pathMatches(path, prefixes) ? ` ${classes.navLinkActive}` : ''}`;

    return (
        <header className={classes.header}>
            <Link to="/" onClick={closeMenu} className={classes.logoLink} aria-label="Konoplay home">
                <img src={logoCrest} alt="" className={classes.logoCrest} />
                <span className={classes.logoCopy}>
                    <img src={logoWordmark} alt="Konoplay" className={classes.logoWordmark} />
                    <span className={classes['logo-credo']}>{t('nav.credo')}</span>
                </span>
            </Link>

            <button
                type="button"
                className={`${classes.menuToggle} ${menuOpen ? classes.menuToggleOpen : ''}`}
                onClick={toggleMenu}
                aria-expanded={menuOpen}
                aria-controls="main-navigation"
                aria-label={menuOpen ? t('nav.menuClose') : t('nav.menuOpen')}
            >
                <span className={classes.menuToggleBar} />
                <span className={classes.menuToggleBar} />
                <span className={classes.menuToggleBar} />
            </button>

            {menuOpen && (
                <button type="button" className={classes.menuBackdrop} onClick={closeMenu} aria-label="Close menu" />
            )}

            <nav id="main-navigation" className={`${classes.nav} ${menuOpen ? classes.navOpen : ''}`}>
                <ul className={classes.navLink}>
                    <li className={classes['navLink-item']}>
                        <Link
                            to="/tournaments/homm3"
                            className={navClass(['/tournaments', '/games'])}
                            onClick={closeMenu}
                            aria-current={pathMatches(path, ['/tournaments', '/games']) ? 'page' : undefined}
                        >
                            {t('nav.tournaments')}
                        </Link>
                        <div className={classes['navLink-dropdown']}>
                            <Link
                                to="/tournaments/homm3"
                                className={classes['navLink-dropdown-item']}
                                onClick={closeMenu}
                            >
                                {t('nav.homm3')}
                            </Link>
                            <Link to="/games/homm3" className={classes['navLink-dropdown-item']} onClick={closeMenu}>
                                {t('nav.matchLog')}
                            </Link>
                            <Link
                                to="/games/homm3/statistics"
                                className={classes['navLink-dropdown-item']}
                                onClick={closeMenu}
                            >
                                {t('nav.statistics')}
                            </Link>
                        </div>
                    </li>

                    <li className={classes['navLink-item']}>
                        <Link
                            to="/live"
                            className={navClass(['/live'])}
                            onClick={closeMenu}
                            aria-current={pathMatches(path, ['/live']) ? 'page' : undefined}
                        >
                            {t('nav.liveArena')}
                        </Link>
                    </li>

                    <li className={classes['navLink-item']}>
                        <Link
                            to="/gazette"
                            className={navClass(['/gazette'])}
                            onClick={closeMenu}
                            aria-current={pathMatches(path, ['/gazette']) ? 'page' : undefined}
                        >
                            {t('nav.gazette')}
                        </Link>
                    </li>

                    <li className={classes['navLink-item']}>
                        <Link
                            to="/leaderboard"
                            className={navClass(['/leaderboard'])}
                            onClick={closeMenu}
                            aria-current={pathMatches(path, ['/leaderboard']) ? 'page' : undefined}
                        >
                            {t('nav.leaderboard')}
                        </Link>
                    </li>

                    <li className={classes['navLink-item']}>
                        <Link
                            to="/players"
                            className={navClass(['/players'])}
                            onClick={closeMenu}
                            aria-current={pathMatches(path, ['/players']) ? 'page' : undefined}
                        >
                            {t('nav.players')}
                        </Link>
                    </li>

                    <li className={classes['navLink-item']}>
                        <Link
                            to="/rules"
                            className={navClass(['/rules'])}
                            onClick={closeMenu}
                            aria-current={pathMatches(path, ['/rules']) ? 'page' : undefined}
                        >
                            {t('nav.rules')}
                        </Link>
                    </li>

                    <li className={classes['navLink-item']}>
                        <Link
                            to="/support"
                            className={navClass(['/support'])}
                            onClick={closeMenu}
                            title="Personal creator tips (Buy Me a Coffee & Donation Alerts) — not tournament prize pools"
                            aria-current={pathMatches(path, ['/support']) ? 'page' : undefined}
                        >
                            {t('nav.support')}
                        </Link>
                    </li>

                    <li className={classes['navLink-item']}>
                        <Link
                            to="/help"
                            className={navClass(['/help'])}
                            onClick={closeMenu}
                            aria-current={pathMatches(path, ['/help']) ? 'page' : undefined}
                        >
                            {t('nav.help')}
                        </Link>
                    </li>

                    <li className={classes['navLink-item-btn']}>
                        <LanguageToggle className={classes.langToggle} />
                        <AdminDemoViewToggle />
                        {authCtx.isLogged && authCtx.userNickName && (
                            <div className={classes['navLink-nickname']}>
                                <span className={classes.nicknameText}>{authCtx.userNickName}</span>
                            </div>
                        )}
                        <div className={classes['navLink-link']}>
                            <CartButton />
                        </div>
                    </li>
                </ul>
            </nav>
        </header>
    );
};

export default MainHeader;
