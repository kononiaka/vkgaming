import { useState } from 'react';
import { buildSocialShareUrl } from '../../utils/socialShare';
import { useLocale } from '../../i18n/locale-context';
import classes from './CopyShareLinkButton.module.css';

const CopyShareLinkButton = ({ appPath, className = '' }) => {
    const { t } = useLocale();
    const [copied, setCopied] = useState(false);
    const url = buildSocialShareUrl(appPath);

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2200);
        } catch {
            window.prompt(t('share.copyFallback'), url);
        }
    };

    return (
        <button
            type="button"
            className={`${classes.btn} ${className}`.trim()}
            onClick={handleCopy}
            title={url}
        >
            {copied ? t('share.copied') : t('share.copy')}
        </button>
    );
};

export default CopyShareLinkButton;