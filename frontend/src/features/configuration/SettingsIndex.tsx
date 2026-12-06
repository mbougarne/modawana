import { useEffect, useState } from 'react';
import { useI18n } from '@ui';
import type { SiteSettings } from '../../api/configuration';

// Sections of the Settings page and the site settings each one edits.
export const settingsSections: { id: string; label: string; keys: (keyof SiteSettings)[] }[] = [
  {
    id: 'languages',
    label: 'config.publicLanguages',
    keys: ['public_locales', 'public_default_locale'],
  },
  { id: 'redirects', label: 'seo.redirects', keys: ['redirects'] },
  {
    id: 'identity',
    label: 'config.identity',
    keys: ['logo_mode', 'wordmark', 'monogram', 'logo_media_id', 'favicon_media_id'],
  },
  { id: 'colours', label: 'config.colours', keys: ['primary', 'secondary'] },
  { id: 'history', label: 'config.history', keys: [] },
];

export function changedSections(working: SiteSettings, saved: SiteSettings) {
  return settingsSections.filter((section) =>
    section.keys.some((key) => JSON.stringify(working[key]) !== JSON.stringify(saved[key])),
  );
}

/** A section index that follows scrolling and marks sections with unsaved changes. */
export function SettingsIndex({ changed }: { changed: string[] }) {
  const { t } = useI18n();
  const [current, setCurrent] = useState(settingsSections[0].id);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const shown = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (shown) {
          setCurrent(shown.target.id.replace('settings-', ''));
        }
      },
      { rootMargin: '-80px 0px -60% 0px' },
    );
    for (const section of settingsSections) {
      const element = document.getElementById('settings-' + section.id);
      if (element) {
        observer.observe(element);
      }
    }
    return () => observer.disconnect();
  }, []);
  return (
    <nav className="config-section-index" aria-label={t('config.settingsSections')}>
      <ul>
        {settingsSections.map((section) => (
          <li key={section.id}>
            <a
              href={'#settings-' + section.id}
              aria-current={current === section.id ? 'true' : undefined}
              onClick={(event) => {
                event.preventDefault();
                const target = document.getElementById('settings-' + section.id);
                target?.scrollIntoView({ block: 'start' });
                target?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
                setCurrent(section.id);
              }}
            >
              <span>{t(section.label)}</span>
              {changed.includes(section.id) && (
                <span className="config-section-dirty" title={t('config.unsaved')}>
                  <span className="vb-visually-hidden">{t('config.unsaved')}</span>
                </span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
