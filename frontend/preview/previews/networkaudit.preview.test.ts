// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from "vitest";
import { makeNetworkAuditPreviewEvents } from "./networkaudit.preview-util";

describe("network audit preview helpers", () => {
    test("makeNetworkAuditPreviewEvents includes network and local events", () => {
        const events = makeNetworkAuditPreviewEvents();

        expect(events.some((event) => event.kind === "network")).toBe(true);
        expect(events.some((event) => event.kind === "local")).toBe(true);
        expect(events.every((event) => !JSON.stringify(event).includes("Bearer "))).toBe(true);
    });
});
