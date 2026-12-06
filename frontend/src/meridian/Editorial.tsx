import { useState } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import { editorialAPI, type EditorialConfig } from '../api/editorial';
import { useResource } from '../pages/public/api';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { saveEditorialSettings } from '../features/owner/EditorialSettings';
import { MButton, MChip, MField, MSwitch } from './parts';

const sources = ['title', 'summary', 'excerpt', 'cover'] as const;

/** Editorial AI settings in Meridian: provider, usage and what it may read. */
export function MeridianEditorial() {
  const { t } = useI18n();
  useMeridianCrumbs([{ label: t('owner.editorial') }]);
  const settings = useResource<EditorialConfig>(editorialAPI);
  const [notice, setNotice] = useState('');
  return (
    <div className="m-editorial">
      <div className="m-page-head">
        <div>
          <h1>{t('owner.editorial')}</h1>
          <p>{t('editorial.settingsHelp')}</p>
        </div>
      </div>
      {settings.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('public.error')}
        </p>
      )}
      {notice && (
        <p className="m-notice" data-tone="ok" role="status">
          {t(notice)}
        </p>
      )}
      {settings.data && (
        <div className="m-grid">
          <Provider
            key={settings.data.version}
            config={settings.data}
            saved={() => {
              setNotice('editorial.saved');
              settings.retry();
            }}
          />
          <section className="m-widget" data-size="narrow" aria-labelledby="m-ai-reads">
            <header className="m-w-head">
              <h2 id="m-ai-reads">
                <Icon name="shield" size={18} />
                {t('meridian.aiReads')}
              </h2>
            </header>
            <div className="m-w-body">
              <ul className="m-checks">
                {sources.map((source) => (
                  <li key={source} data-ok="true">
                    <Icon name="check" size={16} />
                    <span>{t('editorial.field.' + source)}</span>
                  </li>
                ))}
              </ul>
              <p className="m-muted-line">{t('editorial.contextHelp')}</p>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function Provider({ config, saved }: { config: EditorialConfig; saved: () => void }) {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(config.enabled);
  const [limit, setLimit] = useState(String(config.daily_limit));
  const [credential, setCredential] = useState('');
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const used = Math.min(100, Math.round((config.used / Math.max(1, config.daily_limit)) * 100));
  return (
    <form
      className="m-widget"
      data-size="wide"
      aria-labelledby="m-ai-provider"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setNotice('');
        const failure = await saveEditorialSettings(config, { enabled, limit, credential, remove });
        setBusy(false);
        if (failure) {
          setNotice(failure);
        } else {
          setCredential('');
          saved();
        }
      }}
    >
      <header className="m-w-head">
        <h2 id="m-ai-provider">
          <Icon name="sparkle" size={18} />
          OpenAI
        </h2>
        <MChip tone={config.configured ? 'ok' : 'warn'}>
          {t(config.configured ? 'editorial.keySaved' : 'editorial.noKey')}
        </MChip>
      </header>
      <fieldset className="m-w-body m-fieldset" disabled={busy}>
        <div className="m-usage">
          <span>{t('editorial.usage', { used: config.used, limit: config.daily_limit })}</span>
          <svg
            className="m-usage-bar"
            viewBox="0 0 100 2"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <rect className="m-usage-track" width="100" height="2" rx="1" />
            <rect className="m-usage-value" width={used} height="2" rx="1" />
          </svg>
        </div>
        {!config.key_available && (
          <p className="m-notice" data-tone="bad" role="status">
            {t('editorial.keyUnavailable')}
          </p>
        )}
        <div className="m-form-grid">
          <MField label={t('editorial.credential')}>
            {(control) => (
              <input
                {...control}
                type="password"
                autoComplete="new-password"
                maxLength={1024}
                dir="ltr"
                spellCheck={false}
                disabled={remove || !config.key_available}
                value={credential}
                onChange={(event) => setCredential(event.target.value)}
              />
            )}
          </MField>
          <MField label={t('editorial.limit')}>
            {(control) => (
              <input
                {...control}
                type="number"
                min={1}
                max={100}
                required
                value={limit}
                onChange={(event) => setLimit(event.target.value)}
              />
            )}
          </MField>
        </div>
        <div className="m-switch-row">
          <div>
            <strong>{t('editorial.enabled')}</strong>
          </div>
          <MSwitch
            checked={enabled}
            disabled={remove}
            label={t('editorial.enabled')}
            onChange={setEnabled}
          />
        </div>
        {config.configured && (
          <div className="m-switch-row">
            <div>
              <strong>{t('editorial.removeKey')}</strong>
            </div>
            <MSwitch
              checked={remove}
              label={t('editorial.removeKey')}
              onChange={(on) => {
                setRemove(on);
                if (on) {
                  setCredential('');
                  setEnabled(false);
                }
              }}
            />
          </div>
        )}
        <MButton type="submit" tone="primary" size="sm">
          {t('editorial.saveSettings')}
        </MButton>
        {notice && (
          <p className="m-field-error" role="alert">
            {t(notice)}
          </p>
        )}
      </fieldset>
    </form>
  );
}
