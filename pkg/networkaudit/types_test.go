// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import "testing"

func TestDefaultConfigIsPrivacyPreserving(t *testing.T) {
	cfg := DefaultConfig()
	if cfg.RingMax != 5000 {
		t.Fatalf("RingMax = %d, want 5000", cfg.RingMax)
	}
	if cfg.PreviewBytes != 12*1024 {
		t.Fatalf("PreviewBytes = %d, want 12288", cfg.PreviewBytes)
	}
	if cfg.Recording {
		t.Fatalf("Recording default = true, want false")
	}
	if cfg.StoreHosts || cfg.StorePaths {
		t.Fatalf("StoreHosts/StorePaths default = %v/%v, want false/false", cfg.StoreHosts, cfg.StorePaths)
	}
}
