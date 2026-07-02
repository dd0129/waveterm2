// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

package wshrpc

import (
	"sync"
)

const (
	DecisionAllow       = "allow"
	DecisionAllowAlways = "allow-always"
	DecisionDeny        = "deny"
)

// ApprovalRequest holds the approval request state and done signal
type ApprovalRequest struct {
	RequestId string
	RouteId   string // track which route made this request for auto-deny on disconnect
	Data      AgentApprovalRequestData
	Decision  string
	Done      bool
	DoneChan  chan struct{}
	mu        sync.Mutex
}

// Update sets the decision and signals completion
func (req *ApprovalRequest) Update(decision string) {
	req.mu.Lock()
	defer req.mu.Unlock()
	if req.Done {
		return
	}
	req.Decision = decision
	req.Done = true
	close(req.DoneChan)
}

// GetDecision is safe post-Unregister: req is an in-memory pointer
func (req *ApprovalRequest) GetDecision() string {
	req.mu.Lock()
	defer req.mu.Unlock()
	return req.Decision
}

// ApprovalRegistry manages pending approval requests
type ApprovalRegistry struct {
	mu       sync.Mutex
	requests map[string]*ApprovalRequest // key: requestId
}

// MakeApprovalRegistry creates a new approval registry
func MakeApprovalRegistry() *ApprovalRegistry {
	return &ApprovalRegistry{
		requests: make(map[string]*ApprovalRequest),
	}
}

// Register adds a new approval request and returns the registered request
func (ar *ApprovalRegistry) Register(requestId string, routeId string, data AgentApprovalRequestData) *ApprovalRequest {
	ar.mu.Lock()
	defer ar.mu.Unlock()
	req := &ApprovalRequest{
		RequestId: requestId,
		RouteId:   routeId,
		Data:      data,
		DoneChan:  make(chan struct{}),
	}
	ar.requests[requestId] = req
	return req
}

// Get returns the request for a requestId (nil if absent)
func (ar *ApprovalRegistry) Get(requestId string) *ApprovalRequest {
	ar.mu.Lock()
	defer ar.mu.Unlock()
	return ar.requests[requestId]
}

// Respond updates an approval request with a decision
func (ar *ApprovalRegistry) Respond(requestId string, decision string) {
	req := ar.Get(requestId)
	if req == nil {
		return
	}
	req.Update(decision)
}

// Unregister removes a request from the registry
func (ar *ApprovalRegistry) Unregister(requestId string) {
	ar.mu.Lock()
	defer ar.mu.Unlock()
	delete(ar.requests, requestId)
}

// GetRequestsByRouteId returns all pending requests for a given route
func (ar *ApprovalRegistry) GetRequestsByRouteId(routeId string) []*ApprovalRequest {
	ar.mu.Lock()
	defer ar.mu.Unlock()
	var result []*ApprovalRequest
	for _, req := range ar.requests {
		if req.RouteId == routeId {
			result = append(result, req)
		}
	}
	return result
}

// DenyByRouteId auto-denies all pending requests from a given route (on disconnect).
// Ordering is deterministic even when racing a UI Respond: GetRequestsByRouteId takes a
// snapshot, Respond mutates the in-memory pointer, and Update's Done guard makes the first
// decision win idempotently — a later Respond on an already-Done request is a no-op.
func (ar *ApprovalRegistry) DenyByRouteId(routeId string) {
	reqs := ar.GetRequestsByRouteId(routeId)
	for _, req := range reqs {
		ar.Respond(req.RequestId, DecisionDeny)
		ar.Unregister(req.RequestId)
	}
}

// Global approval registry singleton
var globalApprovalRegistry = MakeApprovalRegistry()

// GetGlobalApprovalRegistry returns the global approval registry
func GetGlobalApprovalRegistry() *ApprovalRegistry {
	return globalApprovalRegistry
}
