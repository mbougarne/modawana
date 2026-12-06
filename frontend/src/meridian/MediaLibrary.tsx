import { useState } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../ui/src/components/Icon';
import {
  useMediaLibrary,
  type MediaLibraryProps,
  type UsedMedia,
} from '../features/owner/MediaLibrary';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { MButton, MChip } from './parts';

const kinds = ['', 'image', 'video', 'pdf', 'captions'] as const;
const icons: Record<UsedMedia['kind'], IconName> = {
  image: 'image',
  video: 'video',
  pdf: 'page',
  captions: 'quote',
};

/** The Meridian media library: filter, drop zone, grid and the selected file. */
export function MeridianMediaLibrary(props: MediaLibraryProps & { page?: boolean }) {
  const { t, locale, date } = useI18n();
  const media = useMediaLibrary(props);
  const [chosen, setChosen] = useState<string>();
  const [copied, setCopied] = useState(false);
  const items = media.list.data?.items ?? [];
  const selected = items.find((item) => item.id === chosen) ?? items[0];
  const accept = media.imageOnly
    ? media.imageTypes
    : media.imageTypes + ',video/mp4,video/webm,text/vtt,application/pdf';
  const upload = (
    <label className="m-btn m-btn-primary">
      <input
        type="file"
        className="m-sr-only"
        accept={accept}
        disabled={media.busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            void media.send(file);
          }
          event.target.value = '';
        }}
      />
      <Icon name="plus" size={16} />
      {t('owner.upload')}
    </label>
  );
  return (
    <div className={'m-media' + (props.page ? ' m-media-page' : ' m-media-embedded')}>
      {props.page && (
        <div className="m-page-head">
          <div>
            <h1>{t('owner.media')}</h1>
            <p>{t('workspace.mediaHelp')}</p>
          </div>
          <div className="m-quick">{upload}</div>
        </div>
      )}
      <div className="m-grid">
        <section
          className="m-widget"
          data-size={props.page ? 'wide' : 'full'}
          aria-label={t('owner.media')}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            const file = event.dataTransfer.files[0];
            if (file) {
              void media.send(file);
            }
          }}
          onPaste={(event) => {
            const file = event.clipboardData.files[0];
            if (file) {
              event.preventDefault();
              event.stopPropagation();
              void media.send(file);
            }
          }}
        >
          {!media.imageOnly && (
            <div className="m-toolbar">
              <div className="m-tabs" role="group" aria-label={t('owner.mediaKind')}>
                {kinds.map((kind) => (
                  <button
                    key={kind || 'all'}
                    type="button"
                    aria-pressed={media.kind === kind}
                    onClick={() => {
                      media.setKind(kind);
                      media.setCursor('');
                    }}
                  >
                    {t(kind ? 'owner.' + kind : 'owner.all')}
                  </button>
                ))}
              </div>
              {!props.page && upload}
            </div>
          )}
          <div className="m-w-body">
            <label className="m-dropzone m-media-drop">
              <input
                type="file"
                className="m-sr-only"
                accept={accept}
                disabled={media.busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void media.send(file);
                  }
                  event.target.value = '';
                }}
              />
              <Icon name="image" size={18} />
              <span>{t('meridian.dropMedia')}</span>
            </label>
            {media.busy && (
              <div className="m-row-actions m-upload-progress">
                <progress value={media.percent} max={100} aria-label={t('owner.upload')} />
                <MButton size="sm" onClick={media.abort}>
                  {t('config.cancel')}
                </MButton>
              </div>
            )}
            {media.notice && (
              <p
                className="m-notice"
                role="status"
                data-tone={
                  ['owner.uploadFailed', 'owner.failed', 'owner.referenced'].includes(media.notice)
                    ? 'bad'
                    : ['owner.cancelled', 'owner.uploadBusy'].includes(media.notice)
                      ? undefined
                      : 'ok'
                }
              >
                {t(media.notice)}{' '}
                {media.file && !media.busy && (
                  <MButton size="sm" onClick={() => void media.send(media.file!)}>
                    {t('public.retry')}
                  </MButton>
                )}
              </p>
            )}
            {media.list.error && (
              <p className="m-notice" data-tone="bad" role="alert">
                {t('owner.failed')}
              </p>
            )}
            {media.list.data && !items.length && <p className="m-empty">{t('owner.empty')}</p>}
            <div className="m-media-grid" role="list">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="listitem"
                  className="m-media-item"
                  aria-pressed={item.id === selected?.id}
                  aria-label={item.filename}
                  title={item.filename}
                  onClick={() => setChosen(item.id)}
                >
                  {item.kind === 'image' ? (
                    <img src={item.url} alt="" loading="lazy" />
                  ) : (
                    <span className="m-media-file">
                      <Icon name={icons[item.kind]} size={22} />
                      <small dir="auto">{item.filename}</small>
                    </span>
                  )}
                </button>
              ))}
            </div>
            {media.list.data?.next_cursor && (
              <div className="m-table-foot">
                <MButton size="sm" onClick={() => media.setCursor(media.list.data!.next_cursor)}>
                  {t('public.more')}
                </MButton>
              </div>
            )}
          </div>
        </section>
        {selected && (
          <section
            className="m-widget"
            data-size={props.page ? 'narrow' : 'full'}
            aria-labelledby="m-media-detail"
          >
            <header className="m-w-head">
              <h2 id="m-media-detail">
                <Icon name={icons[selected.kind]} size={18} />
                {t('owner.details')}
              </h2>
            </header>
            <div className="m-w-body m-media-detail">
              {selected.kind === 'image' && <img src={selected.url} alt="" />}
              {selected.kind === 'video' && (
                <video src={selected.url} controls preload="metadata" />
              )}
              <dl className="m-facts">
                <dt>{t('meridian.file')}</dt>
                <dd dir="auto">{selected.filename}</dd>
                <dt>{t('meridian.size')}</dt>
                <dd>{t('owner.bytes', { n: selected.byte_size.toLocaleString(locale) })}</dd>
                {selected.width > 0 && (
                  <>
                    <dt>{t('meridian.dimensions')}</dt>
                    <dd>
                      <bdi dir="ltr">
                        {selected.width} × {selected.height}
                      </bdi>
                    </dd>
                  </>
                )}
                <dt>{t('meridian.usedOn')}</dt>
                <dd>{t('owner.references', { n: selected.retained_references ?? 0 })}</dd>
                <dt>{t('meridian.added')}</dt>
                <dd>{date(selected.created_at)}</dd>
              </dl>
              {selected.public_reuse && <MChip tone="warn">{t('owner.publicReuse')}</MChip>}
              <div className="m-row-actions">
                {props.onSelect && (
                  <MButton size="sm" tone="primary" onClick={() => props.onSelect!(selected)}>
                    {t('owner.select')}
                  </MButton>
                )}
                <a className="m-btn m-btn-sm" href={selected.url} target="_blank" rel="noreferrer">
                  {t('owner.openFile')}
                </a>
                <MButton
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(new URL(selected.url, window.location.href).href)
                      .then(() => setCopied(true));
                  }}
                >
                  {t(copied ? 'meridian.copied' : 'meridian.copyLink')}
                </MButton>
                <MButton size="sm" tone="danger" onClick={() => void media.remove(selected)}>
                  {t('config.remove')}
                </MButton>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/** The Media page in Meridian, with its breadcrumb. */
export function MeridianMediaPage({ csrf }: { csrf: string }) {
  const { t } = useI18n();
  useMeridianCrumbs([{ label: t('owner.media') }]);
  return <MeridianMediaLibrary csrf={csrf} page />;
}
