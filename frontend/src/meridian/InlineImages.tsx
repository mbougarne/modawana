import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import type { MediaRecord } from '../api/contracts';
import { useResource } from '../pages/public/api';

/**
 * The owner's most recent images as a quick picker, with a link to the full
 * media library for uploads and older files.
 */
export function InlineImages({
  label,
  selected,
  pick,
  more,
  none,
}: {
  label: string;
  selected: string | undefined;
  pick: (id: string) => void;
  more: () => void;
  none?: () => void;
}) {
  const { t } = useI18n();
  const list = useResource<{ items: MediaRecord[] }>('/api/v1/media?kind=image&cursor=');
  const images = (list.data?.items ?? []).filter((item) => item.kind === 'image').slice(0, 11);
  return (
    <div className="m-inline-images" role="group" aria-label={label}>
      {none && (
        <button
          type="button"
          className="m-inline-image m-inline-image-none"
          aria-pressed={!selected}
          onClick={none}
        >
          {t('meridian.design.noImage')}
        </button>
      )}
      {images.map((image) => (
        <button
          key={image.id}
          type="button"
          className="m-inline-image"
          aria-pressed={selected === image.id}
          aria-label={image.filename}
          title={image.filename}
          onClick={() => pick(image.id)}
        >
          <img src={image.url} alt="" loading="lazy" />
        </button>
      ))}
      <button type="button" className="m-inline-image m-inline-image-more" onClick={more}>
        {t('meridian.design.moreImages')}
      </button>
    </div>
  );
}
