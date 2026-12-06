import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { builtinThemes } from '../api/configuration';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../ui/src/components/Icon';
import { useResource } from '../pages/public/api';
import { usePublicConfiguration } from '../features/configuration/PublicConfiguration';
import type { OwnerEntry } from '../features/owner/BulkPublication';
import type { Lead } from '../api/forms';
import { leadsURL } from '../api/forms';
import type { Orders } from '../api/checkout';
import type { Factors } from '../features/auth/api';
import { MChip } from './parts';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';

type Totals = { page_views: number; leads: number };
type Report = {
  settings: { enabled: boolean; consent: string; retention_days: number };
  totals: Totals;
  days: (Totals & { day: string })[];
  pages: (Totals & { path: string })[];
};
type Recent = { key: string; kind: string; locale: string; title: string; updated_at: string };
type List = { items: OwnerEntry[]; next_cursor: string };

/** The Meridian overview: key numbers, the content pipeline and what needs attention. */
export function MeridianOverview() {
  const { t, locale, date } = useI18n();
  const { data: configuration } = usePublicConfiguration();
  const analytics = useResource<Report>('/api/v1/owner/analytics');
  const drafts = useResource<List>(`/api/v1/content?locale=${locale}&status=draft`);
  const changed = useResource<List>(`/api/v1/content?locale=${locale}&status=changed`);
  const published = useResource<List>(`/api/v1/content?locale=${locale}&status=published`);
  const leads = useResource<{ items: Lead[]; next?: string }>(leadsURL + '?status=new');
  const orders = useResource<Orders>('/api/v1/owner/store/orders', false, false, true);
  const requests = useResource<{ items: unknown[] }>('/api/v1/plugin-requests', false, false, true);
  const factors = useResource<Factors>('/api/v1/security/factors');
  useMeridianCrumbs([{ label: t('owner.dashboard') }]);
  const recent = useResource<{ items: Recent[] }>('/api/v1/content/recent');
  const name =
    configuration?.profile.name?.[locale]?.trim().split(/\s+/)[0] ||
    configuration?.profile.name?.en?.trim().split(/\s+/)[0] ||
    '';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  const site = configuration?.site.wordmark?.trim() || t('config.owner');
  const theme = configuration?.site.public_theme ?? 'classic';
  const themeName = (builtinThemes as readonly string[]).includes(theme)
    ? t('publicTheme.' + theme)
    : theme;
  const count = (list?: List) =>
    list ? String(list.items.length) + (list.next_cursor ? '+' : '') : '—';
  const report = analytics.data;
  const analyticsOn = !!report?.settings.enabled;
  const newLeads = leads.data?.items.length ?? 0;
  const pluginRequests = requests.data?.items.length ?? 0;
  const codes = factors.data?.recovery_codes_remaining;
  const attention: { icon: IconName; tone: string; title: string; note: string; href: string }[] =
    [];
  if (newLeads) {
    attention.push({
      icon: 'mail',
      tone: 'accent',
      title: t('meridian.attnLeads', { n: newLeads + (leads.data?.next ? '+' : '') }),
      note: t('owner.forms'),
      href: `/${locale}/admin/forms`,
    });
  }
  if (pluginRequests) {
    attention.push({
      icon: 'plug',
      tone: 'warn',
      title: t('meridian.attnPlugins', { n: pluginRequests }),
      note: t('owner.plugins'),
      href: `/${locale}/admin/plugins`,
    });
  }
  if (codes !== undefined && codes < 4) {
    attention.push({
      icon: 'alert',
      tone: 'bad',
      title: t('meridian.attnCodes', { n: codes }),
      note: t('meridian.attnCodesNote'),
      href: `/${locale}/admin/security`,
    });
  }
  if (factors.data && !factors.data.totp_enabled) {
    attention.push({
      icon: 'shield',
      tone: 'warn',
      title: t('meridian.attnTotp'),
      note: t('meridian.attnTotpNote'),
      href: `/${locale}/admin/security`,
    });
  }
  const checks = [
    { ok: !!factors.data?.totp_enabled, label: t('meridian.checkTotp') },
    { ok: (codes ?? 0) >= 4, label: t('meridian.checkCodes', { n: codes ?? 0 }) },
    {
      ok: !analyticsOn || report?.settings.consent === 'opt_in',
      label: t(analyticsOn ? 'meridian.checkConsent' : 'meridian.checkNoAnalytics'),
    },
    { ok: !!configuration?.site.wordmark?.trim(), label: t('meridian.checkName') },
  ];
  const score = Math.round((checks.filter((check) => check.ok).length / checks.length) * 100);
  const views = report?.days.map((day) => day.page_views) ?? [];
  const leadDays = report?.days.map((day) => day.leads) ?? [];
  const maxPage = Math.max(1, ...(report?.pages.map((page) => page.page_views) ?? []));
  return (
    <div className="m-overview">
      <div className="m-page-head">
        <div>
          <h1>{t('meridian.greeting.' + greeting, { name: name || site })}</h1>
          <p>
            {date(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })} ·{' '}
            {t('meridian.liveWith', { site, theme: themeName })}
          </p>
        </div>
        <div className="m-quick">
          <Link className="m-btn" to={`/${locale}/admin/new`}>
            <Icon name="plus" size={16} />
            {t('meridian.newArticle')}
          </Link>
          <Link className="m-btn" to={`/${locale}/admin/new?kind=page`}>
            <Icon name="page" size={16} />
            {t('owner.newPage')}
          </Link>
          <Link className="m-btn" to={`/${locale}/admin/media`}>
            <Icon name="image" size={16} />
            {t('meridian.uploadMedia')}
          </Link>
          <Link className="m-btn m-btn-quiet" to={`/${locale}/admin/layout`}>
            <Icon name="layout" size={16} />
            {t('meridian.customize')}
          </Link>
        </div>
      </div>
      <div className="m-kpis">
        <Kpi
          href={`/${locale}/admin/analytics`}
          icon="chart"
          label={t('meridian.pageViews')}
          value={analyticsOn ? report!.totals.page_views.toLocaleString(locale) : '—'}
          note={
            analyticsOn
              ? t('meridian.pageViewsNote', { n: report!.settings.retention_days })
              : t('meridian.analyticsOff')
          }
          series={analyticsOn ? views : undefined}
        />
        <Kpi
          href={`/${locale}/admin/posts?status=published`}
          icon="article"
          label={t('owner.published')}
          value={count(published.data)}
          note={t('meridian.publishedNote', {
            drafts: count(drafts.data),
            changed: count(changed.data),
          })}
        />
        <Kpi
          href={`/${locale}/admin/forms`}
          icon="mail"
          label={t('meridian.newLeads')}
          value={leads.data ? newLeads + (leads.data.next ? '+' : '') : '—'}
          note={
            analyticsOn
              ? t('meridian.leadsNote', { n: report!.totals.leads })
              : t('meridian.leadsInbox')
          }
          series={analyticsOn ? leadDays : undefined}
        />
        <Kpi
          href={`/${locale}/admin/store?view=orders`}
          icon="bag"
          label={t('checkout.orders')}
          value={orders.data ? orders.data.orders.length + (orders.data.next ? '+' : '') : '—'}
          note={
            orders.data?.orders[0]
              ? t('meridian.lastOrder', {
                  date: date(new Date(orders.data.orders[0].created_at * 1000).toISOString()),
                })
              : t('meridian.noOrders')
          }
        />
      </div>
      <div className="m-grid">
        <Widget
          size="wide"
          icon="article"
          title={t('meridian.pipeline')}
          link={[`/${locale}/admin/posts`, t('meridian.openLibrary')]}
          flush
        >
          <div className="m-pipeline">
            {(
              [
                ['draft', drafts.data],
                ['changed', changed.data],
                ['published', published.data],
              ] as const
            ).map(([status, list]) => (
              <div className="m-lane" key={status} data-status={status}>
                <h3>
                  <i aria-hidden="true" />
                  {t('owner.' + status)}
                  <span>{count(list)}</span>
                </h3>
                <div className="m-lane-cards">
                  {list?.items.slice(0, 4).map((item) => (
                    <Link
                      className="m-lane-card"
                      key={item.key + ':' + item.locale}
                      to={`/${locale}/admin/editor/${encodeURIComponent(item.key)}/${item.locale}`}
                    >
                      <strong dir="auto" lang={item.locale}>
                        {item.title}
                      </strong>
                      <span className="m-lane-meta">
                        <MChip tone="info">{t('owner.' + item.kind)}</MChip>
                        <b className="m-locale">{item.locale.toUpperCase()}</b>
                      </span>
                    </Link>
                  ))}
                  {list && !list.items.length && (
                    <p className="m-lane-empty">{t('meridian.emptyLane')}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Widget>
        <Widget size="narrow" icon="alert" title={t('meridian.attention')} flush>
          {attention.length ? (
            <ul className="m-list">
              {attention.map((item) => (
                <li key={item.title}>
                  <span className="m-ico" data-tone={item.tone}>
                    <Icon name={item.icon} size={16} />
                  </span>
                  <div>
                    <strong>{item.title}</strong>
                    <small>{item.note}</small>
                  </div>
                  <Link className="m-btn m-btn-sm" to={item.href}>
                    {t('meridian.openLanguage')}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-empty">{t('meridian.allClear')}</p>
          )}
        </Widget>
        <Widget
          size="wide"
          icon="chart"
          title={t('meridian.audience')}
          link={[`/${locale}/admin/analytics`, t('meridian.fullReport')]}
        >
          {analyticsOn ? (
            <>
              <div className="m-chart-head">
                <div>
                  <b>{report!.totals.page_views.toLocaleString(locale)}</b>
                  <small>
                    {t('meridian.pageViewsNote', { n: report!.settings.retention_days })}
                  </small>
                </div>
              </div>
              <Chart values={views} label={t('meridian.pageViews')} />
              {!!report!.pages.length && (
                <ol className="m-top-pages" aria-label={t('meridian.topPages')}>
                  {report!.pages.slice(0, 5).map((page) => (
                    <li key={page.path}>
                      <svg
                        className="m-top-bar"
                        viewBox="0 0 100 1"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                      >
                        <rect width={(page.page_views / maxPage) * 100} height="1" rx="0.5" />
                      </svg>
                      <bdi dir="ltr">{page.path}</bdi>
                      <span>{page.page_views.toLocaleString(locale)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </>
          ) : (
            <p className="m-empty">
              {t('meridian.analyticsOff')} ·{' '}
              <Link to={`/${locale}/admin/analytics`}>{t('meridian.fullReport')}</Link>
            </p>
          )}
        </Widget>
        <Widget
          size="narrow"
          icon="shield"
          title={t('meridian.siteHealth')}
          link={[`/${locale}/admin/security`, t('owner.security')]}
        >
          <div className="m-health">
            <div className="m-health-score">
              <span className="m-ring">
                <svg viewBox="0 0 36 36" aria-hidden="true">
                  <circle className="m-ring-track" cx="18" cy="18" r="15.9" />
                  <circle
                    className="m-ring-value"
                    cx="18"
                    cy="18"
                    r="15.9"
                    pathLength="100"
                    strokeDasharray={`${score} 100`}
                  />
                </svg>
                <span>{score}</span>
              </span>
              <div>
                <strong>{t('meridian.scoreTitle')}</strong>
                <small>{t('meridian.score', { n: score })}</small>
              </div>
            </div>
            <ul className="m-checks">
              {checks.map((check) => (
                <li key={check.label} data-ok={check.ok}>
                  <Icon name={check.ok ? 'check' : 'alert'} size={16} />
                  <span>{check.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </Widget>
        <Widget size="half" icon="page" title={t('owner.recentDrafts')} flush>
          {recent.data?.items.length ? (
            <ul className="m-list">
              {recent.data.items.slice(0, 6).map((item) => (
                <li key={item.key + ':' + item.locale}>
                  <span className="m-lang-badge">{item.locale.toUpperCase()}</span>
                  <div>
                    <Link
                      className="m-title-link"
                      to={`/${locale}/admin/editor/${encodeURIComponent(item.key)}/${item.locale}`}
                    >
                      <strong dir="auto" lang={item.locale}>
                        {item.title}
                      </strong>
                    </Link>
                    <small>{t('owner.' + item.kind)}</small>
                  </div>
                  <time dateTime={item.updated_at}>{date(item.updated_at)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-empty">{t('owner.noRecentDrafts')}</p>
          )}
        </Widget>
        <Widget
          size="half"
          icon="bag"
          title={t('checkout.orders')}
          link={[`/${locale}/admin/store?view=orders`, t('meridian.openLanguage')]}
          flush
        >
          {orders.data?.orders.length ? (
            <ul className="m-list">
              {orders.data.orders.slice(0, 5).map((order) => (
                <li key={order.reference}>
                  <span className="m-ico" data-tone="info">
                    <Icon name="bag" size={16} />
                  </span>
                  <div>
                    <strong>
                      <code className="m-mono">{order.reference}</code>
                    </strong>
                    <small>{t('checkout.state.' + order.status)}</small>
                  </div>
                  <time>{date(new Date(order.created_at * 1000).toISOString())}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-empty">{t('meridian.noOrders')}</p>
          )}
        </Widget>
      </div>
    </div>
  );
}

function Kpi({
  href,
  icon,
  label,
  value,
  note,
  series,
}: {
  href: string;
  icon: IconName;
  label: string;
  value: string;
  note: string;
  series?: number[];
}) {
  return (
    <Link className="m-kpi" to={href}>
      <span className="m-kpi-top">
        {label}
        <Icon name={icon} size={16} />
      </span>
      <span className="m-kpi-value">{value}</span>
      <small>{note}</small>
      {series && series.length > 1 && <Spark values={series} />}
    </Link>
  );
}

function points(values: number[], width: number, height: number, pad = 2) {
  const max = Math.max(1, ...values);
  return values.map((value, index) => [
    (index / (values.length - 1)) * width,
    height - pad - (value / max) * (height - pad * 2),
  ]);
}

function Spark({ values }: { values: number[] }) {
  const list = points(values, 120, 36);
  const line = 'M' + list.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L');
  return (
    <svg className="m-spark" viewBox="0 0 120 36" preserveAspectRatio="none" aria-hidden="true">
      <path className="m-spark-area" d={`${line} L120 36 L0 36 Z`} />
      <path className="m-spark-line" d={line} />
    </svg>
  );
}

export function Chart({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) {
    return null;
  }
  const list = points(values, 640, 200, 10);
  const line = 'M' + list.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L');
  const total = values.reduce((sum, value) => sum + value, 0);
  return (
    <svg
      className="m-chart"
      viewBox="0 0 640 200"
      preserveAspectRatio="none"
      role="img"
      aria-label={`${label}: ${total}`}
    >
      {[50, 100, 150].map((y) => (
        <line key={y} className="m-grid-line" x1="0" x2="640" y1={y} y2={y} />
      ))}
      <path className="m-chart-area" d={`${line} L640 200 L0 200 Z`} />
      <path className="m-chart-line" d={line} />
    </svg>
  );
}

function Widget({
  size,
  icon,
  title,
  link,
  flush,
  children,
}: {
  size: 'wide' | 'narrow' | 'half' | 'full';
  icon: IconName;
  title: string;
  link?: [string, string];
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="m-widget" data-size={size}>
      <header className="m-w-head">
        <h2>
          <Icon name={icon} size={18} />
          {title}
        </h2>
        {link && (
          <Link className="m-w-link" to={link[0]}>
            {link[1]}
          </Link>
        )}
      </header>
      <div className={'m-w-body' + (flush ? ' m-w-flush' : '')}>{children}</div>
    </section>
  );
}
