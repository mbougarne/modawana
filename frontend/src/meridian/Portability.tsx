import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { transferArchive } from '../features/owner/Portability';
import { NotionImport } from '../features/owner/NotionImport';
import { BackupReceipt } from '../features/owner/BackupReceipt';
import { MButton } from './parts';

/** Import and export in Meridian: the content archive, Notion and backups. */
export function MeridianPortability({ csrf }: { csrf: string }) {
  const { t, locale } = useI18n();
  useMeridianCrumbs([{ label: t('owner.transfer') }]);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#notion-import') {
      document.getElementById('notion-import-title')?.focus();
    }
  }, [hash]);
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function transfer(importing: boolean) {
    if (busy || (importing && !file)) {
      return;
    }
    if (importing && !window.confirm(t('transfer.confirm'))) {
      return;
    }
    setBusy(true);
    setNotice('');
    setNotice(await transferArchive(importing, file, csrf));
    setBusy(false);
  }
  return (
    <div className="m-portability">
      <div className="m-page-head">
        <div>
          <h1>{t('owner.transfer')}</h1>
          <p>{t('workspace.transferHelp')}</p>
        </div>
      </div>
      {notice && (
        <p
          className="m-notice"
          role="status"
          data-tone={
            notice === 'transfer.imported' || notice === 'transfer.exported' ? 'ok' : 'bad'
          }
        >
          {t(notice)}{' '}
          {notice === 'transfer.reauth' && (
            <Link to={`/${locale}/admin/security`}>{t('owner.security')}</Link>
          )}
        </p>
      )}
      <div className="m-grid">
        <section className="m-widget" data-size="half" aria-labelledby="m-export">
          <header className="m-w-head">
            <h2 id="m-export">
              <Icon name="transfer" size={18} />
              {t('notion.blogArchive')}
            </h2>
          </header>
          <div className="m-w-body m-transfer">
            <p className="m-muted-line">{t('transfer.help')}</p>
            <MButton
              tone="primary"
              disabled={busy}
              icon="upload"
              onClick={() => void transfer(false)}
            >
              {t('transfer.export')}
            </MButton>
          </div>
        </section>
        <section className="m-widget" data-size="half" aria-labelledby="m-import">
          <header className="m-w-head">
            <h2 id="m-import">
              <Icon name="upload" size={18} />
              {t('transfer.import')}
            </h2>
          </header>
          <div className="m-w-body m-transfer">
            <p className="m-muted-line">{t('transfer.empty')}</p>
            <label className="m-dropzone">
              <input
                type="file"
                className="m-sr-only"
                accept=".zip,application/zip"
                disabled={busy}
                onChange={(event) => {
                  const selected = event.target.files?.[0];
                  if (selected && selected.size > 256 * 1024 * 1024) {
                    setNotice('transfer.size');
                    setFile(undefined);
                  } else {
                    setFile(selected);
                  }
                }}
              />
              <Icon name="upload" size={18} />
              <span dir="auto">{file ? file.name : t('workspace.zipHelp')}</span>
            </label>
            <MButton disabled={busy || !file} onClick={() => void transfer(true)}>
              {t('transfer.import')}
            </MButton>
          </div>
        </section>
        <section className="m-widget m-shared-panel" aria-label={t('meridian.backups')}>
          <div className="m-w-body">
            <BackupReceipt />
          </div>
        </section>
        <section className="m-widget m-shared-panel" aria-label="Notion">
          <div className="m-w-body">
            <NotionImport csrf={csrf} />
          </div>
        </section>
      </div>
    </div>
  );
}
