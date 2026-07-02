// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import (
	"strings"
	"testing"
)

func TestRedactURLDropsHostPathQueryByDefault(t *testing.T) {
	host, path, labels := RedactURL("https://api.openai.com/v1/chat/completions?api_key=secret#frag", false, false)
	if host != "api.openai.com" {
		t.Fatalf("host = %q, want eTLD-compatible fallback host api.openai.com", host)
	}
	if path != "/..." {
		t.Fatalf("path = %q, want /...", path)
	}
	joined := strings.Join(labels, " ")
	if !strings.Contains(joined, "query redacted") || !strings.Contains(joined, "path redacted") {
		t.Fatalf("labels = %#v, want query/path redaction labels", labels)
	}
}

func TestRedactPreviewRemovesSecretLikeValuesAndTruncates(t *testing.T) {
	preview, labels := RedactPreview("Authorization: Bearer abc.def.ghi\nOPENAI_API_KEY=<openai-test-secret>\nhello", 32)
	if strings.Contains(preview, "abc.def.ghi") || strings.Contains(preview, "<openai-test-secret>") {
		t.Fatalf("preview still contains secret: %q", preview)
	}
	joined := strings.Join(labels, " ")
	if !strings.Contains(joined, "authorization") || !strings.Contains(joined, "secret-like") || !strings.Contains(joined, "truncated") {
		t.Fatalf("labels = %#v, want authorization/secret/truncated", labels)
	}
}

func TestRedactPreviewRemovesAllAuthorizationSchemes(t *testing.T) {
	preview, labels := RedactPreview("Authorization: Basic abc123\nauthorization: ApiKey xyz789\nAUTHORIZATION: token zzz", 1024)
	for _, secret := range []string{"abc123", "xyz789", "zzz"} {
		if strings.Contains(preview, secret) {
			t.Fatalf("preview still contains authorization secret %q: %q", secret, preview)
		}
	}
	joined := strings.Join(labels, " ")
	if !strings.Contains(joined, "authorization") {
		t.Fatalf("labels = %#v, want authorization redaction", labels)
	}
}

func TestRedactTargetBlocksKnownSensitivePaths(t *testing.T) {
	target, labels := RedactTarget("/Users/me/.codex/auth.json")
	if target != "[sensitive path redacted]" {
		t.Fatalf("target = %q, want sensitive path redacted", target)
	}
	if len(labels) != 1 || labels[0] != "sensitive path redacted" {
		t.Fatalf("labels = %#v, want sensitive path redacted", labels)
	}
}
