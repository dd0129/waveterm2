// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import "testing"

func SetDefaultRecorderForTest(t testing.TB, recorder *Recorder) {
	t.Helper()
	defaultRecorderMu.Lock()
	prev := defaultRecorder
	defaultRecorder = recorder
	defaultRecorderMu.Unlock()
	t.Cleanup(func() {
		defaultRecorderMu.Lock()
		defaultRecorder = prev
		defaultRecorderMu.Unlock()
	})
}

func SetDefaultPublisherForTest(t testing.TB, publishFn SummaryPublisher) {
	t.Helper()
	recorder := DefaultRecorder()
	recorder.mu.Lock()
	prev := recorder.publishFn
	recorder.publishFn = publishFn
	recorder.mu.Unlock()
	t.Cleanup(func() {
		recorder.mu.Lock()
		recorder.publishFn = prev
		recorder.mu.Unlock()
	})
}
