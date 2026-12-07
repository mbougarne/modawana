import { Link } from 'react-router-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../ui/src/components/Icon';

/** Owner screens that Meridian groups under Settings instead of the sidebar. */
export const settingsAreas = [
  ['settings', 'settings', 'meridian.settingsGeneral'],
  ['security', 'shield', 'owner.security'],
  ['layout', 'layout', 'owner.layout'],
  ['labels', 'translate', 'owner.labels'],
  ['transfer', 'transfer', 'owner.transfer'],
] as const satisfies readonly (readonly [string, IconName, string])[];

/** True for the screens that appear as Settings tabs, Settings itself included. */
export function isSettingsArea(id: string) {
  return settingsAreas.some(([area]) => area === id);
}

/** The Settings tabs shown above every screen grouped under Settings. */
export function MSettingsTabs({ current }: { current: string }) {
  const { locale, t } = useI18n();
  return (
    <nav className="m-settings-tabs" aria-label={t('owner.settings')}>
      {settingsAreas.map(([id, icon, label]) => (
        <Link
          key={id}
          to={`/${locale}/admin/${id}`}
          aria-current={id === current ? 'page' : undefined}
        >
          <Icon name={icon} size={16} />
          <span>{t(label)}</span>
        </Link>
      ))}
    </nav>
  );
}
