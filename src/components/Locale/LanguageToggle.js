import { useLocale } from '../../i18n/locale-context';
import classes from './LanguageToggle.module.css';

const LOCALE_FLAGS = {
    en: 'gb',
    ru: 'ru'
};

const LanguageToggle = ({ className = '' }) => {
    const { locale, setLocale, t } = useLocale();

    return (
        <div className={`${classes.wrap} ${className}`.trim()} role="group" aria-label={t('lang.switch')}>
            <button
                type="button"
                className={`${classes.btn} ${locale === 'en' ? classes.active : ''}`}
                onClick={() => setLocale('en')}
                aria-pressed={locale === 'en'}
                aria-label={t('lang.enLabel')}
                title={t('lang.enLabel')}
            >
                <span className={`fi fi-${LOCALE_FLAGS.en} ${classes.flag}`} aria-hidden="true" />
            </button>
            <button
                type="button"
                className={`${classes.btn} ${locale === 'ru' ? classes.active : ''}`}
                onClick={() => setLocale('ru')}
                aria-pressed={locale === 'ru'}
                aria-label={t('lang.ruLabel')}
                title={t('lang.ruLabel')}
            >
                <span className={`fi fi-${LOCALE_FLAGS.ru} ${classes.flag}`} aria-hidden="true" />
            </button>
        </div>
    );
};

export default LanguageToggle;