import { authenticatedTransfer } from '../auth/reauthenticate';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button, useI18n } from '@ui';
import { OwnerPageHeading } from './OwnerWorkspace';
import { useAdminTheme } from './OwnerAppearance';
import { MeridianPortability } from '../../meridian/Portability';
import { FileDropInput } from '../../../../ui/src/components/FileDropInput';
import { NotionImport } from './NotionImport';
import { BackupReceipt } from './BackupReceipt';

/** Exports or imports the content archive; returns the notice to show. */
export async function transferArchive(importing: boolean, file: File | undefined, csrf: string) {
  try {
    const response = await authenticatedTransfer(
      '/api/v1/portability/' + (importing ? 'import' : 'export'),
      {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'X-CSRF-Token': csrf, 'Content-Type': 'application/zip' },
        body: importing ? file : undefined,
      },
    );
    if (!response.ok) {
      return response.status === 401 || response.status === 403
        ? 'transfer.reauth'
        : response.status === 409
          ? 'transfer.empty'
          : 'transfer.failed';
    }
    if (importing) {
      return 'transfer.imported';
    }
    const url = URL.createObjectURL(await response.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = 'blog-content.zip';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'transfer.exported';
  } catch (error) {
    return error instanceof DOMException ? 'transfer.reauth' : 'transfer.failed';
  }
}

export function Portability({ csrf }: { csrf: string }) {
  return useAdminTheme() === 'meridian' ? (
    <MeridianPortability csrf={csrf} />
  ) : (
    <ClassicPortability csrf={csrf} />
  );
}

function ClassicPortability({ csrf }: { csrf: string }) {
  const { t, locale } = useI18n();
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
    <>
      <OwnerPageHeading title={t('owner.transfer')} description={t('workspace.transferHelp')} />
      <BackupReceipt />
      <NotionImport csrf={csrf} />
      <section className="owner-panel owner-form">
        <h2>{t('notion.blogArchive')}</h2>
        <p>{t('transfer.help')}</p>
        <p>
          <a href={`/${locale}/admin/security`}>{t('transfer.reauth')}</a>
        </p>
        <Button disabled={busy} onClick={() => transfer(false)}>
          {t('transfer.export')}
        </Button>
        <h2>{t('transfer.import')}</h2>
        <p>{t('transfer.empty')}</p>
        <FileDropInput
          label={t('transfer.file')}
          help={t('workspace.zipHelp')}
          accept=".zip,application/zip"
          disabled={busy}
          onFile={(selected) => {
            if (selected.size > 256 * 1024 * 1024) {
              setNotice('transfer.size');
              setFile(undefined);
            } else {
              setFile(selected);
            }
          }}
        />
        {file && (
          <p className="vb-meta" dir="auto">
            {file.name}
          </p>
        )}
        <Button disabled={busy || !file} onClick={() => transfer(true)}>
          {t('transfer.import')}
        </Button>
        {notice && (
          <p
            role="status"
            className="workspace-alert"
            data-tone={
              notice === 'transfer.imported' || notice === 'transfer.exported'
                ? 'success'
                : 'warning'
            }
          >
            {t(notice)}
          </p>
        )}
      </section>
    </>
  );
}
