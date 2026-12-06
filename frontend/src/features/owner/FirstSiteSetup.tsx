import { useState } from 'react';
import { useOwnerAppearanceContext, usesRail } from './OwnerAppearance';
import { Link } from 'react-router-dom';
import { Button, useI18n } from '@ui';
import { AuthError, call, requestErrorKey } from '../auth/api';
import { useResource } from '../../pages/public/api';
import { ResourceState } from '../../pages/public/ResourceState';

type SiteSetup = {
  identity: boolean;
  home: boolean;
  navigation: boolean;
  published: boolean;
  completed: boolean;
  site_url: string;
};

const setupPath = '/owner/site-setup';
const steps = [
  ['identity', 'settings'],
  ['home', 'profile'],
  ['navigation', 'menus'],
  ['published', 'new'],
] as const;

export function FirstSiteSetup({ csrf }: { csrf: string }) {
  const { locale, t } = useI18n();
  const rail = usesRail(useOwnerAppearanceContext().theme);
  const status = useResource<SiteSetup>('/api/v1' + setupPath);
  const setup = status.data;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function finish() {
    setBusy(true);
    setNotice('');
    try {
      const completed = await call<SiteSetup>(setupPath, 'POST', {}, csrf);
      window.location.assign(completed.site_url);
    } catch (error) {
      setNotice(
        error instanceof AuthError && error.code === 'revision_conflict'
          ? 'siteSetup.changed'
          : requestErrorKey(error),
      );
      status.retry();
    } finally {
      setBusy(false);
    }
  }

  if (status.loading || setup?.completed) {
    return null;
  }
  const next = steps.find(([step]) => !setup?.[step]);
  const content = (
    <>
      <ResourceState resource={status} />
      {setup && (
        <>
          <p>{t('siteSetup.help')}</p>
          <ol className="first-site-steps">
            {steps.map(([step, screen]) => (
              <li key={step}>
                <div>
                  <h3>{t('siteSetup.' + step)}</h3>
                  <p>{t('siteSetup.' + step + 'Help')}</p>
                </div>
                {setup[step] ? (
                  <span className="vb-meta">{t('siteSetup.done')}</span>
                ) : (
                  <Link
                    className={next?.[0] === step ? 'vb-btn vb-btn-primary vb-btn-sm' : 'vb-link'}
                    to={`/${locale}/admin/${screen}`}
                  >
                    {t('siteSetup.' + step + 'Action')}
                  </Link>
                )}
              </li>
            ))}
          </ol>
          {!next && (
            <Button variant="primary" disabled={busy} onClick={() => void finish()}>
              {t('siteSetup.finish')}
            </Button>
          )}
        </>
      )}
      {notice && <p role="alert">{t(notice)}</p>}
    </>
  );
  const heading = <h2 id="first-site-heading">{t('siteSetup.title')}</h2>;
  return rail ? (
    <details className="rail-site-setup" open={notice || status.error ? true : undefined}>
      <summary>{heading}</summary>
      {content}
    </details>
  ) : (
    <section className="owner-panel first-site-setup" aria-labelledby="first-site-heading">
      {heading}
      {content}
    </section>
  );
}
