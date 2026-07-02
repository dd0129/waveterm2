// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package cmd

import (
	"sync"
	"testing"

	"github.com/wavetermdev/waveterm/pkg/waveobj"
	"github.com/wavetermdev/waveterm/pkg/wps"
	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

type mockBrokerClient struct {
	lock   sync.Mutex
	events map[string][]wps.WaveEvent
}

func (m *mockBrokerClient) SendEvent(routeId string, event wps.WaveEvent) {
	m.lock.Lock()
	defer m.lock.Unlock()
	m.events[routeId] = append(m.events[routeId], event)
}

func (m *mockBrokerClient) eventsFor(routeId string) []wps.WaveEvent {
	m.lock.Lock()
	defer m.lock.Unlock()
	return m.events[routeId]
}

func TestAgentStatusBrokerRoundTrip(t *testing.T) {
	broker := wps.MakeBroker()
	mock := &mockBrokerClient{events: map[string][]wps.WaveEvent{}}
	broker.SetClient(mock)

	orefA := &waveobj.ORef{OType: waveobj.OType_Block, OID: "aaaaaaaa-1111-2222-3333-444444444444"}
	orefB := &waveobj.ORef{OType: waveobj.OType_Block, OID: "bbbbbbbb-5555-6666-7777-888888888888"}

	broker.Subscribe("route-hud", wps.SubscriptionRequest{
		Event:     wps.Event_AgentStatus,
		AllScopes: true,
	})
	broker.Subscribe("route-blockA", wps.SubscriptionRequest{
		Event:  wps.Event_AgentStatus,
		Scopes: []string{orefA.String()},
	})
	broker.Subscribe("route-blockB", wps.SubscriptionRequest{
		Event:  wps.Event_AgentStatus,
		Scopes: []string{orefB.String()},
	})

	ev := buildAgentStatusEvent(orefA, wshrpc.AgentStatus_Running, "claude", "Bash", "fix tests")
	broker.Publish(ev)

	hudEvents := mock.eventsFor("route-hud")
	if len(hudEvents) != 1 {
		t.Fatalf("route-hud: got %d events, want 1", len(hudEvents))
	}

	blockAEvents := mock.eventsFor("route-blockA")
	if len(blockAEvents) != 1 {
		t.Errorf("route-blockA: got %d events, want 1", len(blockAEvents))
	}

	blockBEvents := mock.eventsFor("route-blockB")
	if len(blockBEvents) != 0 {
		t.Errorf("route-blockB: got %d events, want 0 (scope isolation broken)", len(blockBEvents))
	}

	got := hudEvents[0]
	if got.Event != wps.Event_AgentStatus {
		t.Errorf("event name: got %q, want %q", got.Event, wps.Event_AgentStatus)
	}
	data, ok := got.Data.(wshrpc.AgentStatusData)
	if !ok {
		t.Fatalf("data type: got %T, want wshrpc.AgentStatusData", got.Data)
	}
	if data.BlockId != orefA.OID {
		t.Errorf("blockid: got %q, want %q", data.BlockId, orefA.OID)
	}
	if data.Status != wshrpc.AgentStatus_Running {
		t.Errorf("status: got %q, want %q", data.Status, wshrpc.AgentStatus_Running)
	}
	if data.Agent != "claude" {
		t.Errorf("agent: got %q, want %q", data.Agent, "claude")
	}
	if data.Tool != "Bash" {
		t.Errorf("tool: got %q, want %q", data.Tool, "Bash")
	}
	if data.Task != "fix tests" {
		t.Errorf("task: got %q, want %q", data.Task, "fix tests")
	}
	if data.Ts <= 0 {
		t.Errorf("ts: got %d, want >0", data.Ts)
	}
}

func TestAgentStatusBrokerPersistReplay(t *testing.T) {
	broker := wps.MakeBroker()

	orefA := &waveobj.ORef{OType: waveobj.OType_Block, OID: "aaaaaaaa-1111-2222-3333-444444444444"}

	ev := buildAgentStatusEvent(orefA, wshrpc.AgentStatus_Running, "claude", "Bash", "fix tests")
	broker.Publish(ev)

	hist := broker.ReadEventHistory(wps.Event_AgentStatus, "", 10)
	if len(hist) == 0 {
		t.Fatal("persist replay: expected at least 1 event in history, got 0")
	}

	got := hist[len(hist)-1]
	if got.Event != wps.Event_AgentStatus {
		t.Errorf("history event name: got %q, want %q", got.Event, wps.Event_AgentStatus)
	}
	data, ok := got.Data.(wshrpc.AgentStatusData)
	if !ok {
		t.Fatalf("history data type: got %T, want wshrpc.AgentStatusData", got.Data)
	}
	if data.BlockId != orefA.OID {
		t.Errorf("history blockid: got %q, want %q", data.BlockId, orefA.OID)
	}
}
