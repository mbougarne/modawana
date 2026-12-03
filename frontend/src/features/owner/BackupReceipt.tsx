import { useI18n } from '@ui';
import { useResource } from '../../pages/public/api';

interface Receipt {
  release: string;
  snapshot_started_at: number;
  verified_at: number;
  age_seconds: number;
  stale: boolean;
  restore?: {
    verified_at: number;
    elapsed_seconds: number;
    data_loss_window_seconds: number;
    reconnect: string[];
  };
}

function ReceiptDetails({ receipt }: { receipt: Receipt }) {
  const { t, date, locale } = useI18n();
  const asTime = (seconds: number) => {
    const iso = new Date(seconds * 1000).toISOString();
    return <time dateTime={iso}>{date(iso, { dateStyle: 'medium', timeStyle: 'short' })}</time>;
  };
  const duration = (seconds: number) => {
    const units = [
      ['day', 86400],
      ['hour', 3600],
      ['minute', 60],
      ['second', 1],
    ] as const;
    const parts: string[] = [];
    for (const [unit, size] of units) {
      const value = Math.floor(seconds / size);
      seconds %= size;
      if (value || (unit === 'second' && !parts.length)) {
        parts.push(new Intl.NumberFormat(locale, { style: 'unit', unit }).format(value));
      }
    }
    return new Intl.ListFormat(locale).format(parts);
  };
  const drill = receipt.restore;
  return (
    <>
      {receipt.stale && <p>{t('backupReceipt.stale')}</p>}
      <dl>
        <dt>{t('backupReceipt.copyVerified')}</dt>
        <dd>{asTime(receipt.verified_at)}</dd>
        <dt>{t('backupReceipt.release')}</dt>
        <dd className="backup-receipt-release">
          <code dir="ltr">{receipt.release}</code>
        </dd>
        <dt>{t('backupReceipt.snapshot')}</dt>
        <dd>{asTime(receipt.snapshot_started_at)}</dd>
        <dt>{t('backupReceipt.age')}</dt>
        <dd>{duration(receipt.age_seconds)}</dd>
        {drill && (
          <>
            <dt>{t('backupReceipt.restoreVerified')}</dt>
            <dd>{asTime(drill.verified_at)}</dd>
            <dt>{t('backupReceipt.elapsed')}</dt>
            <dd>{duration(drill.elapsed_seconds)}</dd>
            <dt>{t('backupReceipt.drillLoss')}</dt>
            <dd>{duration(drill.data_loss_window_seconds)}</dd>
            <dt>{t('backupReceipt.reconnect')}</dt>
            <dd>
              <ul>
                {drill.reconnect.map((service) => (
                  <li key={service}>{t('backupReceipt.service.' + service)}</li>
                ))}
              </ul>
            </dd>
          </>
        )}
      </dl>
      {!drill && <p>{t('backupReceipt.untested')}</p>}
    </>
  );
}

export function BackupReceipt() {
  const { t } = useI18n();
  const { data, error, loading, retry } = useResource<{
    latest: Receipt | null;
    last_restore: Receipt | null;
  }>('/api/v1/owner/backup-receipt');
  return (
    <section className="owner-panel owner-form" aria-labelledby="backup-receipt">
      <h2 id="backup-receipt">{t('backupReceipt.title')}</h2>
      {loading && <p role="status">{t('public.loading')}</p>}
      {error && (
        <div role="alert">
          <p>{t('public.error')}</p>
          <button className="vb-btn vb-btn-secondary" onClick={retry}>
            {t('public.retry')}
          </button>
        </div>
      )}
      {data && (
        <>
          <p>{t('backupReceipt.attested')}</p>
          {data.latest ? (
            <>
              <h3>{t('backupReceipt.latest')}</h3>
              <ReceiptDetails receipt={data.latest} />
            </>
          ) : (
            <p>{t('backupReceipt.empty')}</p>
          )}
          {data.last_restore && (
            <>
              <h3>{t('backupReceipt.lastRestore')}</h3>
              <ReceiptDetails receipt={data.last_restore} />
            </>
          )}
        </>
      )}
    </section>
  );
}
