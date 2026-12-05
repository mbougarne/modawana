import { useState } from 'react';
import { Button, useI18n } from '@ui';

export function PageRevisionPreview({ href }: { href: string }) {
  const { t } = useI18n();
  const [width, setWidth] = useState<'full' | 'phone'>('full');

  return (
    <div className="page-revision-preview">
      <div className="block-preview-actions">
        <div className="owner-row" role="group" aria-label={t('pageBlocks.previewWidth')}>
          {(['full', 'phone'] as const).map((value) => (
            <Button
              key={value}
              type="button"
              variant={width === value ? 'secondary' : 'quiet'}
              aria-pressed={width === value}
              onClick={() => setWidth(value)}
            >
              {t(value === 'phone' ? 'sitePreview.phone' : 'pageBlocks.fullWidth')}
            </Button>
          ))}
        </div>
        <Button href={href} target="_blank" rel="noreferrer">
          {t('pageBlocks.openPreview')}
        </Button>
      </div>
      <div className="page-revision-canvas" data-width={width}>
        <iframe
          title={t('pageBlocks.previewFrame')}
          src={href + '?embedded=1'}
          sandbox="allow-same-origin"
          onLoad={(event) => {
            event.currentTarget.contentDocument
              ?.querySelectorAll('a[href]:not([href^="#"])')
              .forEach((link) => link.removeAttribute('href'));
          }}
        />
      </div>
    </div>
  );
}
