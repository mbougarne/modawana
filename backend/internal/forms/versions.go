package forms

import (
	"context"
)

type Version struct {
	Number    int64  `json:"version"`
	Title     string `json:"title"`
	Withdrawn bool   `json:"withdrawn"`
}

type Versions struct {
	Items []Version `json:"items"`
	Next  int64     `json:"next,omitempty"`
}

func (s *Service) Versions(ctx context.Context, key string, before int64) (Versions, error) {
	out := Versions{Items: []Version{}}
	if !keyPattern.MatchString(key) || before < 0 {
		return out, ErrInvalid
	}
	const limit = 20
	rows, err := s.DB.QueryContext(ctx, `SELECT r.version,json_extract(r.definition,'$.title'),w.version IS NOT NULL
		FROM lead_form_versions r LEFT JOIN lead_form_withdrawals w ON w.form_key=r.form_key AND w.version=r.version
		WHERE r.form_key=? AND (?=0 OR r.version<?) ORDER BY r.version DESC LIMIT ?`, key, before, before, limit+1)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		if len(out.Items) == limit {
			out.Next = out.Items[limit-1].Number
			break
		}
		var version Version
		if err := rows.Scan(&version.Number, &version.Title, &version.Withdrawn); err != nil {
			return out, err
		}
		out.Items = append(out.Items, version)
	}
	return out, rows.Err()
}

// Withdraw permanently closes this exact definition. Repeating the operation
// preserves the withdrawal and never changes the definition or other versions.
func (s *Service) Withdraw(ctx context.Context, ref Reference) error {
	if !ref.Valid() {
		return ErrInvalid
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var one int
	if err := tx.QueryRowContext(ctx, "SELECT 1 FROM lead_form_versions WHERE form_key=? AND version=?", ref.Key, ref.Version).Scan(&one); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO lead_form_withdrawals(form_key,version) VALUES(?,?) ON CONFLICT DO NOTHING", ref.Key, ref.Version); err != nil {
		return err
	}
	return tx.Commit()
}

// Exists checks the owner-selected form key before scanning any page files.
func (s *Service) Exists(ctx context.Context, key string) error {
	if !keyPattern.MatchString(key) {
		return ErrInvalid
	}
	var one int
	return s.DB.QueryRowContext(ctx, "SELECT 1 FROM lead_forms WHERE key=?", key).Scan(&one)
}
