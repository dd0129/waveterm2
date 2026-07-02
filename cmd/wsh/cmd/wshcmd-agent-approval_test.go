// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package cmd

import (
	"encoding/base64"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/wavetermdev/waveterm/pkg/wps"
	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

type mockApprovalBroker struct {
	lock   sync.Mutex
	events []wps.WaveEvent
}

func (m *mockApprovalBroker) SendEvent(routeId string, event wps.WaveEvent) {
	m.lock.Lock()
	defer m.lock.Unlock()
	m.events = append(m.events, event)
}

func TestAgentApprovalRequestDataContract(t *testing.T) {
	originalContents := `{"timeout": 5000}`
	modifiedContents := `{"timeout": 30000}`
	originalB64 := base64.StdEncoding.EncodeToString([]byte(originalContents))
	modifiedB64 := base64.StdEncoding.EncodeToString([]byte(modifiedContents))

	data := wshrpc.AgentApprovalRequestData{
		RequestId:          uuid.New().String(),
		BlockId:            "test-block-123",
		Agent:              "claude",
		Tool:               "Edit",
		TaskEcho:           "You: Update the config file",
		Tags:               []string{"Codex", "Terminal"},
		FilePath:           "src/config.json",
		OriginalContents64: originalB64,
		ModifiedContents64: modifiedB64,
		AddCount:           0,
		DelCount:           0,
		TimeoutMs:          5000,
		Ts:                 time.Now().UnixMilli(),
	}

	if data.RequestId == "" {
		t.Error("RequestId must be set")
	}
	if data.BlockId == "" {
		t.Error("BlockId must be set")
	}
	if data.Agent == "" {
		t.Error("Agent must be set (drives avatar color)")
	}
	if data.Tool != "Edit" {
		t.Errorf("Tool: got %q, want %q", data.Tool, "Edit")
	}
	if data.FilePath == "" {
		t.Error("FilePath must be set")
	}
	if data.OriginalContents64 == "" {
		t.Error("OriginalContents64 must be set")
	}
	if data.ModifiedContents64 == "" {
		t.Error("ModifiedContents64 must be set")
	}

	decodedOld, err := base64.StdEncoding.DecodeString(data.OriginalContents64)
	if err != nil {
		t.Fatalf("OriginalContents64 decode: %v", err)
	}
	if string(decodedOld) != originalContents {
		t.Errorf("decoded original: got %s, want %s", string(decodedOld), originalContents)
	}

	decodedNew, err := base64.StdEncoding.DecodeString(data.ModifiedContents64)
	if err != nil {
		t.Fatalf("ModifiedContents64 decode: %v", err)
	}
	if string(decodedNew) != modifiedContents {
		t.Errorf("decoded modified: got %s, want %s", string(decodedNew), modifiedContents)
	}
}

func TestApprovalRegistryRoundTrip(t *testing.T) {
	registry := wshrpc.MakeApprovalRegistry()
	requestId := uuid.New().String()

	req := registry.Register(requestId, "route-abc", wshrpc.AgentApprovalRequestData{
		RequestId: requestId,
		BlockId:   "block-xyz",
		Agent:     "claude",
		Tool:      "Edit",
		FilePath:  "main.go",
		TimeoutMs: 5000,
		Ts:        time.Now().UnixMilli(),
	})
	if req == nil {
		t.Fatal("Register returned nil")
	}
	if req.RequestId != requestId {
		t.Errorf("registered RequestId: got %q, want %q", req.RequestId, requestId)
	}

	registry.Respond(requestId, "allow")

	if req.GetDecision() != "allow" {
		t.Errorf("decision: got %q, want %q", req.GetDecision(), "allow")
	}

	registry.Unregister(requestId)
	if registry.Get(requestId) != nil {
		t.Error("after Unregister, request should not exist")
	}
	// decision still readable post-unregister (in-memory pointer; CLI relies on this)
	if req.GetDecision() != "allow" {
		t.Errorf("post-unregister decision: got %q, want %q", req.GetDecision(), "allow")
	}
}

func TestApprovalRegistryRouteDisconnect(t *testing.T) {
	registry := wshrpc.MakeApprovalRegistry()
	routeId := "route-disconnect-test"

	req1 := registry.Register("req-1", routeId, wshrpc.AgentApprovalRequestData{RequestId: "req-1", BlockId: "block-1", Tool: "Edit"})
	req2 := registry.Register("req-2", routeId, wshrpc.AgentApprovalRequestData{RequestId: "req-2", BlockId: "block-2", Tool: "Run"})
	req3 := registry.Register("req-3", "other-route", wshrpc.AgentApprovalRequestData{RequestId: "req-3", BlockId: "block-3", Tool: "Edit"})

	registry.DenyByRouteId(routeId)

	if req1.GetDecision() != "deny" {
		t.Errorf("req1 decision after route disconnect: got %q, want %q", req1.GetDecision(), "deny")
	}
	if req2.GetDecision() != "deny" {
		t.Errorf("req2 decision after route disconnect: got %q, want %q", req2.GetDecision(), "deny")
	}
	if req3.GetDecision() != "" {
		t.Errorf("req3 from other route should still be pending (decision empty), got %q", req3.GetDecision())
	}

	if registry.Get("req-1") != nil {
		t.Error("req-1 should be unregistered after disconnect")
	}
	if registry.Get("req-2") != nil {
		t.Error("req-2 should be unregistered after disconnect")
	}
	if registry.Get("req-3") == nil {
		t.Error("req-3 should still be registered (different route)")
	}
}

func TestApprovalRegistryBrokerRoundTrip(t *testing.T) {
	broker := wps.MakeBroker()
	mock := &mockApprovalBroker{events: []wps.WaveEvent{}}
	broker.SetClient(mock)

	blockId := "block-test"
	broker.Subscribe("route-approver", wps.SubscriptionRequest{
		Event:  wps.Event_AgentApprovalRequest,
		Scopes: []string{blockId},
	})

	data := wshrpc.AgentApprovalRequestData{
		RequestId: "req-approval-123",
		BlockId:   blockId,
		Agent:     "claude",
		Tool:      "Edit",
		TaskEcho:  "You: fix the bug",
		FilePath:  "src/main.go",
		AddCount:  3,
		DelCount:  1,
		TimeoutMs: 5000,
		Ts:        time.Now().UnixMilli(),
	}
	broker.Publish(wps.WaveEvent{
		Event:   wps.Event_AgentApprovalRequest,
		Scopes:  []string{blockId},
		Persist: 1,
		Data:    data,
	})

	mock.lock.Lock()
	received := mock.events
	mock.lock.Unlock()

	if len(received) != 1 {
		t.Fatalf("expected 1 event, got %d", len(received))
	}
	got := received[0]
	if got.Event != wps.Event_AgentApprovalRequest {
		t.Errorf("event name: got %q, want %q", got.Event, wps.Event_AgentApprovalRequest)
	}
	gotData, ok := got.Data.(wshrpc.AgentApprovalRequestData)
	if !ok {
		t.Fatalf("data type: got %T, want wshrpc.AgentApprovalRequestData", got.Data)
	}
	if gotData.RequestId != "req-approval-123" {
		t.Errorf("requestId: got %q, want %q", gotData.RequestId, "req-approval-123")
	}
	if gotData.Tool != "Edit" {
		t.Errorf("tool: got %q, want %q", gotData.Tool, "Edit")
	}
	if gotData.AddCount != 3 {
		t.Errorf("addcount: got %d, want %d", gotData.AddCount, 3)
	}
}
