// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package wshrpc

const (
	AgentStatus_Idle            = "idle"
	AgentStatus_Running         = "running"
	AgentStatus_WaitingInput    = "waiting-input"
	AgentStatus_WaitingApproval = "waiting-approval"
	AgentStatus_Done            = "done"
)

// AgentStatusData reports the live state of an AI coding agent (e.g. Claude Code,
// Codex, Gemini) running inside a terminal block. It is published over WPS as
// Event_AgentStatus, scoped to the block's ORef, and aggregated by the Agent Hub.
type AgentStatusData struct {
	BlockId string `json:"blockid"`
	Status  string `json:"status"`
	Agent   string `json:"agent,omitempty"`
	Tool    string `json:"tool,omitempty"`
	Task    string `json:"task,omitempty"`
	Ts      int64  `json:"ts,omitempty"`
}

var validAgentStatuses = map[string]bool{
	AgentStatus_Idle:            true,
	AgentStatus_Running:         true,
	AgentStatus_WaitingInput:    true,
	AgentStatus_WaitingApproval: true,
	AgentStatus_Done:            true,
}

func IsValidAgentStatus(status string) bool {
	return validAgentStatuses[status]
}
