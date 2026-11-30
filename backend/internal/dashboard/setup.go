package dashboard

import "context"

func (s *Service) SiteSetupComplete(ctx context.Context, owner string) (bool, error) {
	var completed bool
	err := s.DB.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM owner_site_setup WHERE owner_id=?)", owner).Scan(&completed)
	return completed, err
}

func (s *Service) FinishSiteSetup(ctx context.Context, owner string) error {
	_, err := s.DB.ExecContext(ctx, "INSERT INTO owner_site_setup(owner_id) VALUES(?) ON CONFLICT(owner_id) DO NOTHING", owner)
	return err
}
