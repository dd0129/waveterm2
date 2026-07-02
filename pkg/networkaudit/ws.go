// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import "strconv"

type LocalWSMeta struct {
	StableId    string
	Command     string
	DurationMs  int64
	InMessages  int64
	OutMessages int64
	InBytes     int64
	OutBytes    int64
	Error       string
}

type LocalSSEMeta struct {
	Route      string
	DurationMs int64
	Events     int64
	Bytes      int64
	Error      string
}

type VDOMMeta struct {
	BlockId    string
	Method     string
	URL        string
	Status     int
	DurationMs int64
	ReqBytes   int64
	RespBytes  int64
	Error      string
}

func RecordLocalWS(meta LocalWSMeta) {
	event := Event{
		Kind:       KindNetwork,
		Type:       "websocket",
		Actor:      "waveterm",
		Target:     meta.StableId,
		Status:     "closed",
		Summary:    meta.Command,
		DurationMs: meta.DurationMs,
		ReqBytes:   meta.InBytes,
		RespBytes:  meta.OutBytes,
		Meta: map[string]any{
			"phase":       "closed",
			"inmessages":  meta.InMessages,
			"outmessages": meta.OutMessages,
		},
	}
	if meta.Error != "" {
		event.Status = "error"
		event.Flags = append(event.Flags, "error")
	}
	DefaultRecorder().Record(event)
}

func RecordLocalWSOpen(meta LocalWSMeta) {
	event := Event{
		Kind:    KindNetwork,
		Type:    "websocket",
		Actor:   "waveterm",
		Target:  meta.StableId,
		Status:  "open",
		Summary: meta.Command,
		Meta: map[string]any{
			"phase": "open",
		},
	}
	DefaultRecorder().Record(event)
}

func RecordLocalSSE(meta LocalSSEMeta) {
	event := Event{
		Kind:       KindNetwork,
		Type:       "sse",
		Actor:      "waveterm",
		Target:     meta.Route,
		Status:     "closed",
		DurationMs: meta.DurationMs,
		RespBytes:  meta.Bytes,
		Meta: map[string]any{
			"phase":  "closed",
			"events": meta.Events,
		},
	}
	if meta.Error != "" {
		event.Status = "error"
		event.Flags = append(event.Flags, "error")
	}
	DefaultRecorder().Record(event)
}

func RecordLocalSSEOpen(meta LocalSSEMeta) {
	event := Event{
		Kind:   KindNetwork,
		Type:   "sse",
		Actor:  "waveterm",
		Target: meta.Route,
		Status: "open",
		Meta: map[string]any{
			"phase": "open",
		},
	}
	DefaultRecorder().Record(event)
}

func RecordVDOMRequest(meta VDOMMeta) {
	host, path, labels := RedactURL(meta.URL, false, false)
	event := Event{
		Kind:       KindNetwork,
		Type:       "vdom-request",
		BlockId:    meta.BlockId,
		Method:     meta.Method,
		Host:       host,
		Path:       path,
		DurationMs: meta.DurationMs,
		ReqBytes:   meta.ReqBytes,
		RespBytes:  meta.RespBytes,
		Redactions: labels,
	}
	if meta.Status != 0 {
		event.Status = strconv.Itoa(meta.Status)
	}
	if meta.Error != "" {
		event.Status = "error"
		event.Flags = append(event.Flags, "error")
	}
	DefaultRecorder().Record(event)
}
