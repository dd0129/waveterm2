// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package cmd

import (
	"fmt"
	"time"

	"github.com/spf13/cobra"
	"github.com/wavetermdev/waveterm/pkg/waveobj"
	"github.com/wavetermdev/waveterm/pkg/wps"
	"github.com/wavetermdev/waveterm/pkg/wshrpc"
	"github.com/wavetermdev/waveterm/pkg/wshrpc/wshclient"
)

// AgentStatusPersistCount controls how many recent agent:status events the broker keeps
// (per-scope and in the all-scopes "" bucket). The Agent Hub reads this history on mount to
// restore agents that reported before it subscribed, so it must be >1 to recover multiple agents.
const AgentStatusPersistCount = 200

var agentCmd = &cobra.Command{
	Use:   "agent",
	Short: "report AI agent status to the Wave Agent Hub",
}

var agentStatusCmd = &cobra.Command{
	Use:                   "status <state>",
	Short:                 "report this block's AI agent status to the Agent Hub",
	Long:                  `Report the running state of the AI coding agent in this block to the Wave Agent Hub. Intended to be called from agent CLI hooks (e.g. Claude Code hooks). <state> is one of: idle, running, waiting-input, waiting-approval, done.`,
	Args:                  cobra.ExactArgs(1),
	RunE:                  agentStatusRun,
	PreRunE:               preRunSetupRpcClient,
	DisableFlagsInUseLine: true,
}

var (
	agentStatusAgent string
	agentStatusTool  string
	agentStatusTask  string
)

func init() {
	rootCmd.AddCommand(agentCmd)
	agentCmd.AddCommand(agentStatusCmd)
	agentStatusCmd.Flags().StringVar(&agentStatusAgent, "agent", "", "agent name (e.g. claude, codex, gemini)")
	agentStatusCmd.Flags().StringVar(&agentStatusTool, "tool", "", "tool name awaiting approval (used with waiting-approval)")
	agentStatusCmd.Flags().StringVar(&agentStatusTask, "task", "", "short task description")
}

func agentStatusRun(cmd *cobra.Command, args []string) (rtnErr error) {
	defer func() {
		sendActivity("agent:status", rtnErr == nil)
	}()

	status := args[0]
	if !wshrpc.IsValidAgentStatus(status) {
		OutputHelpMessage(cmd)
		return fmt.Errorf("invalid status %q (must be one of: idle, running, waiting-input, waiting-approval, done)", status)
	}

	oref, err := resolveBlockArg()
	if err != nil {
		return fmt.Errorf("resolving block: %v", err)
	}
	if oref.OType != waveobj.OType_Block {
		return fmt.Errorf("agent status must target a block (got %q)", oref.OType)
	}

	event := buildAgentStatusEvent(oref, status, agentStatusAgent, agentStatusTool, agentStatusTask)
	err = wshclient.EventPublishCommand(RpcClient, event, &wshrpc.RpcOpts{NoResponse: true})
	if err != nil {
		return fmt.Errorf("publishing agent status event: %v", err)
	}
	return nil
}

func buildAgentStatusEvent(oref *waveobj.ORef, status, agent, tool, task string) wps.WaveEvent {
	return wps.WaveEvent{
		Event:   wps.Event_AgentStatus,
		Scopes:  []string{oref.String()},
		Persist: AgentStatusPersistCount,
		Data: wshrpc.AgentStatusData{
			BlockId: oref.OID,
			Status:  status,
			Agent:   agent,
			Tool:    tool,
			Task:    task,
			Ts:      time.Now().UnixMilli(),
		},
	}
}
