// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit_test

import (
	"context"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/wavetermdev/waveterm/pkg/networkaudit"
	"github.com/wavetermdev/waveterm/pkg/web/sse"
)

func TestSSEHandlerRecordsLifecycleMetadata(t *testing.T) {
	recorder := networkaudit.DefaultRecorder()
	recorder.Clear()
	recorder.SetRecording(true)
	t.Cleanup(func() {
		recorder.Clear()
		recorder.SetRecording(false)
	})

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	handler := sse.MakeSSEHandlerCh(&sseTestWriter{ResponseRecorder: httptest.NewRecorder()}, ctx)
	if err := handler.SetupSSE(); err != nil {
		t.Fatal(err)
	}

	recent := recorder.Recent(networkaudit.Filter{Kind: networkaudit.KindNetwork, Type: "sse", Limit: 10})
	if len(recent.Events) != 1 {
		t.Fatalf("events len after setup = %d, want 1", len(recent.Events))
	}
	if recent.Events[0].Status != "open" {
		t.Fatalf("first SSE audit event should be open: %#v", recent.Events[0])
	}

	if err := handler.WriteData("secret payload"); err != nil {
		t.Fatal(err)
	}
	handler.Close()

	recent = recorder.Recent(networkaudit.Filter{Kind: networkaudit.KindNetwork, Type: "sse", Limit: 10})
	if len(recent.Events) != 2 {
		t.Fatalf("events len after close = %d, want 2", len(recent.Events))
	}
	event := recent.Events[0]
	if event.Status != "closed" || event.Preview != "" || event.Meta["events"] == nil || event.RespBytes == 0 {
		t.Fatalf("unexpected SSE audit event: %#v", event)
	}
}

type sseTestWriter struct {
	*httptest.ResponseRecorder
}

func (w *sseTestWriter) SetWriteDeadline(time.Time) error {
	return nil
}
