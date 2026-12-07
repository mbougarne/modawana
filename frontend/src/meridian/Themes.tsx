import { useState } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import type { PublicThemeID, SiteSettings } from '../api/configuration';
import type { ConfigState } from '../features/configuration/ConfigPage';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { useResource } from '../pages/public/api';
import { useThemePacks } from '../pages/admin/settings/PublicThemeSettings';
import { ThemeSourceExplorer } from '../pages/admin/settings/ThemeSourceExplorer';
import { MConfigFrame } from './ConfigParts';
import { MButton, MChip, MSwitch } from './parts';

type Theme = { id: PublicThemeID; name?: string; variant?: boolean };

/** Themes in Meridian: theme cards, the profile option, theme packs and the code. */
export function MeridianThemes({ config }: { config: ConfigState }) {
  const { t, locale } = useI18n();
  useMeridianCrumbs([{ label: t('owner.themes') }]);
  const [inspect, setInspect] = useState<{ id: PublicThemeID; trigger: HTMLElement }>();
  const gallery = useResource<{ items: Theme[]; store_available: boolean }>(
    '/api/v1/settings/theme-gallery?version=' + config.catalogVersion,
  );
  const packs = useThemePacks(config.setCSRF, () => config.setCatalogVersion((n) => n + 1));
  const working = config.working as SiteSettings | undefined;
  const saved = config.base?.snapshot as SiteSettings | undefined;
  const staged = working?.public_theme ?? 'classic';
  const applied = saved?.public_theme ?? 'classic';
  const name = (theme: Theme) => theme.name || t('publicTheme.' + theme.id);
  const kind = (theme: Theme) =>
    theme.variant
      ? t('meridian.themeVariant')
      : theme.id.startsWith('pack-')
        ? t('meridian.themePack')
        : t('meridian.themeBuiltin');
  const items = gallery.data?.items ?? [];
  const inspected = items.find((theme) => theme.id === inspect?.id);
  return (
    <MConfigFrame
      config={config}
      title={t('owner.themes')}
      description={t('workspace.themesHelp')}
      saveLabel={t('meridian.saveTheme')}
    >
      {working && (
        <div className="m-themes">
          <div className="m-cards-grid">
            {items.map((theme) => {
              const live = theme.id === applied;
              const chosen = theme.id === staged;
              return (
                <article className="m-tile" key={theme.id} data-active={chosen || undefined}>
                  <div className="m-theme-art" aria-hidden="true" data-theme={theme.id}>
                    <span>{name(theme).slice(0, 1)}</span>
                  </div>
                  <div>
                    <strong dir="auto">
                      {name(theme)} {live && <MChip tone="ok">{t('meridian.live')}</MChip>}
                      {chosen && !live && <MChip tone="info">{t('meridian.staged')}</MChip>}
                    </strong>
                    <small>{kind(theme)}</small>
                    <div className="m-tile-foot m-row-actions">
                      {/* Every card keeps the same actions, so choosing one never reflows the grid. */}
                      <MButton
                        size="sm"
                        icon={chosen ? 'check' : undefined}
                        disabled={chosen}
                        onClick={() => config.edit({ ...working, public_theme: theme.id })}
                      >
                        {t(chosen ? 'meridian.themeSelected' : 'meridian.useTheme')}
                      </MButton>
                      <a
                        className="m-btn m-btn-sm m-btn-quiet"
                        href={`/${locale}/admin/settings/theme-preview?theme=${encodeURIComponent(theme.id)}`}
                        target="_blank"
                        rel="noopener"
                      >
                        {t('owner.preview')}
                      </a>
                      <MButton
                        size="sm"
                        tone="quiet"
                        icon="code"
                        aria-expanded={inspect?.id === theme.id}
                        onClick={(event) =>
                          setInspect(
                            inspect?.id === theme.id
                              ? undefined
                              : { id: theme.id, trigger: event.currentTarget },
                          )
                        }
                      >
                        {t('meridian.readCode')}
                      </MButton>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          {gallery.error && (
            <p className="m-notice" data-tone="bad" role="alert">
              {t('public.error')}
            </p>
          )}
          <div className="m-grid m-themes-grid">
            <section className="m-widget" data-size="half" aria-labelledby="m-theme-profile">
              <header className="m-w-head">
                <h2 id="m-theme-profile">
                  <Icon name="user" size={18} />
                  {t('meridian.profileModule')}
                </h2>
              </header>
              <div className="m-w-body">
                <div className="m-switch-row">
                  <div>
                    <strong>{t('themeProfile.enable')}</strong>
                    <small>{t('themeProfile.help')}</small>
                  </div>
                  <MSwitch
                    checked={working.theme_profile?.[staged] ?? staged === 'classic'}
                    label={t('themeProfile.enable')}
                    onChange={(on) =>
                      config.edit({
                        ...working,
                        theme_profile: { ...working.theme_profile, [staged]: on },
                      })
                    }
                  />
                </div>
              </div>
            </section>
            <section className="m-widget" data-size="half" aria-labelledby="m-theme-packs">
              <header className="m-w-head">
                <h2 id="m-theme-packs">
                  <Icon name="transfer" size={18} />
                  {t('themePacks.title')}
                </h2>
              </header>
              <div className="m-w-body m-w-flush">
                <p className="m-muted-line m-pack-help">{t('themePacks.help')}</p>
                {packs.resource.data && !packs.resource.data.items.length && (
                  <p className="m-empty">{t('themePacks.empty')}</p>
                )}
                <ul className="m-list">
                  {packs.resource.data?.items.map((pack) => (
                    <li key={pack.id}>
                      <span className="m-ico">
                        <Icon name="palette" size={16} />
                      </span>
                      <div>
                        <strong dir="auto">{pack.candidate_name || pack.name || pack.id}</strong>
                        <small>
                          <bdi dir="ltr">{pack.id}</bdi> · {t('plugins.state.' + pack.state)}
                        </small>
                      </div>
                      <span className="m-row-actions">
                        {pack.candidate_checksum && (
                          <MButton
                            size="sm"
                            disabled={packs.busy}
                            onClick={() => void packs.changeApproval(pack, 'approve')}
                          >
                            {t(pack.revision ? 'plugins.reapprove' : 'themePacks.approve')}
                          </MButton>
                        )}
                        {pack.revision && (
                          <MButton
                            size="sm"
                            tone="danger"
                            disabled={packs.busy}
                            onClick={() => void packs.changeApproval(pack, 'remove')}
                          >
                            {t('themePacks.remove')}
                          </MButton>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
                {packs.notice && (
                  <p className="m-muted-line m-pack-help" role="status">
                    {t(packs.notice)}
                  </p>
                )}
              </div>
            </section>
          </div>
          {inspect && inspected && (
            <section className="m-widget m-theme-code" aria-label={t('meridian.readCode')}>
              <ThemeSourceExplorer
                key={inspected.id}
                id={inspected.id}
                name={name(inspected)}
                initialView="home"
                storeAvailable={!!gallery.data?.store_available}
                version={config.base?.version ?? 0}
                catalogVersion={config.catalogVersion}
                onClose={() => {
                  inspect.trigger.focus();
                  setInspect(undefined);
                }}
              />
            </section>
          )}
        </div>
      )}
    </MConfigFrame>
  );
}
