// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit_test

import (
	"context"
	"reflect"
	"strings"
	"testing"

	"github.com/wavetermdev/waveterm/pkg/networkaudit"
	"github.com/wavetermdev/waveterm/pkg/tsgen"
	"github.com/wavetermdev/waveterm/pkg/wps"
	"github.com/wavetermdev/waveterm/pkg/wshrpc"
	"github.com/wavetermdev/waveterm/pkg/wshrpc/wshserver"
)

type networkAuditRpcSubset interface {
	NetworkAuditRecentCommand(context.Context, wshrpc.NetworkAuditRecentRequest) (*wshrpc.NetworkAuditRecentResponse, error)
	NetworkAuditConfigCommand(context.Context, wshrpc.NetworkAuditConfigRequest) (*wshrpc.NetworkAuditSummary, error)
	NetworkAuditClearCommand(context.Context) (*wshrpc.NetworkAuditSummary, error)
	NetworkAuditRecordCommand(context.Context, wshrpc.NetworkAuditEvent) (*wshrpc.NetworkAuditEvent, error)
}

func TestNetworkAuditRecordCommandRedactsURLMetadataBeforeStorage(t *testing.T) {
	recorder := networkaudit.DefaultRecorder()
	recorder.Clear()
	recorder.SetRecording(true)
	t.Cleanup(func() {
		recorder.Clear()
		recorder.SetRecording(false)
	})

	server := &wshserver.WshServer{}
	event, err := server.NetworkAuditRecordCommand(context.Background(), wshrpc.NetworkAuditEvent{
		Kind: string(networkaudit.KindNetwork),
		Type: "https",
		Host: "api.example.com",
		Path: "/v1/private?api_key=secret#frag",
	})
	if err != nil {
		t.Fatalf("NetworkAuditRecordCommand returned error: %v", err)
	}
	if event.Host != "api.example.com" || event.Path != "/..." {
		t.Fatalf("unexpected redacted metadata: host=%q path=%q", event.Host, event.Path)
	}
	if strings.Contains(event.Path, "api_key") || strings.Contains(event.Path, "secret") {
		t.Fatalf("path still contains query secret: %#v", event)
	}

	recent := recorder.Recent(networkaudit.Filter{Kind: networkaudit.KindNetwork, Limit: 10})
	if len(recent.Events) != 1 {
		t.Fatalf("recent events len = %d, want 1", len(recent.Events))
	}
	stored := recent.Events[0]
	if stored.Path != "/..." || strings.Contains(stored.Path, "api_key") || strings.Contains(stored.Path, "secret") {
		t.Fatalf("stored event path was not redacted before storage: %#v", stored)
	}
	if !containsLabel(stored.Redactions, "query redacted") || !containsLabel(stored.Redactions, "path redacted") {
		t.Fatalf("stored redactions = %#v, want path/query labels", stored.Redactions)
	}
}

func containsLabel(labels []string, want string) bool {
	for _, label := range labels {
		if label == want {
			return true
		}
	}
	return false
}

func TestNetworkAuditRpcContractIsRegistered(t *testing.T) {
	var _ networkAuditRpcSubset = wshrpc.WshRpcInterface(nil)
	var _ networkAuditRpcSubset = (*wshserver.WshServer)(nil)

	if wps.Event_NetworkAuditUpdate != "networkaudit:update" {
		t.Fatalf("event name = %q, want networkaudit:update", wps.Event_NetworkAuditUpdate)
	}
	if typ := tsgen.WaveEventDataTypes[wps.Event_NetworkAuditUpdate]; typ != reflect.TypeOf(wshrpc.NetworkAuditSummary{}) {
		t.Fatalf("event type = %v, want NetworkAuditSummary", typ)
	}

	found := false
	for _, eventName := range wps.AllEvents {
		if eventName == wps.Event_NetworkAuditUpdate {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("%q missing from wps.AllEvents", wps.Event_NetworkAuditUpdate)
	}
}

func TestNetworkAuditServerUsesDefaultRecorder(t *testing.T) {
	recorder := networkaudit.DefaultRecorder()
	recorder.Clear()
	recorder.SetRecording(true)
	t.Cleanup(func() {
		recorder.Clear()
		recorder.SetRecording(false)
	})

	server := &wshserver.WshServer{}
	event, err := server.NetworkAuditRecordCommand(context.Background(), wshrpc.NetworkAuditEvent{
		Kind:   string(networkaudit.KindLocal),
		Type:   "shell",
		Target: "npm test",
	})
	if err != nil {
		t.Fatalf("NetworkAuditRecordCommand returned error: %v", err)
	}
	if event.Id == "" {
		t.Fatalf("recorded event missing id: %#v", event)
	}

	recent := networkaudit.DefaultRecorder().Recent(networkaudit.Filter{Kind: networkaudit.KindLocal, Limit: 10})
	if len(recent.Events) != 1 || recent.Events[0].Id != event.Id {
		t.Fatalf("default recorder did not receive server event: %#v event=%#v", recent, event)
	}

	rpcRecent, err := server.NetworkAuditRecentCommand(context.Background(), wshrpc.NetworkAuditRecentRequest{Kind: string(networkaudit.KindLocal), Limit: 10})
	if err != nil {
		t.Fatalf("NetworkAuditRecentCommand returned error: %v", err)
	}
	if len(rpcRecent.Events) != 1 || rpcRecent.Events[0].Id != event.Id {
		t.Fatalf("RPC recent did not read default recorder state: %#v event=%#v", rpcRecent, event)
	}
}
