// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import (
	"fmt"
	"strings"
	"sync"
	"time"
)

type Store struct {
	mu      sync.RWMutex
	config  Config
	events  []Event
	counter int64
}

func NewStore(config Config) *Store {
	if config.RingMax <= 0 {
		config.RingMax = DefaultRingMax
	}
	if config.PreviewBytes <= 0 {
		config.PreviewBytes = DefaultPreviewBytes
	}
	return &Store{config: config, events: make([]Event, 0, config.RingMax)}
}

func (s *Store) SetRecording(recording bool) Summary {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.config.Recording = recording
	return s.summaryLocked()
}

func (s *Store) Recording() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.config.Recording
}

func (s *Store) Add(event Event) (Event, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.config.Recording {
		return Event{}, false
	}
	s.counter++
	event = s.normalizeEventLocked(event)
	s.events = append(s.events, event)
	if len(s.events) > s.config.RingMax {
		s.events = append([]Event(nil), s.events[len(s.events)-s.config.RingMax:]...)
	}
	return cloneEvent(event), true
}

func (s *Store) Recent(filter Filter) RecentResponse {
	s.mu.RLock()
	defer s.mu.RUnlock()

	filtered := make([]Event, 0, len(s.events))
	for idx := len(s.events) - 1; idx >= 0; idx-- {
		event := s.events[idx]
		if eventMatchesFilter(event, filter) {
			filtered = append(filtered, cloneEvent(event))
		}
	}

	start := filter.Start
	if start < 0 {
		start = 0
	}
	limit := filter.Limit
	if limit <= 0 {
		limit = len(filtered)
	}
	end := start + limit
	if start > len(filtered) {
		start = len(filtered)
	}
	if end > len(filtered) {
		end = len(filtered)
	}

	return RecentResponse{
		Events:        filtered[start:end],
		Summary:       s.summaryLocked(),
		TotalCount:    len(s.events),
		FilteredCount: len(filtered),
		Start:         start,
		Limit:         limit,
	}
}

func (s *Store) Clear() Summary {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.events = s.events[:0]
	return s.summaryLocked()
}

func (s *Store) Summary() Summary {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.summaryLocked()
}

func (s *Store) normalizeEventLocked(event Event) Event {
	if event.Id == "" {
		event.Id = fmt.Sprintf("audit-%d-%d", time.Now().UnixNano(), s.counter)
	}
	if event.Ts == 0 {
		event.Ts = time.Now().UnixMilli()
	}
	if event.CorrelationId == "" {
		event.CorrelationId = deriveCorrelationId(event)
	}
	if event.Target != "" {
		target, labels := RedactTarget(event.Target)
		event.Target = target
		event.Redactions = append(event.Redactions, labels...)
	}
	if event.Host != "" || event.Path != "" {
		host, path, labels := redactHostPath(event.Host, event.Path, s.config)
		event.Host = host
		event.Path = path
		event.Redactions = append(event.Redactions, labels...)
	}
	if event.Summary != "" {
		summary, labels := RedactPreview(event.Summary, s.config.PreviewBytes)
		event.Summary = summary
		event.Redactions = append(event.Redactions, labels...)
	}
	if event.Preview != "" {
		preview, labels := RedactPreview(event.Preview, s.config.PreviewBytes)
		event.Preview = preview
		event.Redactions = append(event.Redactions, labels...)
	}
	if event.Meta != nil {
		meta, labels := sanitizeMeta(event.Meta, s.config.PreviewBytes)
		event.Meta = meta
		event.Redactions = append(event.Redactions, labels...)
	}
	event.Redactions = dedupeLabels(event.Redactions)
	event.Flags = dedupeLabels(event.Flags)
	return event
}

func deriveCorrelationId(event Event) string {
	switch {
	case strings.TrimSpace(event.SessionId) != "":
		return "session:" + strings.TrimSpace(event.SessionId)
	case strings.TrimSpace(event.BlockId) != "":
		return "block:" + strings.TrimSpace(event.BlockId)
	case event.Pid > 0:
		return fmt.Sprintf("pid:%d", event.Pid)
	default:
		return ""
	}
}

func redactHostPath(host string, path string, config Config) (string, string, []string) {
	host = strings.TrimSpace(host)
	path = strings.TrimSpace(path)
	if strings.Contains(host, "://") {
		return RedactURL(host, config.StoreHosts, config.StorePaths)
	}
	if strings.Contains(path, "://") {
		return RedactURL(path, config.StoreHosts, config.StorePaths)
	}
	if host != "" {
		rawURL := "https://" + host
		if path != "" {
			if strings.HasPrefix(path, "/") {
				rawURL += path
			} else {
				rawURL += "/" + path
			}
		}
		return RedactURL(rawURL, config.StoreHosts, config.StorePaths)
	}
	if path == "" {
		return "", "", nil
	}
	rawURL := "https://networkaudit.local"
	if strings.HasPrefix(path, "/") {
		rawURL += path
	} else {
		rawURL += "/" + path
	}
	_, redactedPath, labels := RedactURL(rawURL, true, config.StorePaths)
	return "", redactedPath, labels
}

func (s *Store) summaryLocked() Summary {
	summary := Summary{
		Recording:    s.config.Recording,
		Total:        len(s.events),
		RingMax:      s.config.RingMax,
		PreviewBytes: s.config.PreviewBytes,
	}
	for _, event := range s.events {
		switch event.Kind {
		case KindNetwork:
			summary.Network++
		case KindLocal:
			summary.Local++
		}
		if event.Ts > summary.LastEventTs {
			summary.LastEventTs = event.Ts
		}
	}
	return summary
}

func eventMatchesFilter(event Event, filter Filter) bool {
	if filter.Kind != "" && event.Kind != filter.Kind {
		return false
	}
	if filter.Type != "" && event.Type != filter.Type {
		return false
	}
	if filter.CorrelationId != "" && event.CorrelationId != filter.CorrelationId {
		return false
	}
	query := strings.TrimSpace(strings.ToLower(filter.Query))
	if query == "" {
		return true
	}
	for _, field := range []string{
		event.Id,
		event.Type,
		event.Actor,
		event.Host,
		event.Path,
		event.Target,
		event.Summary,
		event.CorrelationId,
		event.Process,
		event.Status,
	} {
		if strings.Contains(strings.ToLower(field), query) {
			return true
		}
	}
	return false
}

func cloneEvent(event Event) Event {
	if event.Redactions != nil {
		event.Redactions = append([]string(nil), event.Redactions...)
	}
	if event.Flags != nil {
		event.Flags = append([]string(nil), event.Flags...)
	}
	if event.Meta != nil {
		meta := make(map[string]any, len(event.Meta))
		for key, value := range event.Meta {
			meta[key] = value
		}
		event.Meta = meta
	}
	return event
}

func sanitizeMeta(meta map[string]any, maxBytes int) (map[string]any, []string) {
	cleaned := make(map[string]any, len(meta))
	labels := []string{}
	for key, value := range meta {
		if isSensitiveMetaKey(key) {
			labels = append(labels, "sensitive meta redacted")
			continue
		}
		switch typed := value.(type) {
		case string:
			redacted, valueLabels := RedactPreview(typed, maxBytes)
			cleaned[key] = redacted
			labels = append(labels, valueLabels...)
		case bool, int, int8, int16, int32, int64, uint, uint8, uint16, uint32, uint64, float32, float64:
			cleaned[key] = value
		default:
			labels = append(labels, "structured meta redacted")
		}
	}
	if len(cleaned) == 0 {
		return nil, dedupeLabels(labels)
	}
	return cleaned, dedupeLabels(labels)
}

func isSensitiveMetaKey(key string) bool {
	normalized := strings.ToLower(strings.ReplaceAll(strings.ReplaceAll(key, "_", ""), "-", ""))
	for _, marker := range []string{
		"authorization",
		"cookie",
		"header",
		"body",
		"payload",
		"prompt",
		"response",
		"tooloutput",
		"rawinput",
		"terminalinput",
		"content",
		"diff",
		"param",
		"request",
	} {
		if strings.Contains(normalized, marker) {
			return true
		}
	}
	return false
}
