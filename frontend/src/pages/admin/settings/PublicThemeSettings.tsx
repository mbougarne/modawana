import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Label, useI18n } from '@ui';
import type { PublicThemeID, SiteSettings } from '../../../api/configuration';
import { authenticatedTransfer } from '../../../features/auth/reauthenticate';
import { usePublicConfiguration } from '../../../features/configuration/PublicConfiguration';
import { Section } from '../../../features/configuration/controls';
import { useFieldIssue } from '../../../features/configuration/ValidationIssues';
import { useResource } from '../../public/api';
import { useThemeVariants } from './ThemeVariants';

export const builtinThemes = ['classic', 'folio', 'studio'] as const;
const packsPath = '/api/v1/settings/theme-packs';

type ThemePack = {
  id: `pack-${string}`;
  name: string;
  revision: string;
  state: 'available' | 'installed' | 'changed' | 'missing' | 'invalid';
  candidate_name?: string;
  candidate_checksum?: string;
};

/** Theme packs: the list and approving or removing a pack, shared by admin themes. */
export function useThemePacks(onCSRF: (csrf: string) => void, onPacksChange?: () => void) {
  const { t } = useI18n();
  const { refresh } = usePublicConfiguration();
  const resource = useResource<{ items: ThemePack[] }>(packsPath);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function changeApproval(pack: ThemePack, action: 'approve' | 'remove') {
    if (busy) {
      return;
    }
    if (action === 'remove' && !window.confirm(t('themePacks.removeConfirm'))) {
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const response = await authenticatedTransfer(
        `${packsPath}/${pack.id}/${action}`,
        {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            expected_revision: pack.revision,
            expected_checksum: pack.candidate_checksum,
          }),
        },
        (session) => {
          if (session.csrf) {
            onCSRF(session.csrf);
          }
        },
      );
      if (response.ok) {
        setNotice('themePacks.saved');
        resource.retry();
        onPacksChange?.();
        void refresh();
      } else if (response.status === 409) {
        setNotice('themePacks.conflict');
        resource.retry();
        onPacksChange?.();
      } else {
        setNotice('themePacks.failed');
      }
    } catch {
      setNotice('themePacks.failed');
    } finally {
      setBusy(false);
    }
  }

  return { resource, busy, notice, changeApproval };
}

export type { ThemePack };

export function PublicThemeSettings({
  value,
  saved,
  onChange,
  onCSRF,
  sitePreview = false,
  onPacksChange,
  catalogVersion = 0,
  profile,
  onProfileChange,
}: {
  value?: PublicThemeID;
  saved?: PublicThemeID;
  onChange: (choice: PublicThemeID) => void;
  onCSRF: (csrf: string) => void;
  sitePreview?: boolean;
  onPacksChange?: () => void;
  catalogVersion?: number;
  profile?: SiteSettings['theme_profile'];
  onProfileChange: (value: SiteSettings['theme_profile']) => void;
}) {
  const { t, locale } = useI18n();
  const { resource, busy, notice, changeApproval } = useThemePacks(onCSRF, onPacksChange);
  const variants = useThemeVariants(catalogVersion);
  const selected = value ?? 'classic';
  const themeIssue = useFieldIssue('public_theme');
  const items = resource.data?.items ?? [];
  const available = items.filter((pack) => pack.state === 'installed');
  const availableVariants = variants.data?.items.filter((variant) => variant.available) ?? [];
  const baseTheme =
    availableVariants.find((variant) => variant.id === selected)?.base_id ?? selected;
  const defaultProfile = baseTheme === 'classic';
  const unavailable =
    (selected.startsWith('pack-') && !available.some((pack) => pack.id === selected)) ||
    (selected.startsWith('variant-') &&
      !availableVariants.some((variant) => variant.id === selected));
  const usingFallback =
    (saved?.startsWith('pack-') && resource.data && !available.some((pack) => pack.id === saved)) ||
    (saved?.startsWith('variant-') &&
      variants.data &&
      !availableVariants.some((variant) => variant.id === saved));

  return (
    <Section name="config.publicAppearance">
      <div className="config-theme-picker">
        <label className="config-field">
          <Label name="config.publicTheme" />
          <select
            {...themeIssue}
            value={selected}
            onChange={(event) => onChange(event.target.value as PublicThemeID)}
          >
            {builtinThemes.map((theme) => (
              <option key={theme} value={theme}>
                {t('publicTheme.' + theme)}
              </option>
            ))}
            {available.map((pack) => (
              <option key={pack.id} value={pack.id}>
                {pack.name}
              </option>
            ))}
            {availableVariants.map((variant) => (
              <option key={variant.id} value={variant.id}>
                {variant.name}
              </option>
            ))}
            {unavailable && (
              <option value={selected} disabled>
                {selected}
              </option>
            )}
          </select>
        </label>
        {!sitePreview && !unavailable && (
          <a
            className="vb-btn vb-btn-secondary vb-btn-sm"
            href={`/${locale}/admin/settings/theme-preview?theme=${encodeURIComponent(selected)}`}
            target="_blank"
            rel="noopener"
          >
            {t('config.previewPublicTheme')}
          </a>
        )}
      </div>
      {!unavailable && (
        <div className="config-field">
          <label>
            <input
              type="checkbox"
              checked={profile?.[selected] ?? defaultProfile}
              onChange={(event) =>
                onProfileChange({ ...profile, [selected]: event.target.checked })
              }
            />{' '}
            {t('themeProfile.enable')}
          </label>
          <p className="vb-help">{t('themeProfile.help')}</p>
          {!sitePreview && (
            <Link className="vb-link" to={`/${locale}/admin/profile`}>
              {t('themeProfile.edit')}
            </Link>
          )}
        </div>
      )}
      {usingFallback && <p role="status">{t('themePacks.fallback')}</p>}
      {!sitePreview && (
        <>
          <h3>
            <Label name="themePacks.title" />
          </h3>
          <p>{t('themePacks.help')}</p>
          {resource.loading && <p role="status">{t('public.loading')}</p>}
          {resource.error && (
            <p role="alert">
              {t('public.error')}{' '}
              <Button type="button" variant="quiet" onClick={resource.retry}>
                {t('public.retry')}
              </Button>
            </p>
          )}
          {resource.data && items.length === 0 && <p>{t('themePacks.empty')}</p>}
          {items.map((pack) => (
            <div key={pack.id} className="config-field">
              <strong dir="auto">{pack.candidate_name || pack.name || pack.id}</strong>
              <span className="vb-meta">
                <bdi>{pack.id}</bdi> · {t('plugins.state.' + pack.state)}
              </span>
              {pack.candidate_checksum && (
                <span>
                  <code dir="ltr">{pack.candidate_checksum.slice(0, 12)}</code>
                </span>
              )}
              <div className="owner-fields">
                {pack.candidate_checksum && (
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => changeApproval(pack, 'approve')}
                  >
                    {t(pack.revision ? 'plugins.reapprove' : 'themePacks.approve')}
                  </Button>
                )}
                {pack.revision && (
                  <Button
                    type="button"
                    variant="quiet"
                    disabled={busy}
                    onClick={() => changeApproval(pack, 'remove')}
                  >
                    {t('themePacks.remove')}
                  </Button>
                )}
              </div>
            </div>
          ))}
          {notice && <p role="status">{t(notice)}</p>}
        </>
      )}
    </Section>
  );
}
