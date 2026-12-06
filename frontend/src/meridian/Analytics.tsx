import { useState } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import { AuthError } from '../features/auth/api';
import { useResource } from '../pages/public/api';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import {
  saveAnalyticsSettings,
  type AnalyticsReport,
  type AnalyticsSettingsData,
} from '../features/owner/AnalyticsPage';
import { Chart } from './Overview';
import { MButton, MField, MSwitch } from './parts';

/** Analytics in Meridian: numbers, a chart, top pages, days and settings. */
export function MeridianAnalytics({ csrf }: { csrf: string }) {
  const { t, locale, date } = useI18n();
  useMeridianCrumbs([{ label: t('owner.analytics') }]);
  const report = useResource<AnalyticsReport>('/api/v1/owner/analytics');
  const [saved, setSaved] = useState(false);
  const fmt = new Intl.NumberFormat(locale);
  const data = report.data;
  const max = Math.max(1, ...(data?.pages.map((page) => page.page_views) ?? []));
  return (
    <div className="m-analytics">
      <div className="m-page-head">
        <div>
          <h1>{t('owner.analytics')}</h1>
          <p>{t('analytics.help')}</p>
        </div>
        <div className="m-quick">
          <MButton icon="generate" onClick={report.retry}>
            {t('analytics.refresh')}
          </MButton>
        </div>
      </div>
      {report.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('public.error')}
        </p>
      )}
      {saved && (
        <p className="m-notice" data-tone="ok" role="status">
          {t('analytics.saved')}
        </p>
      )}
      {data && (
        <>
          <div className="m-kpis">
            <div className="m-kpi">
              <span className="m-kpi-top">
                {t('analytics.pageViews')}
                <Icon name="chart" size={16} />
              </span>
              <span className="m-kpi-value">{fmt.format(data.totals.page_views)}</span>
              <small>{t('meridian.pageViewsNote', { n: data.settings.retention_days })}</small>
            </div>
            <div className="m-kpi">
              <span className="m-kpi-top">
                {t('analytics.leads')}
                <Icon name="mail" size={16} />
              </span>
              <span className="m-kpi-value">{fmt.format(data.totals.leads)}</span>
              <small>{t('meridian.sameWindow')}</small>
            </div>
            <div className="m-kpi">
              <span className="m-kpi-top">
                {t('analytics.days')}
                <Icon name="calendar" size={16} />
              </span>
              <span className="m-kpi-value">{data.days.length}</span>
              <small>{t('meridian.daysWithVisits')}</small>
            </div>
            <div className="m-kpi">
              <span className="m-kpi-top">
                {t('analytics.consent')}
                <Icon name="shield" size={16} />
              </span>
              <span className="m-kpi-value m-kpi-text">
                {t(data.settings.enabled ? 'meridian.on' : 'meridian.off')}
              </span>
              <small>
                {t(
                  data.settings.consent === 'opt_in'
                    ? 'analytics.mode.optIn'
                    : 'analytics.mode.unlessDeclined',
                )}
              </small>
            </div>
          </div>
          <div className="m-grid">
            <section className="m-widget" data-size="wide" aria-labelledby="m-traffic">
              <header className="m-w-head">
                <h2 id="m-traffic">
                  <Icon name="chart" size={18} />
                  {t('meridian.audience')}
                </h2>
              </header>
              <div className="m-w-body">
                {data.days.length ? (
                  <>
                    <Chart
                      values={data.days.map((day) => day.page_views)}
                      label={t('analytics.pageViews')}
                    />
                    <ol className="m-top-pages" aria-label={t('analytics.topPages')}>
                      {data.pages.slice(0, 8).map((page) => (
                        <li key={page.path}>
                          <svg
                            className="m-top-bar"
                            viewBox="0 0 100 1"
                            preserveAspectRatio="none"
                            aria-hidden="true"
                          >
                            <rect width={(page.page_views / max) * 100} height="1" />
                          </svg>
                          <bdi dir="ltr">{page.path}</bdi>
                          <span>
                            {fmt.format(page.page_views)} · {fmt.format(page.leads)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </>
                ) : (
                  <p className="m-empty">{t('analytics.empty')}</p>
                )}
              </div>
            </section>
            <Settings
              key={data.settings.version}
              initial={data.settings}
              csrf={csrf}
              saved={() => {
                setSaved(true);
                report.retry();
              }}
            />
            {data.days.length > 0 && (
              <section className="m-widget" aria-labelledby="m-days">
                <header className="m-w-head">
                  <h2 id="m-days">
                    <Icon name="calendar" size={18} />
                    {t('analytics.days')}
                  </h2>
                </header>
                <div className="m-table-wrap">
                  <table className="m-table">
                    <thead>
                      <tr>
                        <th scope="col">{t('analytics.day')}</th>
                        <th scope="col">{t('analytics.pageViews')}</th>
                        <th scope="col">{t('analytics.leads')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...data.days].reverse().map((day) => (
                        <tr key={day.day}>
                          <th scope="row">{date(day.day)}</th>
                          <td>{fmt.format(day.page_views)}</td>
                          <td>{fmt.format(day.leads)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Settings({
  initial,
  csrf,
  saved,
}: {
  initial: AnalyticsSettingsData;
  csrf: string;
  saved: () => void;
}) {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [consent, setConsent] = useState(initial.consent);
  const [retention, setRetention] = useState(String(initial.retention_days));
  const [exclusions, setExclusions] = useState(initial.exclusions.join('\n'));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  return (
    <form
      className="m-widget"
      data-size="narrow"
      aria-labelledby="m-analytics-settings"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setFailure('');
        try {
          await saveAnalyticsSettings(
            {
              version: initial.version,
              enabled,
              consent,
              retention_days: Number(retention),
              exclusions: exclusions
                .split('\n')
                .map((row) => row.trim())
                .filter(Boolean),
            },
            csrf,
          );
          saved();
        } catch (error) {
          setFailure(
            error instanceof AuthError && error.code === 'revision_conflict'
              ? 'analytics.conflict'
              : 'analytics.saveFailed',
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <header className="m-w-head">
        <h2 id="m-analytics-settings">
          <Icon name="settings" size={18} />
          {t('analytics.settings')}
        </h2>
      </header>
      <fieldset className="m-w-body m-fieldset" disabled={busy}>
        <div className="m-switch-row">
          <div>
            <strong>{t('analytics.enabled')}</strong>
          </div>
          <MSwitch checked={enabled} label={t('analytics.enabled')} onChange={setEnabled} />
        </div>
        <div className="m-field">
          <span className="m-field-label" id="m-consent">
            {t('analytics.consent')}
          </span>
          <div className="m-seg m-seg-full" role="group" aria-labelledby="m-consent">
            {(['opt_in', 'unless_declined'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className="m-seg-button"
                aria-pressed={consent === mode}
                onClick={() => setConsent(mode)}
              >
                {t(mode === 'opt_in' ? 'analytics.mode.optIn' : 'analytics.mode.unlessDeclined')}
              </button>
            ))}
          </div>
        </div>
        <MField label={t('analytics.retention')}>
          {(control) => (
            <input
              {...control}
              type="number"
              required
              min={1}
              max={90}
              value={retention}
              onChange={(event) => setRetention(event.target.value)}
            />
          )}
        </MField>
        <MField label={t('analytics.exclusions')} help={t('analytics.exclusionsHelp')}>
          {(control) => (
            <textarea
              {...control}
              dir="ltr"
              rows={4}
              value={exclusions}
              onChange={(event) => setExclusions(event.target.value)}
            />
          )}
        </MField>
        <MButton type="submit" tone="primary" size="sm">
          {t('analytics.save')}
        </MButton>
        {failure && (
          <p className="m-field-error" role="alert">
            {t(failure)}
          </p>
        )}
      </fieldset>
    </form>
  );
}
