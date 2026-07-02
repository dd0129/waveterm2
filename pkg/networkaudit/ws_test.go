// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import "testing"

func TestRecordLocalWSStoresLifecycleMetadataOnly(t *testing.T) {
	recorder := NewRecorder(Config{RingMax: 10, PreviewBytes: 1024, Recording: true}, nil)
	SetDefaultRecorderForTest(t, recorder)

	RecordLocalWS(LocalWSMeta{
		StableId:    "stable-1",
		Command:     "rpc:blockslist",
		DurationMs:  12,
		InMessages:  3,
		OutMessages: 4,
		InBytes:     50,
		OutBytes:    70,
	})

	recent := recorder.Recent(Filter{Kind: KindNetwork, Limit: 10})
	if len(recent.Events) != 1 {
		t.Fatalf("events len = %d, want 1", len(recent.Events))
	}
	event := recent.Events[0]
	if event.Type != "websocket" || event.Target != "stable-1" || event.DurationMs != 12 {
		t.Fatalf("unexpected websocket event: %#v", event)
	}
	if event.Actor != "waveterm" {
		t.Fatalf("websocket actor = %q, want waveterm", event.Actor)
	}
	if event.ReqBytes != 50 || event.RespBytes != 70 {
		t.Fatalf("unexpected byte counts: %#v", event)
	}
	if event.Preview != "" || event.Meta["payload"] != nil || event.Meta["body"] != nil {
		t.Fatalf("stored payload/body data: %#v", event)
	}
	if event.Meta["inmessages"] != int64(3) || event.Meta["outmessages"] != int64(4) {
		t.Fatalf("missing message counts: %#v", event.Meta)
	}
}

func TestRecordLocalWSOpenStoresConnectionOpenImmediately(t *testing.T) {
	recorder := NewRecorder(Config{RingMax: 10, PreviewBytes: 1024, Recording: true}, nil)
	SetDefaultRecorderForTest(t, recorder)

	RecordLocalWSOpen(LocalWSMeta{
		StableId: "stable-1",
		Command:  "rpc:blockslist",
	})

	recent := recorder.Recent(Filter{Kind: KindNetwork, Type: "websocket", Limit: 10})
	if len(recent.Events) != 1 {
		t.Fatalf("events len = %d, want 1", len(recent.Events))
	}
	event := recent.Events[0]
	if event.Status != "open" || event.Target != "stable-1" || event.Summary != "rpc:blockslist" {
		t.Fatalf("unexpected websocket open event: %#v", event)
	}
	if event.Actor != "waveterm" {
		t.Fatalf("websocket open actor = %q, want waveterm", event.Actor)
	}
	if event.Meta["phase"] != "open" {
		t.Fatalf("missing open phase metadata: %#v", event.Meta)
	}
	if event.ReqBytes != 0 || event.RespBytes != 0 || event.Preview != "" {
		t.Fatalf("open event stored payload or byte data: %#v", event)
	}
}

func TestRecordLocalSSEStoresLifecycleMetadataOnly(t *testing.T) {
	recorder := NewRecorder(Config{RingMax: 10, PreviewBytes: 1024, Recording: true}, nil)
	SetDefaultRecorderForTest(t, recorder)

	RecordLocalSSE(LocalSSEMeta{Route: "/wave/ai", DurationMs: 25, Events: 6, Bytes: 128})

	recent := recorder.Recent(Filter{Kind: KindNetwork, Limit: 10})
	if len(recent.Events) != 1 {
		t.Fatalf("events len = %d, want 1", len(recent.Events))
	}
	event := recent.Events[0]
	if event.Type != "sse" || event.Target != "/wave/ai" || event.DurationMs != 25 {
		t.Fatalf("unexpected sse event: %#v", event)
	}
	if event.Actor != "waveterm" {
		t.Fatalf("sse actor = %q, want waveterm", event.Actor)
	}
	if event.RespBytes != 128 || event.Preview != "" {
		t.Fatalf("unexpected sse payload fields: %#v", event)
	}
	if event.Meta["events"] != int64(6) {
		t.Fatalf("missing event count: %#v", event.Meta)
	}
}

func TestRecordLocalSSEOpenStoresStreamOpenImmediately(t *testing.T) {
	recorder := NewRecorder(Config{RingMax: 10, PreviewBytes: 1024, Recording: true}, nil)
	SetDefaultRecorderForTest(t, recorder)

	RecordLocalSSEOpen(LocalSSEMeta{Route: "/wave/ai"})

	recent := recorder.Recent(Filter{Kind: KindNetwork, Type: "sse", Limit: 10})
	if len(recent.Events) != 1 {
		t.Fatalf("events len = %d, want 1", len(recent.Events))
	}
	event := recent.Events[0]
	if event.Status != "open" || event.Target != "/wave/ai" {
		t.Fatalf("unexpected sse open event: %#v", event)
	}
	if event.Actor != "waveterm" {
		t.Fatalf("sse open actor = %q, want waveterm", event.Actor)
	}
	if event.Meta["phase"] != "open" {
		t.Fatalf("missing open phase metadata: %#v", event.Meta)
	}
	if event.RespBytes != 0 || event.Preview != "" {
		t.Fatalf("open event stored payload or byte data: %#v", event)
	}
}

func TestRecordVDOMRequestStoresRedactedURLMetadataOnly(t *testing.T) {
	recorder := NewRecorder(Config{RingMax: 10, PreviewBytes: 1024, Recording: true}, nil)
	SetDefaultRecorderForTest(t, recorder)

	RecordVDOMRequest(VDOMMeta{
		BlockId:    "block-1",
		Method:     "GET",
		URL:        "https://example.com/private/path?token=secret",
		Status:     200,
		DurationMs: 9,
		ReqBytes:   11,
		RespBytes:  22,
	})

	recent := recorder.Recent(Filter{Kind: KindNetwork, Limit: 10})
	if len(recent.Events) != 1 {
		t.Fatalf("events len = %d, want 1", len(recent.Events))
	}
	event := recent.Events[0]
	if event.Type != "vdom-request" || event.BlockId != "block-1" || event.Method != "GET" {
		t.Fatalf("unexpected vdom event: %#v", event)
	}
	if event.Host != "example.com" || event.Path != "/..." || event.Status != "200" {
		t.Fatalf("unexpected URL/status metadata: %#v", event)
	}
	if event.ReqBytes != 11 || event.RespBytes != 22 || event.Preview != "" {
		t.Fatalf("unexpected body fields: %#v", event)
	}
}
