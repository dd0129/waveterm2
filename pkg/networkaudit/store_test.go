// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import (
	"strings"
	"testing"
)

func TestStoreStartsPausedAndDoesNotRecord(t *testing.T) {
	store := NewStore(Config{RingMax: 2, PreviewBytes: 1024})
	if store.Recording() {
		t.Fatalf("store starts recording, want paused")
	}
	_, stored := store.Add(Event{Kind: KindNetwork, Type: "https", Host: "api.example.com"})
	if stored {
		t.Fatalf("Add stored while paused")
	}
	if got := store.Summary().Total; got != 0 {
		t.Fatalf("summary total = %d, want 0", got)
	}
}

func TestStoreRingPaginationAndFilters(t *testing.T) {
	store := NewStore(Config{RingMax: 3, PreviewBytes: 1024, Recording: true})
	store.Add(Event{Id: "1", Ts: 1, Kind: KindNetwork, Type: "https", Host: "api.openai.com", Path: "/..."})
	store.Add(Event{Id: "2", Ts: 2, Kind: KindLocal, Type: "shell", Actor: "codex", Target: "npm test"})
	store.Add(Event{Id: "3", Ts: 3, Kind: KindNetwork, Type: "sse", Host: "api.anthropic.com", Flags: []string{"streaming"}})
	store.Add(Event{Id: "4", Ts: 4, Kind: KindLocal, Type: "file-read", Target: "README.md"})

	all := store.Recent(Filter{Start: 0, Limit: 10})
	if all.TotalCount != 3 || len(all.Events) != 3 || all.Events[0].Id != "4" || all.Events[2].Id != "2" {
		t.Fatalf("unexpected all response: %#v", all)
	}

	network := store.Recent(Filter{Kind: KindNetwork, Limit: 10})
	if network.FilteredCount != 1 || network.Events[0].Id != "3" {
		t.Fatalf("unexpected network response: %#v", network)
	}

	search := store.Recent(Filter{Query: "npm", Limit: 10})
	if search.FilteredCount != 1 || search.Events[0].Id != "2" {
		t.Fatalf("unexpected search response: %#v", search)
	}
}

func TestStoreSetRecordingClearAndRedactsBeforeStorage(t *testing.T) {
	store := NewStore(Config{RingMax: 3, PreviewBytes: 32})
	if summary := store.SetRecording(true); !summary.Recording {
		t.Fatalf("recording false after SetRecording(true)")
	}
	event, stored := store.Add(Event{
		Kind:    KindLocal,
		Type:    "file-read",
		Target:  "/Users/me/.codex/auth.json",
		Preview: "Authorization: Bearer secret-token\nhello",
	})
	if !stored {
		t.Fatalf("event not stored")
	}
	if event.Id == "" || event.Ts == 0 {
		t.Fatalf("event was not normalized: %#v", event)
	}
	if event.Target != "[sensitive path redacted]" {
		t.Fatalf("target = %q, want redacted", event.Target)
	}
	if strings.Contains(event.Preview, "secret-token") {
		t.Fatalf("preview still contains secret: %q", event.Preview)
	}
	if len(event.Redactions) == 0 {
		t.Fatalf("redactions empty for redacted event")
	}
	if summary := store.Clear(); summary.Total != 0 || !summary.Recording {
		t.Fatalf("unexpected summary after clear: %#v", summary)
	}
}

func TestStoreSanitizesSummaryAndMetaBeforeStorage(t *testing.T) {
	store := NewStore(Config{RingMax: 3, PreviewBytes: 64, Recording: true})
	event, stored := store.Add(Event{
		Kind:    KindLocal,
		Type:    "tool",
		Summary: "Authorization: Bearer secret-token",
		Meta: map[string]any{
			"headers":      map[string]any{"Authorization": "Bearer secret-token"},
			"body":         "secret body",
			"prompt":       "private prompt",
			"tool_output":  "private tool output",
			"rawinput":     "typed terminal input",
			"durationms":   int64(10),
			"messagecount": 2,
			"route":        "/ws",
		},
	})
	if !stored {
		t.Fatalf("event not stored")
	}
	if strings.Contains(event.Summary, "secret-token") {
		t.Fatalf("summary still contains secret: %q", event.Summary)
	}
	for _, key := range []string{"headers", "body", "prompt", "tool_output", "rawinput"} {
		if _, found := event.Meta[key]; found {
			t.Fatalf("sensitive meta key %q was stored: %#v", key, event.Meta)
		}
	}
	if event.Meta["durationms"] != int64(10) || event.Meta["messagecount"] != 2 || event.Meta["route"] != "/ws" {
		t.Fatalf("safe metadata was not preserved: %#v", event.Meta)
	}
	if len(event.Redactions) == 0 {
		t.Fatalf("redactions empty for sanitized event")
	}
}

func TestStoreAssignsCorrelationIdFromStableMetadata(t *testing.T) {
	store := NewStore(Config{RingMax: 5, PreviewBytes: 64, Recording: true})

	sessionEvent, _ := store.Add(Event{Kind: KindLocal, Type: "shell", SessionId: "session-1", BlockId: "block-1", Pid: 42})
	if sessionEvent.CorrelationId != "session:session-1" {
		t.Fatalf("session correlation id = %q, want session:session-1", sessionEvent.CorrelationId)
	}

	blockEvent, _ := store.Add(Event{Kind: KindNetwork, Type: "https", BlockId: "block-1", Pid: 42})
	if blockEvent.CorrelationId != "block:block-1" {
		t.Fatalf("block correlation id = %q, want block:block-1", blockEvent.CorrelationId)
	}

	pidEvent, _ := store.Add(Event{Kind: KindNetwork, Type: "websocket", Pid: 42})
	if pidEvent.CorrelationId != "pid:42" {
		t.Fatalf("pid correlation id = %q, want pid:42", pidEvent.CorrelationId)
	}

	explicitEvent, _ := store.Add(Event{Kind: KindLocal, Type: "tool", CorrelationId: "custom"})
	if explicitEvent.CorrelationId != "custom" {
		t.Fatalf("explicit correlation id = %q, want custom", explicitEvent.CorrelationId)
	}
}
