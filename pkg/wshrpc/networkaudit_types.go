// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package wshrpc

type NetworkAuditEvent struct {
	Id            string         `json:"id"`
	Ts            int64          `json:"ts"`
	Kind          string         `json:"kind"`
	Type          string         `json:"type"`
	Actor         string         `json:"actor,omitempty"`
	BlockId       string         `json:"blockid,omitempty"`
	TabId         string         `json:"tabid,omitempty"`
	SessionId     string         `json:"sessionid,omitempty"`
	CorrelationId string         `json:"correlationid,omitempty"`
	Process       string         `json:"process,omitempty"`
	Pid           int            `json:"pid,omitempty"`
	Method        string         `json:"method,omitempty"`
	Host          string         `json:"host,omitempty"`
	Port          int            `json:"port,omitempty"`
	Path          string         `json:"path,omitempty"`
	Status        string         `json:"status,omitempty"`
	DurationMs    int64          `json:"durationms,omitempty"`
	ReqBytes      int64          `json:"reqbytes,omitempty"`
	RespBytes     int64          `json:"respbytes,omitempty"`
	Target        string         `json:"target,omitempty"`
	Summary       string         `json:"summary,omitempty"`
	Preview       string         `json:"preview,omitempty"`
	Redactions    []string       `json:"redactions,omitempty"`
	Flags         []string       `json:"flags,omitempty"`
	Meta          map[string]any `json:"meta,omitempty"`
}

type NetworkAuditRecentRequest struct {
	Kind          string `json:"kind,omitempty"`
	Query         string `json:"query,omitempty"`
	Type          string `json:"type,omitempty"`
	CorrelationId string `json:"correlationid,omitempty"`
	Start         int    `json:"start,omitempty"`
	Limit         int    `json:"limit,omitempty"`
}

type NetworkAuditSummary struct {
	Recording    bool  `json:"recording"`
	Total        int   `json:"total"`
	Network      int   `json:"network"`
	Local        int   `json:"local"`
	RingMax      int   `json:"ringmax"`
	PreviewBytes int   `json:"previewbytes"`
	LastEventTs  int64 `json:"lasteventts,omitempty"`
}

type NetworkAuditRecentResponse struct {
	Events        []NetworkAuditEvent `json:"events"`
	Summary       NetworkAuditSummary `json:"summary"`
	TotalCount    int                 `json:"totalcount"`
	FilteredCount int                 `json:"filteredcount"`
	Start         int                 `json:"start"`
	Limit         int                 `json:"limit"`
}

type NetworkAuditConfigRequest struct {
	Recording *bool `json:"recording,omitempty"`
}
