// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package cmd

import (
	"fmt"
	"strings"

	"github.com/spf13/cobra"
	"github.com/wavetermdev/waveterm/pkg/waveobj"
	"github.com/wavetermdev/waveterm/pkg/wshrpc"
	"github.com/wavetermdev/waveterm/pkg/wshrpc/wshclient"
)

var auditCmd = &cobra.Command{
	Use:   "audit",
	Short: "record local Network Audit events",
}

var auditEventCmd = &cobra.Command{
	Use:                   "event",
	Short:                 "record a local Network Audit event",
	RunE:                  auditEventRun,
	PreRunE:               preRunSetupRpcClient,
	DisableFlagsInUseLine: true,
}

var auditStartCmd = &cobra.Command{
	Use:                   "start",
	Short:                 "start Network Audit capture",
	RunE:                  auditStartRun,
	PreRunE:               preRunSetupRpcClient,
	DisableFlagsInUseLine: true,
}

var auditPauseCmd = &cobra.Command{
	Use:                   "pause",
	Short:                 "pause Network Audit capture",
	RunE:                  auditPauseRun,
	PreRunE:               preRunSetupRpcClient,
	DisableFlagsInUseLine: true,
}

var auditClearCmd = &cobra.Command{
	Use:                   "clear",
	Short:                 "clear Network Audit events",
	RunE:                  auditClearRun,
	PreRunE:               preRunSetupRpcClient,
	DisableFlagsInUseLine: true,
}

var auditStatusCmd = &cobra.Command{
	Use:                   "status",
	Short:                 "show Network Audit capture status",
	RunE:                  auditStatusRun,
	PreRunE:               preRunSetupRpcClient,
	DisableFlagsInUseLine: true,
}

var (
	auditEventKind      string
	auditEventType      string
	auditEventActor     string
	auditEventTarget    string
	auditEventSummary   string
	auditEventBlockId   string
	auditEventSessionId string
)

func init() {
	rootCmd.AddCommand(auditCmd)
	auditCmd.AddCommand(auditEventCmd, auditStartCmd, auditPauseCmd, auditClearCmd, auditStatusCmd)
	auditEventCmd.Flags().StringVar(&auditEventKind, "kind", "local", "event kind: local or network")
	auditEventCmd.Flags().StringVar(&auditEventType, "type", "", "event type, e.g. shell, file-read, mcp")
	auditEventCmd.Flags().StringVar(&auditEventActor, "actor", "", "event actor, e.g. codex, claude, shell")
	auditEventCmd.Flags().StringVar(&auditEventTarget, "target", "", "redacted target path, command, or URL metadata")
	auditEventCmd.Flags().StringVar(&auditEventSummary, "summary", "", "redacted event summary")
	auditEventCmd.Flags().StringVar(&auditEventBlockId, "blockid", "", "block id to associate with the event")
	auditEventCmd.Flags().StringVar(&auditEventSessionId, "sessionid", "", "session id to correlate related audit events")
}

func auditEventRun(cmd *cobra.Command, args []string) (rtnErr error) {
	defer func() {
		sendActivity("audit:event", rtnErr == nil)
	}()

	blockId := auditEventBlockId
	if blockId == "" {
		if oref, err := resolveBlockArg(); err == nil && oref.OType == waveobj.OType_Block {
			blockId = oref.OID
		}
	}

	event, err := buildAuditEvent(auditEventKind, auditEventType, auditEventActor, auditEventTarget, auditEventSummary, blockId, auditEventSessionId)
	if err != nil {
		OutputHelpMessage(cmd)
		return err
	}
	if err := recordNetworkAuditEvent(event); err != nil {
		return fmt.Errorf("recording network audit event: %v", err)
	}
	return nil
}

func auditStartRun(cmd *cobra.Command, args []string) (rtnErr error) {
	defer func() {
		sendActivity("audit:start", rtnErr == nil)
	}()
	summary, err := setNetworkAuditRecording(true)
	if err != nil {
		return err
	}
	WriteStdout("%s", formatAuditStatus(*summary))
	return nil
}

func auditPauseRun(cmd *cobra.Command, args []string) (rtnErr error) {
	defer func() {
		sendActivity("audit:pause", rtnErr == nil)
	}()
	summary, err := setNetworkAuditRecording(false)
	if err != nil {
		return err
	}
	WriteStdout("%s", formatAuditStatus(*summary))
	return nil
}

func auditClearRun(cmd *cobra.Command, args []string) (rtnErr error) {
	defer func() {
		sendActivity("audit:clear", rtnErr == nil)
	}()
	summary, err := clearNetworkAudit()
	if err != nil {
		return err
	}
	WriteStdout("%s", formatAuditStatus(*summary))
	return nil
}

func auditStatusRun(cmd *cobra.Command, args []string) (rtnErr error) {
	defer func() {
		sendActivity("audit:status", rtnErr == nil)
	}()
	summary, err := getNetworkAuditStatus()
	if err != nil {
		return err
	}
	WriteStdout("%s", formatAuditStatus(*summary))
	return nil
}

func buildAuditEvent(kind, eventType, actor, target, summary, blockId, sessionId string) (wshrpc.NetworkAuditEvent, error) {
	kind = strings.TrimSpace(kind)
	if kind == "" {
		kind = "local"
	}
	eventType = strings.TrimSpace(eventType)
	if eventType == "" {
		return wshrpc.NetworkAuditEvent{}, fmt.Errorf("audit event --type is required")
	}
	return wshrpc.NetworkAuditEvent{
		Kind:      kind,
		Type:      eventType,
		Actor:     strings.TrimSpace(actor),
		Target:    strings.TrimSpace(target),
		Summary:   strings.TrimSpace(summary),
		BlockId:   strings.TrimSpace(blockId),
		SessionId: strings.TrimSpace(sessionId),
	}, nil
}

func recordNetworkAuditEvent(event wshrpc.NetworkAuditEvent) error {
	if RpcClient == nil {
		return fmt.Errorf("nil RPC client")
	}
	_, err := wshclient.NetworkAuditRecordCommand(RpcClient, event, nil)
	return err
}

func buildAuditRecordingRequest(recording bool) wshrpc.NetworkAuditConfigRequest {
	return wshrpc.NetworkAuditConfigRequest{Recording: &recording}
}

func setNetworkAuditRecording(recording bool) (*wshrpc.NetworkAuditSummary, error) {
	if RpcClient == nil {
		return nil, fmt.Errorf("nil RPC client")
	}
	return wshclient.NetworkAuditConfigCommand(RpcClient, buildAuditRecordingRequest(recording), nil)
}

func getNetworkAuditStatus() (*wshrpc.NetworkAuditSummary, error) {
	if RpcClient == nil {
		return nil, fmt.Errorf("nil RPC client")
	}
	return wshclient.NetworkAuditConfigCommand(RpcClient, wshrpc.NetworkAuditConfigRequest{}, nil)
}

func clearNetworkAudit() (*wshrpc.NetworkAuditSummary, error) {
	if RpcClient == nil {
		return nil, fmt.Errorf("nil RPC client")
	}
	return wshclient.NetworkAuditClearCommand(RpcClient, nil)
}

func formatAuditStatus(summary wshrpc.NetworkAuditSummary) string {
	return fmt.Sprintf(
		"recording: %v\n"+
			"total: %d\n"+
			"network: %d\n"+
			"local: %d\n"+
			"ringmax: %d\n"+
			"previewbytes: %d\n"+
			"lasteventts: %d\n",
		summary.Recording,
		summary.Total,
		summary.Network,
		summary.Local,
		summary.RingMax,
		summary.PreviewBytes,
		summary.LastEventTs,
	)
}
