package operations

import (
	"context"
	"database/sql"
	"errors"
)

const externalPluginJobs = `json_array_length(manifest,'$.jobs') > 0 AND
	EXISTS(SELECT 1 FROM json_each(manifest,'$.capabilities') WHERE value='http_fetch')`

// Capture which integrations need attention before the archive or restore
// removes their credentials. A backup made mid-recovery retains those tasks.
const captureRecovery = `INSERT INTO recovery_checklist(id,staff,publisher,social,editorial,plugins,store)
	SELECT 1,
		EXISTS(SELECT 1 FROM staff_members WHERE revoked_at IS NULL) OR
			EXISTS(SELECT 1 FROM staff_invites WHERE revoked_at IS NULL AND consumed_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')),
		EXISTS(SELECT 1 FROM api_tokens WHERE revoked_at IS NULL AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')),
		EXISTS(SELECT 1 FROM social_connections) OR EXISTS(SELECT 1 FROM social_posts WHERE outcome=''),
		EXISTS(SELECT 1 FROM editorial_settings WHERE enabled=1 OR credential IS NOT NULL),
		EXISTS(SELECT 1 FROM plugin_secrets) OR EXISTS(SELECT 1 FROM plugin_installs WHERE enabled=1 AND ` + externalPluginJobs + `),
		EXISTS(SELECT 1 FROM store_settings WHERE enabled=1) OR EXISTS(SELECT 1 FROM store_checkout_settings WHERE enabled=1) OR
			EXISTS(SELECT 1 FROM store_paypal_approvals) OR EXISTS(SELECT 1 FROM store_orders)
	WHERE true
	ON CONFLICT(id) DO UPDATE SET staff=max(staff,excluded.staff),publisher=max(publisher,excluded.publisher),
		social=max(social,excluded.social),editorial=max(editorial,excluded.editorial),
		plugins=max(plugins,excluded.plugins),store=max(store,excluded.store)`

type RecoveryChecklist struct {
	Maintenance     bool `json:"maintenance"`
	Staff           bool `json:"staff"`
	Publisher       bool `json:"publisher"`
	Social          bool `json:"social"`
	Editorial       bool `json:"editorial"`
	Plugins         bool `json:"plugins"`
	Store           bool `json:"store"`
	PaymentReview   bool `json:"payment_review"`
	CheckoutEnabled bool `json:"checkout_enabled"`
}

func ReadRecoveryChecklist(ctx context.Context, d *sql.DB, maintenance bool) (*RecoveryChecklist, error) {
	out := RecoveryChecklist{Maintenance: maintenance}
	err := d.QueryRowContext(ctx, `SELECT r.staff,r.publisher,r.social,r.editorial,r.plugins,r.store,
		c.payment_review_required,c.enabled AND c.payment_review_required=0
		FROM recovery_checklist r JOIN store_checkout_settings c ON c.id=1 WHERE r.id=1`).
		Scan(&out.Staff, &out.Publisher, &out.Social, &out.Editorial, &out.Plugins, &out.Store,
			&out.PaymentReview, &out.CheckoutEnabled)
	if errors.Is(err, sql.ErrNoRows) && maintenance {
		return &out, nil
	}
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &out, nil
}
