// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package wshremote

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

// makeTree creates a directory tree under root:
//
//	root/
//	  a.txt        (content "hello")
//	  sub/
//	    b.txt       (content "world")
//	    deep/
//	      c.txt    (content "deep")
func makeTree(t *testing.T, root string) {
	t.Helper()
	must(t, os.MkdirAll(filepath.Join(root, "sub", "deep"), 0755))
	must(t, os.WriteFile(filepath.Join(root, "a.txt"), []byte("hello"), 0644))
	must(t, os.WriteFile(filepath.Join(root, "sub", "b.txt"), []byte("world"), 0644))
	must(t, os.WriteFile(filepath.Join(root, "sub", "deep", "c.txt"), []byte("deep"), 0644))
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("cannot read %q: %v", path, err)
	}
	return string(data)
}

// TestCopyDirBasic verifies nested directory tree is fully copied.
func TestCopyDirBasic(t *testing.T) {
	tmp := t.TempDir()
	src := filepath.Join(tmp, "src")
	dst := filepath.Join(tmp, "dst")
	makeTree(t, src)

	opts := &wshrpc.FileCopyOpts{}
	err := remoteCopyFileInternal("src", "dst", src, dst, false, opts)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if readFile(t, filepath.Join(dst, "a.txt")) != "hello" {
		t.Error("a.txt content mismatch")
	}
	if readFile(t, filepath.Join(dst, "sub", "b.txt")) != "world" {
		t.Error("sub/b.txt content mismatch")
	}
	if readFile(t, filepath.Join(dst, "sub", "deep", "c.txt")) != "deep" {
		t.Error("sub/deep/c.txt content mismatch")
	}
}

// TestCopyDirIntoExistingDir copies src into an existing dest dir (Finder-like: result is dest/src).
func TestCopyDirIntoExistingDir(t *testing.T) {
	tmp := t.TempDir()
	src := filepath.Join(tmp, "src")
	dst := filepath.Join(tmp, "dst")
	makeTree(t, src)
	must(t, os.MkdirAll(dst, 0755))

	opts := &wshrpc.FileCopyOpts{}
	// destHasSlash=true forces "copy into" semantics
	err := remoteCopyFileInternal("src", "dst/", src, dst, true, opts)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	// result should be dst/src/a.txt
	if readFile(t, filepath.Join(dst, "src", "a.txt")) != "hello" {
		t.Error("dst/src/a.txt content mismatch")
	}
}

// TestCopyDirSymlink verifies symlinks are preserved as symlinks (not followed).
func TestCopyDirSymlink(t *testing.T) {
	tmp := t.TempDir()
	src := filepath.Join(tmp, "src")
	dst := filepath.Join(tmp, "dst")
	must(t, os.MkdirAll(src, 0755))
	must(t, os.WriteFile(filepath.Join(src, "real.txt"), []byte("real"), 0644))
	must(t, os.Symlink("real.txt", filepath.Join(src, "link.txt")))

	opts := &wshrpc.FileCopyOpts{}
	err := remoteCopyFileInternal("src", "dst", src, dst, false, opts)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	linkPath := filepath.Join(dst, "link.txt")
	info, err := os.Lstat(linkPath)
	if err != nil {
		t.Fatalf("cannot lstat link: %v", err)
	}
	if info.Mode()&os.ModeSymlink == 0 {
		t.Error("expected symlink, got regular file")
	}
	target, err := os.Readlink(linkPath)
	if err != nil {
		t.Fatalf("cannot readlink: %v", err)
	}
	if target != "real.txt" {
		t.Errorf("symlink target = %q, want %q", target, "real.txt")
	}
}

// TestCopyDirDestInsideSrc verifies that copying a directory into itself is rejected.
func TestCopyDirDestInsideSrc(t *testing.T) {
	tmp := t.TempDir()
	src := filepath.Join(tmp, "src")
	makeTree(t, src)
	dst := filepath.Join(src, "nested")

	opts := &wshrpc.FileCopyOpts{}
	err := remoteCopyFileInternal("src", "src/nested", src, dst, false, opts)
	if err == nil {
		t.Fatal("expected error for dest inside src, got nil")
	}
	if !strings.Contains(err.Error(), "inside source") {
		t.Errorf("unexpected error message: %v", err)
	}
}

// TestCopyDirNoOverwriteError verifies that copying to an existing dest without overwrite/merge returns MergeRequiredError.
func TestCopyDirNoOverwriteError(t *testing.T) {
	tmp := t.TempDir()
	src := filepath.Join(tmp, "src")
	dst := filepath.Join(tmp, "dst")
	makeTree(t, src)
	// dst already exists — remoteCopyDirInternal must reject without overwrite or merge
	must(t, os.MkdirAll(dst, 0755))

	err := remoteCopyDirInternal(src, dst, false, false)
	if err == nil {
		t.Fatal("expected error, got nil")
	}
	// must contain the merge-required substring that the frontend checks
	wantSubstr := "set merge flag to merge the contents"
	if !strings.Contains(err.Error(), wantSubstr) {
		t.Errorf("error %q does not contain %q", err.Error(), wantSubstr)
	}
}

// TestCopyDirOverwrite verifies that overwrite=true removes the existing dest and copies fresh.
func TestCopyDirOverwrite(t *testing.T) {
	tmp := t.TempDir()
	src := filepath.Join(tmp, "src")
	dst := filepath.Join(tmp, "dst")
	makeTree(t, src)
	// pre-create dst with a stale file that should be gone after overwrite
	must(t, os.MkdirAll(dst, 0755))
	must(t, os.WriteFile(filepath.Join(dst, "stale.txt"), []byte("stale"), 0644))

	err := remoteCopyDirInternal(src, dst, true, false)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if readFile(t, filepath.Join(dst, "a.txt")) != "hello" {
		t.Error("a.txt content mismatch after overwrite")
	}
	if _, err := os.Stat(filepath.Join(dst, "stale.txt")); !os.IsNotExist(err) {
		t.Error("stale.txt should have been removed by overwrite")
	}
}

// TestCopyDirMerge verifies that merge=true overlays src onto dest, leaving unrelated dest files intact.
func TestCopyDirMerge(t *testing.T) {
	tmp := t.TempDir()
	src := filepath.Join(tmp, "src")
	dst := filepath.Join(tmp, "dst")
	makeTree(t, src)
	// pre-create dst with an extra file that should survive merge
	must(t, os.MkdirAll(dst, 0755))
	must(t, os.WriteFile(filepath.Join(dst, "keep.txt"), []byte("keep"), 0644))

	err := remoteCopyDirInternal(src, dst, false, true)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if readFile(t, filepath.Join(dst, "a.txt")) != "hello" {
		t.Error("a.txt content mismatch after merge")
	}
	if readFile(t, filepath.Join(dst, "keep.txt")) != "keep" {
		t.Error("keep.txt should have survived merge")
	}
}

// TestCopyFileNoOverwriteError verifies existing-file overwrite guard still works for plain files.
func TestCopyFileNoOverwriteError(t *testing.T) {
	tmp := t.TempDir()
	src := filepath.Join(tmp, "a.txt")
	dst := filepath.Join(tmp, "b.txt")
	must(t, os.WriteFile(src, []byte("data"), 0644))
	must(t, os.WriteFile(dst, []byte("old"), 0644))

	opts := &wshrpc.FileCopyOpts{}
	err := remoteCopyFileInternal("a.txt", "b.txt", src, dst, false, opts)
	if err == nil {
		t.Fatal("expected overwrite error, got nil")
	}
	if !strings.Contains(err.Error(), "set overwrite flag to delete the existing file") {
		t.Errorf("error %q does not contain overwrite hint", err.Error())
	}
}
