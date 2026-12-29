import konoplayCrest from '../image/konoplay-crest.png';

/**
 * Homepage partners / casters / streamers — add entries without layout changes.
 * @typedef {{ id: string, name: string, role?: string, href: string, logoUrl?: string }} CommunityPartner
 */

/** @type {CommunityPartner[]} */
export const COMMUNITY_PARTNERS = [
    {
        id: 'konoplay-telegram',
        name: 'Konoplay',
        role: 'Tournament bot & news',
        href: 'https://t.me/konoplay_gg',
        logoUrl: konoplayCrest
    }
];

export const hasCommunityPartners = () => COMMUNITY_PARTNERS.length > 0;
