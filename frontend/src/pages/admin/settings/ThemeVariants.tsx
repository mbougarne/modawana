import { useEffect, useRef, useState } from 'react';
import { Button, useI18n } from '@ui';
import type {
  PublicThemeID,
  ThemeVariant,
  ThemeVariantDefinition,
} from '../../../api/configuration';
import { AuthError, call, requestErrorKey } from '../../../features/auth/api';
import { useResource } from '../../public/api';

export const themeVariantsPath = '/settings/theme-variants';

export function useThemeVariants(catalogVersion: number) {
  return useResource<{ items: ThemeVariant[] }>(
    '/api/v1' + themeVariantsPath + '?catalog=' + catalogVersion,
  );
}

const widths = ['narrow', 'standard', 'wide'] as const;

export function ThemeVariants({
  fork,
  catalogVersion,
  applied,
  csrf,
  onCreated,
}: {
  fork?: ThemeVariantDefinition;
  catalogVersion: number;
  applied: PublicThemeID;
  csrf: string;
  onCreated: (variant: ThemeVariant) => void;
}) {
  const { t } = useI18n();
  const variants = useThemeVariants(catalogVersion);
  const [draft, setDraft] = useState<ThemeVariantDefinition>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ key: string; error?: boolean }>();
  const nameInput = useRef<HTMLInputElement>(null);
  const editing = !!draft;

  useEffect(() => {
    if (fork) {
      setDraft(fork);
      setNotice(undefined);
    }
  }, [fork]);

  useEffect(() => {
    if (editing) {
      nameInput.current?.focus();
    }
  }, [editing, fork]);

  function baseLabel(id: PublicThemeID) {
    return id.startsWith('pack-') ? id : t('publicTheme.' + id);
  }

  async function save(definition: unknown) {
    setBusy(true);
    setNotice(undefined);
    try {
      const variant = await call<ThemeVariant>(themeVariantsPath, 'POST', definition, csrf);
      setDraft(undefined);
      setNotice({ key: 'themeVariant.saved' });
      onCreated(variant);
    } catch (error) {
      setNotice({
        key:
          error instanceof AuthError && error.code === 'revision_conflict'
            ? 'themeVariant.baseUnavailable'
            : requestErrorKey(error),
        error: true,
      });
    } finally {
      setBusy(false);
    }
  }

  async function importFile(file?: File) {
    if (!file) {
      return;
    }
    try {
      if (file.size > 8192) {
        throw new Error('Theme variant file too large');
      }
      await save(JSON.parse(await file.text()));
    } catch {
      setNotice({ key: 'themeVariant.fileInvalid', error: true });
    }
  }

  return (
    <section className="theme-source" aria-labelledby="theme-variants-title">
      <h3 id="theme-variants-title">{t('themeVariant.title')}</h3>
      <p>{t('themeVariant.help')}</p>
      {variants.error && (
        <p role="alert">
          {t('public.error')}{' '}
          <Button variant="quiet" onClick={variants.retry}>
            {t('public.retry')}
          </Button>
        </p>
      )}
      {notice && <p role={notice.error ? 'alert' : 'status'}>{t(notice.key)}</p>}
      {draft && (
        <div className="theme-variant-draft">
          <p>
            {t('themeVariant.base')} <bdi>{baseLabel(draft.base_id)}</bdi>{' '}
            <code dir="ltr">{draft.base_digest}</code>
          </p>
          <div className="theme-variant-fields">
            <label className="config-field">
              <span>{t('themeVariant.name')}</span>
              <input
                ref={nameInput}
                type="text"
                maxLength={120}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
            <label className="config-field">
              <span id="theme-variant-width-label">{t('themeVariant.width')}</span>
              <select
                aria-labelledby="theme-variant-width-label"
                value={draft.article_width ?? ''}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    article_width: (event.target.value ||
                      undefined) as ThemeVariantDefinition['article_width'],
                  })
                }
              >
                <option value="">{t('themeVariant.inherit')}</option>
                {widths.map((width) => (
                  <option key={width} value={width}>
                    {t('themeVariant.width.' + width)}
                  </option>
                ))}
              </select>
            </label>
            <label className="config-field">
              <span id="theme-variant-cards-label">{t('themeVariant.cards')}</span>
              <select
                aria-labelledby="theme-variant-cards-label"
                value={draft.store_cards ?? ''}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    store_cards: event.target.value === 'list' ? 'list' : undefined,
                  })
                }
              >
                <option value="">{t('themeVariant.inherit')}</option>
                <option value="list">{t('themeVariant.cards.list')}</option>
              </select>
            </label>
          </div>
          <div className="theme-variant-actions">
            <Button
              disabled={busy || !draft.name.trim() || (!draft.article_width && !draft.store_cards)}
              onClick={() => void save({ ...draft, name: draft.name.trim() })}
            >
              {t('themeVariant.save')}
            </Button>
            <Button variant="quiet" disabled={busy} onClick={() => setDraft(undefined)}>
              {t('themeVariant.cancel')}
            </Button>
          </div>
        </div>
      )}
      {!!variants.data?.items.length && (
        <ul className="theme-variant-list">
          {variants.data.items.map((variant) => (
            <li key={variant.id}>
              <strong dir="auto">{variant.name}</strong>
              <p className="vb-meta">
                {t('themeVariant.base')} <bdi>{baseLabel(variant.base_id)}</bdi>{' '}
                <code dir="ltr">{variant.base_digest.slice(0, 12)}</code>
                {' · '}
                {t(
                  variant.available
                    ? variant.id === applied
                      ? 'themeCompare.live'
                      : 'themeVariant.draft'
                    : 'themeVariant.baseUnavailable',
                )}
              </p>
              <p className="vb-meta">
                {t('themeVariant.width')}{' '}
                {t(
                  variant.article_width
                    ? 'themeVariant.width.' + variant.article_width
                    : 'themeVariant.inherit',
                )}
                {' · '}
                {t('themeVariant.cards')}{' '}
                {t(variant.store_cards ? 'themeVariant.cards.list' : 'themeVariant.inherit')}
              </p>
              <div className="theme-variant-actions">
                <Button
                  variant="quiet"
                  href={'/api/v1' + themeVariantsPath + '/' + variant.id + '/export'}
                >
                  {t('themeVariant.export')}
                </Button>
                <Button
                  variant="quiet"
                  disabled={busy || !variant.available}
                  onClick={() => {
                    const { id: _id, available: _available, ...definition } = variant;
                    setDraft(definition);
                    setNotice(undefined);
                  }}
                >
                  {t('themeVariant.restore')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <label className="config-field">
        <span>{t('themeVariant.import')}</span>
        <input
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            void importFile(file);
          }}
        />
      </label>
    </section>
  );
}
