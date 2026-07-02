// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import (
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

type auditRoundTripper struct {
	base   http.RoundTripper
	source string
}

func WrapTransport(base http.RoundTripper, source string) http.RoundTripper {
	if base == nil {
		base = http.DefaultTransport
	}
	return &auditRoundTripper{base: base, source: source}
}

func (rt *auditRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	start := time.Now()
	resp, err := rt.base.RoundTrip(req)

	event := Event{
		Kind:   KindNetwork,
		Type:   req.URL.Scheme,
		Actor:  rt.source,
		Method: req.Method,
	}
	if event.Type == "" {
		event.Type = "http"
	}
	if req.ContentLength >= 0 {
		event.ReqBytes = req.ContentLength
	}
	host, path, labels := RedactURL(req.URL.String(), false, false)
	event.Host = host
	event.Path = path
	event.Redactions = append(event.Redactions, labels...)
	if port := req.URL.Port(); port != "" {
		if parsedPort, parseErr := strconv.Atoi(port); parseErr == nil {
			event.Port = parsedPort
		}
	}
	if resp != nil {
		event.Status = strconv.Itoa(resp.StatusCode)
		if resp.ContentLength >= 0 {
			event.RespBytes = resp.ContentLength
		}
		if strings.Contains(strings.ToLower(resp.Header.Get("Content-Type")), "text/event-stream") {
			event.Type = "sse"
			event.Flags = append(event.Flags, "streaming")
		}
	}
	if err != nil {
		event.DurationMs = time.Since(start).Milliseconds()
		event.Status = "error"
		event.Flags = append(event.Flags, "error")
		DefaultRecorder().Record(event)
		return resp, err
	}
	if resp == nil || resp.Body == nil {
		event.DurationMs = time.Since(start).Milliseconds()
		DefaultRecorder().Record(event)
		return resp, err
	}

	resp.Body = &auditResponseBody{
		body:  resp.Body,
		event: event,
		start: start,
	}
	return resp, err
}

type auditResponseBody struct {
	body   io.ReadCloser
	event  Event
	start  time.Time
	mu     sync.Mutex
	bytes  int64
	chunks int64
	once   sync.Once
}

func (body *auditResponseBody) Read(p []byte) (int, error) {
	n, err := body.body.Read(p)
	if n > 0 {
		body.mu.Lock()
		body.bytes += int64(n)
		body.chunks++
		body.mu.Unlock()
	}
	return n, err
}

func (body *auditResponseBody) Close() error {
	err := body.body.Close()
	body.once.Do(func() {
		body.mu.Lock()
		bytes := body.bytes
		chunks := body.chunks
		body.mu.Unlock()

		event := body.event
		event.DurationMs = time.Since(body.start).Milliseconds()
		if bytes > 0 {
			event.RespBytes = bytes
		}
		if chunks > 0 {
			if event.Meta == nil {
				event.Meta = map[string]any{}
			}
			event.Meta["chunks"] = chunks
		}
		DefaultRecorder().Record(event)
	})
	return err
}
