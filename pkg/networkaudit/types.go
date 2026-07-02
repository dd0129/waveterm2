// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

const (
	DefaultRingMax      = 5000
	DefaultPreviewBytes = 12 * 1024
)

type EventKind string

const (
	KindNetwork EventKind = "network"
	KindLocal   EventKind = "local"
)

type Event struct {
	Id            string         `json:"id"`
	Ts            int64          `json:"ts"`
	Kind          EventKind      `json:"kind"`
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

type Filter struct {
	Kind          EventKind `json:"kind,omitempty"`
	Query         string    `json:"query,omitempty"`
	Type          string    `json:"type,omitempty"`
	CorrelationId string    `json:"correlationid,omitempty"`
	Start         int       `json:"start,omitempty"`
	Limit         int       `json:"limit,omitempty"`
}

type Config struct {
	Recording    bool `json:"recording"`
	RingMax      int  `json:"ringmax"`
	PreviewBytes int  `json:"previewbytes"`
	StoreHosts   bool `json:"storehosts"`
	StorePaths   bool `json:"storepaths"`
}

type Summary struct {
	Recording    bool  `json:"recording"`
	Total        int   `json:"total"`
	Network      int   `json:"network"`
	Local        int   `json:"local"`
	RingMax      int   `json:"ringmax"`
	PreviewBytes int   `json:"previewbytes"`
	LastEventTs  int64 `json:"lasteventts,omitempty"`
}

type RecentResponse struct {
	Events        []Event `json:"events"`
	Summary       Summary `json:"summary"`
	TotalCount    int     `json:"totalcount"`
	FilteredCount int     `json:"filteredcount"`
	Start         int     `json:"start"`
	Limit         int     `json:"limit"`
}

func DefaultConfig() Config {
	return Config{RingMax: DefaultRingMax, PreviewBytes: DefaultPreviewBytes}
}
