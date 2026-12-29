import { getPodiumTierFromPlace, podiumTierAriaLabel } from '../../utils/podiumPlaceTier';
import classes from './SwosPodiumCup.module.css';

/** 10×8 SWOS-style loving-cup silhouette (# = pixel). */
const CUP_PIXELS = [
    '  ##  ##  ',
    ' ######## ',
    '##########',
    ' ######## ',
    '  ######  ',
    '   ####   ',
    '    ##    ',
    '   ####   '
];

const PALETTES = {
    gold: {
        outline: '#2a1800',
        shadow: '#8a5808',
        mid: '#d4a018',
        hi: '#ffe878'
    },
    silver: {
        outline: '#1a1a24',
        shadow: '#585868',
        mid: '#a8a8b8',
        hi: '#f0f0f8'
    },
    bronze: {
        outline: '#281408',
        shadow: '#784018',
        mid: '#b86828',
        hi: '#e8a050'
    }
};

const pickPixelColor = (palette, x, y, char, leftNeighbor, rightNeighbor) => {
    if (char !== '#') {
        return null;
    }
    if (!leftNeighbor || leftNeighbor !== '#') {
        return palette.hi;
    }
    if (!rightNeighbor || rightNeighbor !== '#') {
        return palette.shadow;
    }
    return y <= 2 ? palette.mid : palette.mid;
};

const SwosPodiumCup = ({ tier, size = 18, className = '', title }) => {
    const palette = PALETTES[tier];
    if (!palette) {
        return null;
    }

    const width = CUP_PIXELS[0].length;
    const height = CUP_PIXELS.length;
    const rects = [];

    CUP_PIXELS.forEach((row, y) => {
        for (let x = 0; x < row.length; x += 1) {
            const char = row[x];
            const fill = pickPixelColor(palette, x, y, char, row[x - 1], row[x + 1]);
            if (!fill) {
                continue;
            }
            rects.push(
                <rect
                    key={`${x}-${y}`}
                    x={x}
                    y={y}
                    width={1}
                    height={1}
                    fill={fill}
                    stroke={palette.outline}
                    strokeWidth={0.05}
                />
            );
        }
    });

    const label = title || podiumTierAriaLabel(tier);

    return (
        <svg
            className={`${classes.cup} ${className}`.trim()}
            width={size}
            height={Math.round((size * height) / width)}
            viewBox={`0 0 ${width} ${height}`}
            shapeRendering="crispEdges"
            role="img"
            aria-label={label || undefined}
            aria-hidden={label ? undefined : true}
        >
            {rects}
        </svg>
    );
};

export const SwosPodiumCupForPlace = ({ place, size = 18, className = '' }) => {
    const tier = getPodiumTierFromPlace(place);
    if (!tier) {
        return null;
    }
    return <SwosPodiumCup tier={tier} size={size} className={className} />;
};

export const SwosPodiumMedalCounts = ({ medals, className = '' }) => {
    const gold = medals?.gold ?? 0;
    const silver = medals?.silver ?? 0;
    const bronze = medals?.bronze ?? 0;
    if (!gold && !silver && !bronze) {
        return '—';
    }

    const entries = [
        ['gold', gold],
        ['silver', silver],
        ['bronze', bronze]
    ].filter(([, count]) => count > 0);

    return (
        <span className={`${classes.medalCounts} ${className}`.trim()}>
            {entries.map(([tier, count]) => (
                <span key={tier} className={classes.medalCount}>
                    <SwosPodiumCup tier={tier} size={14} />
                    <span className={classes.medalCountValue}>{count}</span>
                </span>
            ))}
        </span>
    );
};

export default SwosPodiumCup;