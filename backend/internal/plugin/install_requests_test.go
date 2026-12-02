package plugin

import (
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/mbougarne/modawana/backend/internal/db"
)

func TestConcurrentInstallRequestsShareOneRecord(t *testing.T) {
	ctx := t.Context()
	database, err := db.Open(ctx, filepath.Join(t.TempDir(), "data"))
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	service := &Service{DB: database}
	const callers = 8
	var group sync.WaitGroup
	var requests [callers]InstallRequest
	var failures [callers]error
	for index := range callers {
		group.Go(func() {
			requests[index], failures[index] = service.QueueInstallRequest(ctx, "calendar", "1", strings.Repeat("a", 64))
		})
	}
	group.Wait()
	for i := range callers {
		if failures[i] != nil || requests[i].ID == "" || requests[i].ID != requests[0].ID {
			t.Fatal("duplicate request or database failure", i, requests[i], failures[i])
		}
	}
	newDigest, err := service.QueueInstallRequest(ctx, "calendar", "1", strings.Repeat("b", 64))
	if err != nil || newDigest.ID == requests[0].ID {
		t.Fatal("different digest was not assigned its own request", newDigest, err)
	}
	all, err := service.InstallRequests(ctx)
	if err != nil || len(all) != 2 {
		t.Fatal(all, err)
	}
}
