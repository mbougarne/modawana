import { Link } from 'react-router-dom';
import { Icon, useI18n, type IconName } from '@ui';
import { useResource } from '../../pages/public/api';
import { ResourceState } from '../../pages/public/ResourceState';
import { localizedContribution, useExtensionCatalog } from './ExtensionCatalog';
import type { InventoryItem } from './PluginDirectory';
import './plugin-workflows.css';

const workflows = [
  {
    page: 'forms',
    label: 'owner.forms',
    icon: 'page',
    deliveries: 'forms',
    shortcut: { page: 'forms#leads', label: 'forms.inbox' },
  },
  {
    page: 'social',
    label: 'owner.social',
    icon: 'link',
    deliveries: 'social',
    adapters: 'social-publishing',
  },
  { page: 'analytics', label: 'owner.analytics', icon: 'ul', adapters: 'analytics' },
  { page: 'editorial', label: 'owner.editorial', icon: 'quote', adapters: 'editorial-ai' },
  {
    page: 'store',
    label: 'owner.store',
    icon: 'folder',
    deliveries: 'store',
    shortcut: { page: 'store?view=orders', label: 'checkout.orders' },
  },
  { page: 'store?view=checkout', label: 'plugins.payments', icon: 'lock', adapters: 'paypal' },
  { page: 'transfer#notion-import', label: 'notion.title', icon: 'upload' },
  { page: 'plugins/lesson-deliveries', label: 'lessonDelivery.title', icon: 'ul' },
] as const satisfies readonly {
  page: string;
  label: string;
  icon: IconName;
  deliveries?: string;
  adapters?: string;
  shortcut?: { page: string; label: string };
}[];

export function pluginDeliveryLink(locale: string, slug: string) {
  return `/${locale}/admin/plugins?${new URLSearchParams({ plugin: slug })}#plugin-deliveries`;
}

export function PluginWorkflows() {
  const { t, locale } = useI18n();
  const { items } = useExtensionCatalog();
  const admin = `/${locale}/admin/`;
  return (
    <section className="owner-panel plugin-workflows" aria-labelledby="plugin-workflows-title">
      <h2 id="plugin-workflows-title">{t('plugins.builtinWorkflows')}</h2>
      <ul>
        {workflows.map((workflow) => {
          const adapters =
            'adapters' in workflow
              ? items.filter(
                  (item) =>
                    item.extension === workflow.adapters && item.kind === 'provider_adapter',
                )
              : [];
          return (
            <li
              key={workflow.page}
              id={'adapters' in workflow ? 'extension-' + workflow.adapters : undefined}
              tabIndex={'adapters' in workflow ? -1 : undefined}
            >
              <Link className="plugin-workflow-link" to={admin + workflow.page}>
                <Icon name={workflow.icon} size={18} /> {t(workflow.label)}
              </Link>
              {adapters.length > 0 && (
                <p className="vb-meta">
                  {adapters.map((item, index) => (
                    <span key={item.key}>
                      {index > 0 && ' · '}
                      <bdi>{localizedContribution(item.label, locale)}</bdi>
                    </span>
                  ))}
                </p>
              )}
              {('shortcut' in workflow || 'deliveries' in workflow) && (
                <div className="plugin-workflow-actions">
                  {'shortcut' in workflow && (
                    <Link className="vb-link" to={admin + workflow.shortcut.page}>
                      {t(workflow.shortcut.label)}
                    </Link>
                  )}
                  {'deliveries' in workflow && (
                    <Link className="vb-link" to={pluginDeliveryLink(locale, workflow.deliveries)}>
                      {t('plugins.deliveries')}
                    </Link>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function PluginDashboardLinks({ showIcons }: { showIcons: boolean }) {
  const { t, locale } = useI18n();
  const admin = `/${locale}/admin/plugins`;
  const resource = useResource<{ items: InventoryItem[] }>('/api/v1/plugins');
  const workspaces = (resource.data?.items ?? []).filter(
    (item) => item.running && item.manifest?.workspace,
  );
  return (
    <>
      <div className="owner-fields dashboard-shortcuts">
        <Link to={admin}>
          {showIcons && <Icon name="plug" size={18} />}
          {t('plugins.manage')}
        </Link>
        <Link to={admin + '#plugin-deliveries'}>
          {showIcons && <Icon name="ul" size={18} />}
          {t('plugins.deliveries')}
        </Link>
      </div>
      <ResourceState resource={resource} />
      {workspaces.length > 0 && (
        <ul className="owner-list plugin-workspace-links">
          {workspaces.map((item) => (
            <li key={item.slug}>
              <Link to={`${admin}/local/${encodeURIComponent(item.slug)}/workspace`}>
                <bdi>{item.name || item.slug}</bdi>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
