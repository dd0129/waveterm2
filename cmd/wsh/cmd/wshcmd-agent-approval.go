// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package cmd

import (
	"encoding/base64"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/spf13/cobra"
	"github.com/wavetermdev/waveterm/pkg/waveobj"
	"github.com/wavetermdev/waveterm/pkg/wshrpc"
	"github.com/wavetermdev/waveterm/pkg/wshrpc/wshclient"
)

var agentApprovalCmd = &cobra.Command{
	Use:                   "approval-request",
	Short:                 "request human approval for an agent action (blocks until approved or denied)",
	Long:                  `Send an approval request to the Wave Agent Hub and block until the user approves or denies. Exits 0 on allow/allow-always, exits 1 on deny or timeout.`,
	RunE:                  agentApprovalRun,
	PreRunE:               preRunSetupRpcClient,
	DisableFlagsInUseLine: true,
}

var (
	agentApprovalAgent     string
	agentApprovalTool      string
	agentApprovalFile      string
	agentApprovalOld       string
	agentApprovalNew       string
	agentApprovalTask      string
	agentApprovalTags      string
	agentApprovalTimeoutMs int
)

func init() {
	agentCmd.AddCommand(agentApprovalCmd)
	agentApprovalCmd.Flags().StringVar(&agentApprovalAgent, "agent", "", "agent name (e.g. claude, codex, gemini)")
	agentApprovalCmd.Flags().StringVar(&agentApprovalTool, "tool", "Edit", "tool name (e.g. Edit, Run, Write)")
	agentApprovalCmd.Flags().StringVar(&agentApprovalFile, "file", "", "file path being modified")
	agentApprovalCmd.Flags().StringVar(&agentApprovalOld, "old", "", "original file contents (base64-encoded)")
	agentApprovalCmd.Flags().StringVar(&agentApprovalNew, "new", "", "modified file contents (base64-encoded)")
	agentApprovalCmd.Flags().StringVar(&agentApprovalTask, "task", "", "short task description shown to user")
	agentApprovalCmd.Flags().StringVar(&agentApprovalTags, "tags", "", "comma-separated tags (e.g. Codex,Terminal)")
	agentApprovalCmd.Flags().IntVar(&agentApprovalTimeoutMs, "timeout", 300000, "timeout in milliseconds (default 5 minutes)")
}

func countLines(b64 string) int {
	if b64 == "" {
		return 0
	}
	decoded, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return 0
	}
	return strings.Count(string(decoded), "\n")
}

func agentApprovalRun(cmd *cobra.Command, args []string) (rtnErr error) {
	defer func() {
		sendActivity("agent:approval-request", rtnErr == nil)
	}()

	oref, err := resolveBlockArg()
	if err != nil {
		return fmt.Errorf("resolving block: %v", err)
	}
	if oref.OType != waveobj.OType_Block {
		return fmt.Errorf("approval-request must target a block (got %q)", oref.OType)
	}

	var tags []string
	if agentApprovalTags != "" {
		for _, t := range strings.Split(agentApprovalTags, ",") {
			t = strings.TrimSpace(t)
			if t != "" {
				tags = append(tags, t)
			}
		}
	}

	oldLines := countLines(agentApprovalOld)
	newLines := countLines(agentApprovalNew)
	addCount := 0
	delCount := 0
	if newLines >= oldLines {
		addCount = newLines - oldLines
	} else {
		delCount = oldLines - newLines
	}

	data := wshrpc.AgentApprovalRequestData{
		RequestId:          uuid.New().String(),
		BlockId:            oref.OID,
		Agent:              agentApprovalAgent,
		Tool:               agentApprovalTool,
		TaskEcho:           agentApprovalTask,
		Tags:               tags,
		FilePath:           agentApprovalFile,
		OriginalContents64: agentApprovalOld,
		ModifiedContents64: agentApprovalNew,
		AddCount:           addCount,
		DelCount:           delCount,
		TimeoutMs:          agentApprovalTimeoutMs,
		Ts:                 time.Now().UnixMilli(),
	}

	decision, err := wshclient.AgentApprovalRequestCommand(RpcClient, data, &wshrpc.RpcOpts{Timeout: 300000})
	if err != nil {
		fmt.Fprintf(os.Stderr, "approval-request error: %v\n", err)
		os.Exit(1)
	}

	if decision == wshrpc.DecisionDeny {
		os.Exit(1)
	}
	return nil
}
