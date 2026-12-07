package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"flag"
	"github.com/mbougarne/modawana/backend/internal/access"
	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/devseed"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/operations"
	"github.com/mbougarne/modawana/backend/internal/portability"
	"github.com/mbougarne/modawana/backend/internal/storage"
	"github.com/mbougarne/modawana/backend/internal/store"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func operationArgs(args []string) (string, string, error) {
	if len(args) == 0 {
		return "", "", nil
	}
	command := args[0]
	switch command {
	case "bootstrap", "recover", "cleanup-learning", "maintenance", "resume", "ready", "seed":
		if len(args) != 1 {
			return "", "", errors.New("unexpected command arguments")
		}
		return command, "", nil
	case "export", "import", "backup", "restore":
		f := flag.NewFlagSet(command, flag.ContinueOnError)
		f.SetOutput(io.Discard)
		file := f.String("file", "", "archive path")
		if f.Parse(args[1:]) != nil || f.NArg() != 0 || !filepath.IsAbs(*file) {
			return "", "", errors.New("command requires --file /absolute/archive.zip")
		}
		return command, *file, nil
	default:
		return "", "", errors.New("usage: blog [bootstrap|recover|cleanup-learning|maintenance|resume|seed|export|import|backup|restore|backup-receipt|extension]")
	}
}
func operate(ctx context.Context, command, archive, root string, d *sql.DB) error {
	files, e := storage.Open(root)
	if e != nil {
		return e
	}
	defer files.Close()
	switch command {
	case "maintenance":
		out, e := operations.Cleanup(ctx, d, files)
		if e != nil {
			return e
		}
		return json.NewEncoder(os.Stdout).Encode(out)
	case "resume":
		return operations.Resume(ctx, d, root)
	case "export", "backup":
		return writeOperationArchive(root, archive, func(out io.Writer) error {
			if command == "backup" {
				return operations.Backup(ctx, d, files, root, out)
			}
			return (&portability.Service{DB: d, Files: files}).Export(ctx, out)
		})
	case "seed":
		// The seed writes through the services; refuse while a server owns the data.
		lease, e := files.Lease()
		if e != nil {
			return errors.New("stop the development server before seeding sample content")
		}
		defer lease.Close()
		policy := &access.Live{DB: d}
		contents := &content.Service{DB: d, Files: files, Access: policy}
		contents.Membership = contents.AttachMember
		contents.PublicationHook = contents.CheckPublicationPlan
		policy.Gates = contents.LessonAccess
		out, e := devseed.Run(ctx, devseed.Services{DB: d, Content: contents, Media: media.New(d, files, policy), Store: &store.Service{DB: d}})
		if e != nil {
			return e
		}
		return json.NewEncoder(os.Stdout).Encode(out)
	case "import":
		var owner string
		if e = d.QueryRowContext(ctx, "SELECT id FROM owner").Scan(&owner); e != nil {
			return errors.New("set up the owner before importing")
		}
		out, e := (&portability.Service{DB: d, Files: files}).Import(ctx, owner, archive, nil)
		if e != nil {
			return e
		}
		return json.NewEncoder(os.Stdout).Encode(out)
	}
	return errors.New("unknown operation")
}

func writeOperationArchive(root, archive string, write func(io.Writer) error) error {
	parent, err := filepath.EvalSymlinks(filepath.Dir(archive))
	if err != nil {
		return err
	}
	dataRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		return err
	}
	destination := filepath.Join(parent, filepath.Base(archive))
	rel, err := filepath.Rel(dataRoot, destination)
	if err != nil || !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return errors.New("archive must be outside the data directory")
	}
	f, err := os.OpenFile(destination, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	good := false
	defer func() {
		f.Close()
		if !good {
			os.Remove(destination)
		}
	}()
	if err := write(f); err != nil {
		return err
	}
	if err := f.Sync(); err != nil {
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	dir, err := os.Open(parent)
	if err != nil {
		return err
	}
	defer dir.Close()
	if err := dir.Sync(); err != nil {
		return err
	}
	good = true
	return nil
}

func readiness(address string) error {
	_, port, e := net.SplitHostPort(address)
	if e != nil {
		return e
	}
	client := &http.Client{Timeout: 3 * time.Second}
	r, e := client.Get("http://127.0.0.1:" + port + "/readyz")
	if e != nil {
		return e
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return errors.New("server not ready")
	}
	return nil
}
