import { Link } from 'react-router-dom';
import classes from './LiveAudienceEmptyState.module.css';

const COPY = {
    'gazette-home': {
        kicker: 'Konoplay Gazette',
        title: 'The presses are warming',
        body: 'When the first public cup prints a headline, the morning edition lands here. Until then, bracket news stays in the cups list.',
        action: { to: '/tournaments/homm3?status=registration', label: 'Browse open cups' }
    },
    'match-center': {
        kicker: 'Match center',
        title: 'No fixtures on the slate',
        body: 'Live maps and upcoming pairs appear once a real tournament starts. Smoke-test brackets stay in Demo view for admins only.',
        action: { to: '/tournaments/homm3?status=registration', label: 'Find a cup to join' }
    },
    'live-arena': {
        kicker: 'Live Arena',
        title: 'Arena floor is quiet',
        body: 'Streams and map calls return when a public cup goes live. Use tournaments to follow registration in the meantime.',
        action: { to: '/tournaments/homm3?status=started', label: 'View tournaments' }
    },
    leaderboard: {
        kicker: 'Rankings desk',
        title: 'Leaderboard awaits its first season',
        body: 'Ranked Konoplay and HotA results from real cups will populate this table. Demo brackets do not count toward public ratings.',
        action: { to: '/tournaments/homm3', label: 'Tournament hub' }
    },
    'prize-pool': {
        kicker: 'Prize desk',
        title: 'No live prize pools',
        body: 'When a public cup links Matcherino or opens registration, crowdfunded totals surface here — never from staging smoke events.',
        action: { to: '/support', label: 'Support the project' }
    }
};

const LiveAudienceEmptyState = ({ variant = 'match-center', className = '' }) => {
    const copy = COPY[variant] || COPY['match-center'];

    return (
        <div className={`${classes.frame} ${className}`.trim()} role="status">
            <article className={classes.paper}>
                <p className={classes.kicker}>{copy.kicker}</p>
                <h3 className={classes.title}>{copy.title}</h3>
                <p className={classes.body}>{copy.body}</p>
                {copy.action ? (
                    <Link to={copy.action.to} className={classes.action}>
                        {copy.action.label} →
                    </Link>
                ) : null}
            </article>
        </div>
    );
};

export default LiveAudienceEmptyState;
