package main

import (
	"context"
	"errors"
	"flag"
	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/operations"
	"io"
	"os"
	"path/filepath"
	"time"
)

func backupReceiptCommand(ctx context.Context, root string, args []string) error {
	if len(args) == 0 || (args[0] != "backup" && args[0] != "restore") {
		return errors.New("usage: blog backup-receipt backup|restore --file /absolute/archive.zip.age --release COMMIT --started-at UNIX_SECONDS [--reconnect SERVICES]")
	}
	f := flag.NewFlagSet(args[0], flag.ContinueOnError)
	f.SetOutput(io.Discard)
	file := f.String("file", "", "encrypted archive")
	release := f.String("release", "", "exact release commit")
	start := f.Int64("started-at", 0, "snapshot or drill start in Unix seconds")
	var reconnect string
	if args[0] == "restore" {
		f.StringVar(&reconnect, "reconnect", "", "comma-separated service categories")
	}
	if f.Parse(args[1:]) != nil || f.NArg() != 0 || !filepath.IsAbs(*file) || *release == "" || *start <= 0 {
		return errors.New("expected --file, --release, and --started-at")
	}
	if st, err := os.Lstat(filepath.Join(root, "blog.sqlite")); err != nil || !st.Mode().IsRegular() {
		return errors.New("backup receipts require an existing site database")
	}
	d, err := db.Open(ctx, root)
	if err != nil {
		return err
	}
	defer d.Close()
	started, verified := time.Unix(*start, 0), time.Now()
	if args[0] == "backup" {
		return operations.RecordBackupVerification(ctx, d, *file, *release, started, verified)
	}
	return operations.RecordRestoreVerification(ctx, d, *file, *release, started, verified, reconnect)
}
