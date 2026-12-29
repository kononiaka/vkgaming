import { useEffect } from 'react';
import { buildSocialShareUrl } from '../utils/socialShare';

const DEFAULT_TITLE = 'Konoplay — Heroes III tournaments';
const DEFAULT_DESCRIPTION =
    'Open knockout cups, live brackets, and player stats. Prize pools on Matcherino; Konoplay does not hold tournament funds.';

const upsertMeta = (attr, key, content) => {
    if (!content) {
        return;
    }
    let el = document.querySelector(`meta[${attr}="${key}"]`);
    if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
    }
    el.setAttribute('content', content);
};

/**
 * @param {{ title?: string, description?: string, path?: string }} options
 */
export function useDocumentMeta({ title, description, path } = {}) {
    useEffect(() => {
        const nextTitle = title ? String(title).trim() : '';
        const nextDescription = description ? String(description).trim() : '';
        const prevTitle = document.title;
        const shareUrl = path ? buildSocialShareUrl(path) : buildSocialShareUrl('/');

        document.title = nextTitle || DEFAULT_TITLE;
        upsertMeta('name', 'description', nextDescription || DEFAULT_DESCRIPTION);
        upsertMeta('property', 'og:title', nextTitle || DEFAULT_TITLE);
        upsertMeta('property', 'og:description', nextDescription || DEFAULT_DESCRIPTION);
        upsertMeta('property', 'og:url', shareUrl);

        return () => {
            document.title = prevTitle || DEFAULT_TITLE;
        };
    }, [title, description, path]);
}

export default useDocumentMeta;
