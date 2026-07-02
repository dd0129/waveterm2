// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/wavetermdev/waveterm/pkg/aiusechat/aiutil"
	"github.com/wavetermdev/waveterm/pkg/networkaudit"
)

func TestMakeHTTPClientUsesNetworkAuditDefaultRecorder(t *testing.T) {
	recorder := networkaudit.DefaultRecorder()
	recorder.Clear()
	recorder.SetRecording(true)
	t.Cleanup(func() {
		recorder.Clear()
		recorder.SetRecording(false)
	})

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "ok")
	}))
	defer srv.Close()

	client, err := aiutil.MakeHTTPClient("")
	if err != nil {
		t.Fatal(err)
	}
	resp, err := client.Get(srv.URL + "/v1/chat?api_key=secret")
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()

	recent := recorder.Recent(networkaudit.Filter{Kind: networkaudit.KindNetwork, Limit: 10})
	if len(recent.Events) != 1 {
		t.Fatalf("events len = %d, want 1", len(recent.Events))
	}
	if recent.Events[0].Actor != "waveai" || recent.Events[0].Path != "/..." {
		t.Fatalf("unexpected event from MakeHTTPClient: %#v", recent.Events[0])
	}
}
