// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package cmd

import (
	"testing"

	"github.com/wavetermdev/waveterm/pkg/waveobj"
	"github.com/wavetermdev/waveterm/pkg/wps"
	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

func TestBuildAgentStatusEvent(t *testing.T) {
	oref := &waveobj.ORef{OType: waveobj.OType_Block, OID: "aabbccdd-1234-5678-9012-abcdef012345"}

	ev := buildAgentStatusEvent(oref, wshrpc.AgentStatus_Running, "claude", "Bash", "fix tests")

	if ev.Event != wps.Event_AgentStatus {
		t.Errorf("event name: got %q, want %q", ev.Event, wps.Event_AgentStatus)
	}
	if len(ev.Scopes) != 1 || ev.Scopes[0] != oref.String() {
		t.Errorf("scopes: got %v, want [%q]", ev.Scopes, oref.String())
	}
	if ev.Persist != AgentStatusPersistCount {
		t.Errorf("persist: got %d, want %d", ev.Persist, AgentStatusPersistCount)
	}

	data, ok := ev.Data.(wshrpc.AgentStatusData)
	if !ok {
		t.Fatalf("data type: got %T, want wshrpc.AgentStatusData", ev.Data)
	}
	if data.BlockId != oref.OID {
		t.Errorf("blockid: got %q, want %q", data.BlockId, oref.OID)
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

func TestBuildAgentStatusEventEmptyOptionals(t *testing.T) {
	oref := &waveobj.ORef{OType: waveobj.OType_Block, OID: "aabbccdd-1234-5678-9012-abcdef012345"}
	ev := buildAgentStatusEvent(oref, wshrpc.AgentStatus_Done, "", "", "")
	data, ok := ev.Data.(wshrpc.AgentStatusData)
	if !ok {
		t.Fatalf("data type: got %T, want wshrpc.AgentStatusData", ev.Data)
	}
	if data.Agent != "" || data.Tool != "" || data.Task != "" {
		t.Errorf("expected empty optionals, got agent=%q tool=%q task=%q", data.Agent, data.Tool, data.Task)
	}
}
