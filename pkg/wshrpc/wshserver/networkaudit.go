// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package wshserver

import (
	"context"
	"errors"

	"github.com/wavetermdev/waveterm/pkg/networkaudit"
	"github.com/wavetermdev/waveterm/pkg/wps"
	"github.com/wavetermdev/waveterm/pkg/wshrpc"
)

func init() {
	networkaudit.InstallPublisher(func(summary networkaudit.Summary) {
		wps.Broker.Publish(wps.WaveEvent{
			Event:   wps.Event_NetworkAuditUpdate,
			Persist: 20,
			Data:    networkAuditSummaryToRPC(summary),
		})
	})
}

func (ws *WshServer) NetworkAuditRecentCommand(ctx context.Context, data wshrpc.NetworkAuditRecentRequest) (*wshrpc.NetworkAuditRecentResponse, error) {
	recent := networkaudit.DefaultRecorder().Recent(networkAuditFilterFromRPC(data))
	return networkAuditRecentToRPC(recent), nil
}

func (ws *WshServer) NetworkAuditConfigCommand(ctx context.Context, data wshrpc.NetworkAuditConfigRequest) (*wshrpc.NetworkAuditSummary, error) {
	if data.Recording != nil {
		summary := networkaudit.DefaultRecorder().SetRecording(*data.Recording)
		rpcSummary := networkAuditSummaryToRPC(summary)
		return &rpcSummary, nil
	}
	summary := networkaudit.DefaultRecorder().Summary()
	rpcSummary := networkAuditSummaryToRPC(summary)
	return &rpcSummary, nil
}

func (ws *WshServer) NetworkAuditClearCommand(ctx context.Context) (*wshrpc.NetworkAuditSummary, error) {
	summary := networkaudit.DefaultRecorder().Clear()
	rpcSummary := networkAuditSummaryToRPC(summary)
	return &rpcSummary, nil
}

func (ws *WshServer) NetworkAuditRecordCommand(ctx context.Context, data wshrpc.NetworkAuditEvent) (*wshrpc.NetworkAuditEvent, error) {
	event, stored := networkaudit.DefaultRecorder().Record(networkAuditEventFromRPC(data))
	if !stored {
		return nil, errors.New("network audit recording is paused")
	}
	rpcEvent := networkAuditEventToRPC(event)
	return &rpcEvent, nil
}

func networkAuditEventFromRPC(event wshrpc.NetworkAuditEvent) networkaudit.Event {
	return networkaudit.Event{
		Id:            event.Id,
		Ts:            event.Ts,
		Kind:          networkaudit.EventKind(event.Kind),
		Type:          event.Type,
		Actor:         event.Actor,
		BlockId:       event.BlockId,
		TabId:         event.TabId,
		SessionId:     event.SessionId,
		CorrelationId: event.CorrelationId,
		Process:       event.Process,
		Pid:           event.Pid,
		Method:        event.Method,
		Host:          event.Host,
		Port:          event.Port,
		Path:          event.Path,
		Status:        event.Status,
		DurationMs:    event.DurationMs,
		ReqBytes:      event.ReqBytes,
		RespBytes:     event.RespBytes,
		Target:        event.Target,
		Summary:       event.Summary,
		Preview:       event.Preview,
		Redactions:    append([]string(nil), event.Redactions...),
		Flags:         append([]string(nil), event.Flags...),
		Meta:          cloneNetworkAuditMeta(event.Meta),
	}
}

func networkAuditEventToRPC(event networkaudit.Event) wshrpc.NetworkAuditEvent {
	return wshrpc.NetworkAuditEvent{
		Id:            event.Id,
		Ts:            event.Ts,
		Kind:          string(event.Kind),
		Type:          event.Type,
		Actor:         event.Actor,
		BlockId:       event.BlockId,
		TabId:         event.TabId,
		SessionId:     event.SessionId,
		CorrelationId: event.CorrelationId,
		Process:       event.Process,
		Pid:           event.Pid,
		Method:        event.Method,
		Host:          event.Host,
		Port:          event.Port,
		Path:          event.Path,
		Status:        event.Status,
		DurationMs:    event.DurationMs,
		ReqBytes:      event.ReqBytes,
		RespBytes:     event.RespBytes,
		Target:        event.Target,
		Summary:       event.Summary,
		Preview:       event.Preview,
		Redactions:    append([]string(nil), event.Redactions...),
		Flags:         append([]string(nil), event.Flags...),
		Meta:          cloneNetworkAuditMeta(event.Meta),
	}
}

func networkAuditFilterFromRPC(filter wshrpc.NetworkAuditRecentRequest) networkaudit.Filter {
	return networkaudit.Filter{
		Kind:          networkaudit.EventKind(filter.Kind),
		Query:         filter.Query,
		Type:          filter.Type,
		CorrelationId: filter.CorrelationId,
		Start:         filter.Start,
		Limit:         filter.Limit,
	}
}

func networkAuditSummaryToRPC(summary networkaudit.Summary) wshrpc.NetworkAuditSummary {
	return wshrpc.NetworkAuditSummary{
		Recording:    summary.Recording,
		Total:        summary.Total,
		Network:      summary.Network,
		Local:        summary.Local,
		RingMax:      summary.RingMax,
		PreviewBytes: summary.PreviewBytes,
		LastEventTs:  summary.LastEventTs,
	}
}

func networkAuditRecentToRPC(recent networkaudit.RecentResponse) *wshrpc.NetworkAuditRecentResponse {
	events := make([]wshrpc.NetworkAuditEvent, 0, len(recent.Events))
	for _, event := range recent.Events {
		events = append(events, networkAuditEventToRPC(event))
	}
	return &wshrpc.NetworkAuditRecentResponse{
		Events:        events,
		Summary:       networkAuditSummaryToRPC(recent.Summary),
		TotalCount:    recent.TotalCount,
		FilteredCount: recent.FilteredCount,
		Start:         recent.Start,
		Limit:         recent.Limit,
	}
}

func cloneNetworkAuditMeta(meta map[string]any) map[string]any {
	if meta == nil {
		return nil
	}
	cloned := make(map[string]any, len(meta))
	for key, value := range meta {
		cloned[key] = value
	}
	return cloned
}
