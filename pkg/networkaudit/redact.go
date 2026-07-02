// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import (
	"net/url"
	"regexp"
	"strings"
)

var secretLikePatterns = []*regexp.Regexp{
	regexp.MustCompile(`(?im)(authorization:\s*)[^\r\n]+`),
	regexp.MustCompile(`(?i)((?:x-api-key|openai-organization|api[_-]?key|access[_-]?token|refresh[_-]?token)\s*[:=]\s*)[^\s]+`),
	regexp.MustCompile(`(?i)((?:cookie|set-cookie):\s*)[^\r\n]+`),
	regexp.MustCompile(`-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----`),
	regexp.MustCompile(`eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+`),
}

func RedactURL(rawURL string, storeHost bool, storePath bool) (string, string, []string) {
	parsed, err := url.Parse(rawURL)
	if err != nil {
		return "", "", []string{"invalid url redacted"}
	}
	labels := []string{}
	host := parsed.Hostname()
	if !storeHost && host != "" {
		labels = append(labels, "host retained as metadata")
	}
	path := parsed.EscapedPath()
	if path == "" {
		path = "/"
	}
	if !storePath && path != "/" {
		path = "/..."
		labels = append(labels, "path redacted")
	}
	if parsed.RawQuery != "" || parsed.Fragment != "" {
		labels = append(labels, "query redacted")
	}
	return host, path, dedupeLabels(labels)
}

func RedactTarget(target string) (string, []string) {
	cleaned := strings.TrimSpace(target)
	lower := strings.ToLower(cleaned)
	if strings.Contains(lower, ".codex/auth.json") ||
		strings.Contains(lower, ".claude") ||
		strings.Contains(lower, ".env") {
		return "[sensitive path redacted]", []string{"sensitive path redacted"}
	}
	return cleaned, nil
}

func RedactPreview(preview string, maxBytes int) (string, []string) {
	labels := []string{}
	out := preview
	for _, pattern := range secretLikePatterns {
		out = pattern.ReplaceAllStringFunc(out, func(match string) string {
			lower := strings.ToLower(match)
			switch {
			case strings.Contains(lower, "authorization"):
				labels = append(labels, "authorization value redacted")
			case strings.Contains(lower, "cookie"):
				labels = append(labels, "cookie value redacted")
			case strings.Contains(lower, "private key"):
				labels = append(labels, "private key redacted")
			case strings.Contains(lower, "api"):
				labels = append(labels, "secret-like api key redacted")
			case strings.Contains(lower, "token"):
				labels = append(labels, "secret-like token redacted")
			default:
				labels = append(labels, "jwt-like value redacted")
			}
			if idx := strings.Index(match, ":"); idx >= 0 {
				return match[:idx+1] + " [REDACTED]"
			}
			if idx := strings.Index(match, "="); idx >= 0 {
				return match[:idx+1] + "[REDACTED]"
			}
			return "[REDACTED]"
		})
	}
	if maxBytes > 0 && len([]byte(out)) > maxBytes {
		out = string([]byte(out)[:maxBytes])
		labels = append(labels, "payload truncated")
	}
	return out, dedupeLabels(labels)
}

func dedupeLabels(labels []string) []string {
	seen := map[string]bool{}
	rtn := make([]string, 0, len(labels))
	for _, label := range labels {
		if label == "" || seen[label] {
			continue
		}
		seen[label] = true
		rtn = append(rtn, label)
	}
	return rtn
}
