// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import (
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestRoundTripperRecordsMetadataWithoutBodyOrHeaders(t *testing.T) {
	recorder := NewRecorder(Config{RingMax: 10, PreviewBytes: 1024, Recording: true}, nil)
	SetDefaultRecorderForTest(t, recorder)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") == "" {
			t.Fatalf("test request missing auth header")
		}
		_, _ = io.WriteString(w, "secret response body")
	}))
	defer srv.Close()

	client := &http.Client{Transport: WrapTransport(http.DefaultTransport, "test-provider")}
	req, err := http.NewRequest(http.MethodPost, srv.URL+"/v1/chat?api_key=secret", io.NopCloser(io.LimitReader(&zeroReader{}, 8)))
	if err != nil {
		t.Fatal(err)
	}
	req.ContentLength = 8
	req.Header.Set("Authorization", "Bearer secret")
	resp, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()

	recent := recorder.Recent(Filter{Kind: KindNetwork, Limit: 10})
	if len(recent.Events) != 1 {
		t.Fatalf("events len = %d, want 1", len(recent.Events))
	}
	event := recent.Events[0]
	if event.Method != http.MethodPost || event.Status != "200" || event.Actor != "test-provider" {
		t.Fatalf("unexpected event: %#v", event)
	}
	if event.Host == "" || event.Path != "/..." {
		t.Fatalf("expected redacted URL metadata, got host=%q path=%q", event.Host, event.Path)
	}
	if event.ReqBytes != 8 {
		t.Fatalf("ReqBytes = %d, want 8", event.ReqBytes)
	}
	if event.Preview != "" || len(event.Meta) != 0 {
		t.Fatalf("event stored body/header data: %#v", event)
	}
}

func TestRoundTripperMarksSSEWithoutReadingBody(t *testing.T) {
	recorder := NewRecorder(Config{RingMax: 10, PreviewBytes: 1024, Recording: true}, nil)
	SetDefaultRecorderForTest(t, recorder)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = io.WriteString(w, "data: secret\n\n")
	}))
	defer srv.Close()

	client := &http.Client{Transport: WrapTransport(http.DefaultTransport, "test-provider")}
	resp, err := client.Get(srv.URL + "/stream?token=secret")
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()

	recent := recorder.Recent(Filter{Kind: KindNetwork, Limit: 10})
	if len(recent.Events) != 1 {
		t.Fatalf("events len = %d, want 1", len(recent.Events))
	}
	event := recent.Events[0]
	if event.Type != "sse" || len(event.Flags) != 1 || event.Flags[0] != "streaming" {
		t.Fatalf("expected streaming SSE event, got %#v", event)
	}
	if event.Preview != "" {
		t.Fatalf("stored response body preview: %q", event.Preview)
	}
}

func TestRoundTripperRecordsSSEDurationBytesAndChunksOnBodyClose(t *testing.T) {
	recorder := NewRecorder(Config{RingMax: 10, PreviewBytes: 1024, Recording: true}, nil)
	SetDefaultRecorderForTest(t, recorder)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(http.StatusOK)
		w.(http.Flusher).Flush()
		time.Sleep(30 * time.Millisecond)
		_, _ = io.WriteString(w, "data: done\n\n")
	}))
	defer srv.Close()

	client := &http.Client{Transport: WrapTransport(http.DefaultTransport, "test-provider")}
	resp, err := client.Get(srv.URL + "/stream")
	if err != nil {
		t.Fatal(err)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()

	recent := recorder.Recent(Filter{Kind: KindNetwork, Type: "sse", Limit: 10})
	if len(recent.Events) != 1 {
		t.Fatalf("events len = %d, want 1", len(recent.Events))
	}
	event := recent.Events[0]
	if event.DurationMs < 25 {
		t.Fatalf("duration = %dms, want body lifetime included", event.DurationMs)
	}
	if event.RespBytes != int64(len(body)) {
		t.Fatalf("RespBytes = %d, want %d", event.RespBytes, len(body))
	}
	if event.Meta["chunks"] == nil {
		t.Fatalf("missing chunk count metadata: %#v", event.Meta)
	}
}

type zeroReader struct{}

func (z *zeroReader) Read(p []byte) (int, error) {
	for i := range p {
		p[i] = 'x'
	}
	return len(p), nil
}
