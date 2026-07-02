// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package networkaudit

import "testing"

func TestRecorderPublishesSummaryOnlyWhenEventStored(t *testing.T) {
	var published []Summary
	recorder := NewRecorder(Config{RingMax: 5, PreviewBytes: 1024, Recording: false}, func(summary Summary) {
		published = append(published, summary)
	})
	_, stored := recorder.Record(Event{Kind: KindLocal, Type: "shell", Target: "npm test"})
	if stored {
		t.Fatalf("stored while paused")
	}
	if len(published) != 0 {
		t.Fatalf("published while paused record was dropped: %#v", published)
	}

	summary := recorder.SetRecording(true)
	if !summary.Recording {
		t.Fatalf("recording false after SetRecording(true)")
	}
	if len(published) != 1 || !published[0].Recording {
		t.Fatalf("expected one recording summary publish, got %#v", published)
	}

	event, stored := recorder.Record(Event{Kind: KindLocal, Type: "shell", Target: "npm test"})
	if !stored || event.Id == "" {
		t.Fatalf("record did not store event: %#v stored=%v", event, stored)
	}
	if recorder.Summary().Local != 1 {
		t.Fatalf("local count = %d, want 1", recorder.Summary().Local)
	}
	if len(published) != 2 || published[1].Local != 1 {
		t.Fatalf("expected stored event summary publish, got %#v", published)
	}

	recent := recorder.Recent(Filter{Kind: KindLocal, Limit: 10})
	if len(recent.Events) != 1 || recent.Events[0].Type != "shell" {
		t.Fatalf("unexpected recent response: %#v", recent)
	}
	if summary := recorder.Clear(); summary.Total != 0 || !summary.Recording {
		t.Fatalf("unexpected clear summary: %#v", summary)
	}
	if len(published) != 3 || published[2].Total != 0 {
		t.Fatalf("expected clear summary publish, got %#v", published)
	}
}

func TestDefaultRecorderUsesInstalledPublisherAndSharedState(t *testing.T) {
	recorder := NewRecorder(Config{RingMax: 5, PreviewBytes: 1024, Recording: true}, nil)
	SetDefaultRecorderForTest(t, recorder)

	var published []Summary
	SetDefaultPublisherForTest(t, func(summary Summary) {
		published = append(published, summary)
	})

	event, stored := DefaultRecorder().Record(Event{Kind: KindNetwork, Type: "https", Host: "api.example.com"})
	if !stored || event.Id == "" {
		t.Fatalf("default recorder did not store event: %#v stored=%v", event, stored)
	}
	recent := DefaultRecorder().Recent(Filter{Kind: KindNetwork, Limit: 10})
	if len(recent.Events) != 1 || recent.Events[0].Host != "api.example.com" {
		t.Fatalf("default recorder did not expose shared state: %#v", recent)
	}
	if len(published) != 1 || published[0].Network != 1 {
		t.Fatalf("expected installed publisher to receive network summary, got %#v", published)
	}
}
