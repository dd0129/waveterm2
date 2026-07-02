// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package wshrpc

import "testing"

func TestIsValidAgentStatus(t *testing.T) {
	valid := []string{
		AgentStatus_Idle,
		AgentStatus_Running,
		AgentStatus_WaitingInput,
		AgentStatus_WaitingApproval,
		AgentStatus_Done,
	}
	for _, s := range valid {
		if !IsValidAgentStatus(s) {
			t.Errorf("expected %q to be a valid agent status", s)
		}
	}

	invalid := []string{"", "RUNNING", "waiting", "wait-approval", "complete", "foo"}
	for _, s := range invalid {
		if IsValidAgentStatus(s) {
			t.Errorf("expected %q to be an invalid agent status", s)
		}
	}
}

func TestAgentStatusConstantValues(t *testing.T) {
	// JSON-facing string values must stay lowercase + hyphenated (no underscores)
	cases := map[string]string{
		AgentStatus_Idle:            "idle",
		AgentStatus_Running:         "running",
		AgentStatus_WaitingInput:    "waiting-input",
		AgentStatus_WaitingApproval: "waiting-approval",
		AgentStatus_Done:            "done",
	}
	for got, want := range cases {
		if got != want {
			t.Errorf("agent status constant mismatch: got %q want %q", got, want)
		}
	}
}
