import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import { isLocale, localeCodes } from '../../../ui/src/i18n/locales';
import type { StoreWorkspace } from '../api/store';
import type { MerchantOrder, Orders } from '../api/checkout';
import { useResource } from '../pages/public/api';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { CategoryEditor, SettingsEditor } from '../features/owner/StoreWorkspace';
import { CheckoutAdmin } from '../features/store/CheckoutAdmin';
import { OrderSummary } from '../features/store/OrderSummary';
import { MerchantHistory, MerchantOperations } from '../features/store/MerchantOperations';
import { PayPalOrderTools } from '../features/store/PayPalAdmin';
import { MButton, MChip } from './parts';

const tabs = ['products', 'orders', 'settings'] as const;
type Tab = (typeof tabs)[number];

/** The store in Meridian: products, orders and settings. */
export function MeridianStore({ csrf }: { csrf: string }) {
  const { t, locale } = useI18n();
  useMeridianCrumbs([{ label: t('owner.store') }]);
  const access = { csrf, root: '/owner/store' };
  const [params, setParams] = useSearchParams();
  const view = params.get('view');
  const tab: Tab = view === 'orders' ? 'orders' : view === 'checkout' ? 'settings' : 'products';
  const [language, setLanguage] = useState(locale);
  const [cursor, setCursor] = useState('');
  const workspace = useResource<StoreWorkspace>(
    '/api/v1/owner/store?' + new URLSearchParams({ locale: language, cursor }),
    false,
    false,
    true,
  );
  const orders = useResource<Orders>('/api/v1/owner/store/orders', false, false, true);
  const products = workspace.data?.products ?? [];
  const choose = (next: Tab) => {
    const query = new URLSearchParams(params);
    if (next === 'products') {
      query.delete('view');
    } else {
      query.set('view', next === 'orders' ? 'orders' : 'checkout');
    }
    setParams(query);
  };
  return (
    <div className="m-store">
      <div className="m-page-head">
        <div>
          <h1>{t('owner.store')}</h1>
          <p>{t('store.help')}</p>
        </div>
        <div className="m-quick">
          <Link
            className="m-btn m-btn-primary"
            to={`/${locale}/admin/store/new?language=${language}`}
          >
            <Icon name="plus" size={16} />
            {t('store.newProduct')}
          </Link>
        </div>
      </div>
      <div className="m-kpis">
        <div className="m-kpi">
          <span className="m-kpi-top">
            {t('store.products')}
            <Icon name="bag" size={16} />
          </span>
          <span className="m-kpi-value">
            {workspace.data ? products.length + (workspace.data.next ? '+' : '') : '—'}
          </span>
          <small>
            {t('meridian.storePublished', { n: products.filter((item) => item.published).length })}
          </small>
        </div>
        <div className="m-kpi">
          <span className="m-kpi-top">
            {t('checkout.orders')}
            <Icon name="mail" size={16} />
          </span>
          <span className="m-kpi-value">
            {orders.data ? orders.data.orders.length + (orders.data.next ? '+' : '') : '—'}
          </span>
          <small>{t('meridian.recentOrders')}</small>
        </div>
        <div className="m-kpi">
          <span className="m-kpi-top">
            {t('meridian.categories')}
            <Icon name="folder" size={16} />
          </span>
          <span className="m-kpi-value">{workspace.data?.categories.length ?? '—'}</span>
          <small>
            {t('store.language')}: {t('language.' + language)}
          </small>
        </div>
        <div className="m-kpi">
          <span className="m-kpi-top">
            {t('store.currency')}
            <Icon name="settings" size={16} />
          </span>
          <span className="m-kpi-value">
            <bdi dir="ltr">{workspace.data?.settings.currency ?? '—'}</bdi>
          </span>
          <small>{t('meridian.storeSettingsNote')}</small>
        </div>
      </div>
      <section className="m-widget m-store-main" aria-label={t('owner.store')}>
        <div className="m-toolbar">
          <div className="m-tabs" role="group" aria-label={t('owner.store')}>
            {tabs.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={tab === item}
                onClick={() => choose(item)}
              >
                {t(
                  item === 'products'
                    ? 'store.products'
                    : item === 'orders'
                      ? 'checkout.orders'
                      : 'checkout.settings',
                )}
              </button>
            ))}
          </div>
          {tab === 'products' && (
            <select
              className="m-toolbar-select"
              aria-label={t('store.language')}
              value={language}
              onChange={(event) => {
                if (isLocale(event.target.value)) {
                  setLanguage(event.target.value);
                  setCursor('');
                }
              }}
            >
              {localeCodes.map((code) => (
                <option key={code} value={code}>
                  {t('language.' + code)}
                </option>
              ))}
            </select>
          )}
          {tab === 'orders' && (
            <a className="m-btn m-btn-sm" href="/api/v1/owner/store/orders/export" download>
              {t('order.export')}
            </a>
          )}
        </div>
        {tab === 'products' && (
          <>
            {workspace.error && (
              <p className="m-notice" data-tone="bad" role="alert">
                {t('owner.failed')}
              </p>
            )}
            <div className="m-table-wrap">
              <table className="m-table">
                <thead>
                  <tr>
                    <th>{t('meridian.product')}</th>
                    <th>{t('owner.status')}</th>
                    <th>
                      <span className="m-sr-only">{t('meridian.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => {
                    const href = `/${locale}/admin/store/products/${encodeURIComponent(product.key)}/${language}`;
                    return (
                      <tr key={product.key}>
                        <td>
                          <Link className="m-title-link m-title-cell" to={href}>
                            <strong dir="auto">{product.title || product.key}</strong>
                            <small>
                              <bdi dir="ltr">{product.key}</bdi>
                            </small>
                          </Link>
                        </td>
                        <td>
                          <MChip
                            tone={product.published ? 'ok' : product.localized ? undefined : 'warn'}
                          >
                            {t(
                              product.published
                                ? 'owner.published'
                                : product.localized
                                  ? 'owner.draft'
                                  : 'store.missingLocale',
                            )}
                          </MChip>
                        </td>
                        <td className="m-cell-end">
                          <Link className="m-btn m-btn-sm" to={href}>
                            {t('owner.edit')}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {workspace.data && !products.length && <p className="m-empty">{t('store.empty')}</p>}
            {(cursor || workspace.data?.next) && (
              <div className="m-table-foot m-row-actions">
                {cursor && (
                  <MButton size="sm" onClick={() => setCursor('')}>
                    {t('staff.first')}
                  </MButton>
                )}
                {workspace.data?.next && (
                  <MButton size="sm" onClick={() => setCursor(workspace.data?.next ?? '')}>
                    {t('public.next')}
                  </MButton>
                )}
              </div>
            )}
          </>
        )}
        {tab === 'orders' && <OrdersPanel csrf={csrf} />}
        {tab === 'settings' && workspace.data && (
          <div className="m-w-body m-store-settings">
            <SettingsEditor
              key={workspace.data.settings.version}
              access={access}
              data={workspace.data.settings}
              refresh={workspace.retry}
            />
            <CategoryEditor
              key={language}
              access={access}
              language={language}
              categories={workspace.data.categories}
              refresh={workspace.retry}
            />
            <CheckoutAdmin access={access} />
          </div>
        )}
      </section>
    </div>
  );
}

function OrdersPanel({ csrf }: { csrf: string }) {
  const { t, locale } = useI18n();
  const root = '/api/v1/owner/store/orders';
  const [cursor, setCursor] = useState('');
  const [reference, setReference] = useState('');
  const orders = useResource<Orders>(
    root + '?' + new URLSearchParams({ cursor }),
    false,
    false,
    true,
  );
  const detail = useResource<MerchantOrder>(
    reference ? root + '/' + reference : undefined,
    false,
    false,
    true,
  );
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const order = detail.data;
  const rows = orders.data?.orders ?? [];
  return (
    <div className="m-orders">
      <div className="m-table-wrap">
        <table className="m-table">
          <thead>
            <tr>
              <th>{t('meridian.order')}</th>
              <th>{t('meridian.placed')}</th>
              <th>{t('owner.status')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.reference} aria-selected={row.reference === reference}>
                <td>
                  <button
                    type="button"
                    className="m-link-button"
                    aria-pressed={row.reference === reference}
                    onClick={() => setReference(row.reference)}
                  >
                    <code className="m-mono">{row.reference}</code>
                  </button>
                </td>
                <td>{date.format(row.created_at * 1000)}</td>
                <td>
                  <MChip
                    tone={
                      /refund|cancel|fail/.test(row.status)
                        ? 'bad'
                        : /ship|deliver|complete/.test(row.status)
                          ? 'ok'
                          : 'warn'
                    }
                  >
                    {t('checkout.state.' + row.status)}
                  </MChip>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {orders.data && !rows.length && <p className="m-empty">{t('checkout.noOrders')}</p>}
      {(cursor || orders.data?.next) && (
        <div className="m-table-foot m-row-actions">
          {cursor && (
            <MButton size="sm" onClick={() => setCursor('')}>
              {t('staff.first')}
            </MButton>
          )}
          {orders.data?.next && (
            <MButton size="sm" onClick={() => setCursor(orders.data?.next ?? '')}>
              {t('public.next')}
            </MButton>
          )}
        </div>
      )}
      {order && (
        <section className="m-w-body m-order-detail" aria-label={t('meridian.order')}>
          <OrderSummary order={order} />
          {order.paid_at !== undefined && (
            <a className="m-btn m-btn-sm" href={root + '/' + order.reference + '/receipt'}>
              {t('order.receipt')}
            </a>
          )}
          <MerchantOperations
            root="/owner/store"
            csrf={csrf}
            order={order}
            updated={() => {
              detail.retry();
              orders.retry();
            }}
          />
          <PayPalOrderTools
            key={order.reference}
            csrf={csrf}
            order={order}
            updated={detail.retry}
          />
          <h3>{t('checkout.customer')}</h3>
          <address dir="auto" className="m-address">
            <div>{order.customer.name}</div>
            <div>{order.customer.email}</div>
            <div>{order.customer.address}</div>
            {order.customer.address_2 && <div>{order.customer.address_2}</div>}
            <div>
              {[
                order.customer.city,
                order.customer.region,
                order.customer.postal_code,
                order.snapshot.country,
              ]
                .filter(Boolean)
                .join(', ')}
            </div>
          </address>
          <MerchantHistory order={order} />
        </section>
      )}
    </div>
  );
}
