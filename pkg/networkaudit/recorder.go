// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import "sync"

type SummaryPublisher func(Summary)

type Recorder struct {
	store     *Store
	mu        sync.RWMutex
	publishFn SummaryPublisher
}

var (
	defaultRecorderMu sync.RWMutex
	defaultRecorder   = NewRecorder(DefaultConfig(), nil)
)

func NewRecorder(config Config, publishFn SummaryPublisher) *Recorder {
	return &Recorder{store: NewStore(config), publishFn: publishFn}
}

func DefaultRecorder() *Recorder {
	defaultRecorderMu.RLock()
	defer defaultRecorderMu.RUnlock()
	return defaultRecorder
}

func InstallPublisher(publishFn SummaryPublisher) {
	DefaultRecorder().setPublisher(publishFn)
}

func (r *Recorder) SetRecording(recording bool) Summary {
	summary := r.store.SetRecording(recording)
	r.publish(summary)
	return summary
}

func (r *Recorder) Record(event Event) (Event, bool) {
	stored, ok := r.store.Add(event)
	if ok {
		r.publish(r.store.Summary())
	}
	return stored, ok
}

func (r *Recorder) Recent(filter Filter) RecentResponse {
	return r.store.Recent(filter)
}

func (r *Recorder) Clear() Summary {
	summary := r.store.Clear()
	r.publish(summary)
	return summary
}

func (r *Recorder) Summary() Summary {
	return r.store.Summary()
}

func (r *Recorder) setPublisher(publishFn SummaryPublisher) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.publishFn = publishFn
}

func (r *Recorder) publish(summary Summary) {
	r.mu.RLock()
	publishFn := r.publishFn
	r.mu.RUnlock()
	if publishFn != nil {
		publishFn(summary)
	}
}
