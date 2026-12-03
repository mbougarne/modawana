import { useState } from 'react';
import { Button, useI18n } from '@ui';

export function CopyStableKey({ value }: { value: string }) {
  const { t } = useI18n();
  const [feedback, setFeedback] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('button.copied');
    } catch {
      setFeedback('owner.copyKeyFailed');
    }
  }
  return (
    <details className="owner-key">
      <summary>{t('owner.integrationKey')}</summary>
      <div>
        <code dir="ltr">{value}</code>
        <Button type="button" variant="quiet" size="sm" onClick={() => void copy()}>
          {t('owner.copyKey')}
        </Button>
      </div>
      <span role="status">{feedback && t(feedback)}</span>
    </details>
  );
}
