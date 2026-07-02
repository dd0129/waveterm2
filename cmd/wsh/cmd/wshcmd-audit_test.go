// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package cmd

import (
	"strings"
	"testing"

	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

func TestBuildAuditEventDefaultsToLocalKind(t *testing.T) {
	event, err := buildAuditEvent("", "shell", "codex", "npm test", "Running npm test", "block-1", "session-1")
	if err != nil {
		t.Fatalf("buildAuditEvent returned error: %v", err)
	}
	if event.Kind != "local" || event.Type != "shell" || event.Actor != "codex" {
		t.Fatalf("unexpected event identity: %#v", event)
	}
	if event.Target != "npm test" || event.Summary != "Running npm test" || event.BlockId != "block-1" || event.SessionId != "session-1" {
		t.Fatalf("unexpected event fields: %#v", event)
	}
}

func TestBuildAuditEventRejectsMissingType(t *testing.T) {
	_, err := buildAuditEvent("local", "", "codex", "npm test", "summary", "block-1", "session-1")
	if err == nil {
		t.Fatalf("expected missing type error")
	}
}

func TestBuildAuditRecordingRequest(t *testing.T) {
	startReq := buildAuditRecordingRequest(true)
	if startReq.Recording == nil || !*startReq.Recording {
		t.Fatalf("start request = %#v, want recording true", startReq)
	}
	pauseReq := buildAuditRecordingRequest(false)
	if pauseReq.Recording == nil || *pauseReq.Recording {
		t.Fatalf("pause request = %#v, want recording false", pauseReq)
	}
}

func TestFormatAuditStatus(t *testing.T) {
	output := formatAuditStatus(wshrpc.NetworkAuditSummary{
		Recording:    true,
		Total:        3,
		Network:      2,
		Local:        1,
		RingMax:      5000,
		PreviewBytes: 12288,
		LastEventTs:  42,
	})
	for _, want := range []string{
		"recording: true",
		"total: 3",
		"network: 2",
		"local: 1",
		"ringmax: 5000",
		"previewbytes: 12288",
		"lasteventts: 42",
	} {
		if !strings.Contains(output, want) {
			t.Fatalf("formatAuditStatus missing %q in:\n%s", want, output)
		}
	}
}
