// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AnchorWidgetButton } from "./anchor-widget";

vi.mock("@/app/anchor/anchor-actions", () => ({
    runAnchorAction: vi.fn(),
}));

describe("AnchorWidgetButton", () => {
    it("renders the right-rail anchor entry", () => {
        const markup = renderToStaticMarkup(
            <AnchorWidgetButton mode="normal" isOpen={false} buttonRef={{ current: null }} onClick={() => {}} />
        );

        expect(markup).toContain('data-testid="anchor-widget-button"');
        expect(markup).toContain('aria-label="Anchor"');
        expect(markup).toContain("anchor");
    });
});
