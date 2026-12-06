import { Button, useI18n } from '@ui';
import { useResource } from '../../pages/public/api';
import styles from './auth.module.css';

export interface RecoveryState {
  maintenance: boolean;
  staff: boolean;
  publisher: boolean;
  social: boolean;
  editorial: boolean;
  plugins: boolean;
  store: boolean;
  payment_review: boolean;
  checkout_enabled: boolean;
}

/** The services that need attention after a restore, shared by every admin theme. */
export function useRecoveryChecklist() {
  return useResource<RecoveryState | null>('/api/v1/owner/recovery-checklist');
}

/** Label keys for the restored services that still need the owner. */
export function recoveryServiceKeys(data: RecoveryState) {
  return [
    data.staff && 'backupReceipt.service.staff',
    data.publisher && 'maintenance.publisher',
    data.social && 'maintenance.social',
    data.editorial && 'backupReceipt.service.editorial',
    data.plugins && 'maintenance.plugins',
    data.store &&
      (data.payment_review
        ? 'maintenance.paymentReview'
        : data.checkout_enabled
          ? 'maintenance.checkoutActive'
          : 'maintenance.checkoutEnable'),
  ].filter((key): key is string => !!key);
}

export function RecoveryChecklist() {
  const { t } = useI18n();
  const { data, error, retry } = useRecoveryChecklist();
  if (error) {
    return (
      <section className={styles.panel} aria-labelledby="recovery-checklist">
        <h2 id="recovery-checklist">{t('maintenance.checklist')}</h2>
        <p role="alert">{t('public.error')}</p>
        <Button onClick={retry}>{t('public.retry')}</Button>
      </section>
    );
  }
  if (!data) {
    return null;
  }
  return (
    <section className={styles.panel} aria-labelledby="recovery-checklist">
      <h2 id="recovery-checklist">{t('maintenance.checklist')}</h2>
      <p role="status">{t(data.maintenance ? 'maintenance.paused' : 'maintenance.resumed')}</p>
      <ul className={styles.checklist}>
        <li>
          <a href="#owner-passkeys">{t('maintenance.owner')}</a>
        </li>
        <li>
          <a href="#offline-recovery-codes">{t('auth.codesCheckStore')}</a>
        </li>
        {data.maintenance && (
          <li>
            {t('maintenance.resumeCommand')} <code dir="ltr">blog resume</code>
          </li>
        )}
        {data.staff && <li>{t('backupReceipt.service.staff')}</li>}
        {data.publisher && <li>{t('maintenance.publisher')}</li>}
        {data.social && <li>{t('maintenance.social')}</li>}
        {data.editorial && <li>{t('backupReceipt.service.editorial')}</li>}
        {data.plugins && <li>{t('maintenance.plugins')}</li>}
        {data.store && (
          <li>
            {t(
              data.payment_review
                ? 'maintenance.paymentReview'
                : data.checkout_enabled
                  ? 'maintenance.checkoutActive'
                  : 'maintenance.checkoutEnable',
            )}
          </li>
        )}
      </ul>
    </section>
  );
}
