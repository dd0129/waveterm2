// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { calcCardWidth } from "./agent-hub-popover-size";

// chrome = horizontal space consumed by avatar + gaps + right column + paddings
// measured from a real render: 30 (avatar) + 11 (gap) + 64 (right) + 11 (gap) + 12 (left pad) + 12 (right pad) = 140
// We use chrome=140 throughout these tests so the pure function is fully exercised.
const CHROME = 140;

describe("calcCardWidth", () => {
    it("returns minimum 470 when all tasks are short", () => {
        // textWidth=100 → needed = ceil(100/2)+14 = 64; cardWidth = 64+140 = 204 < 470 → clamp to 470
        expect(calcCardWidth([100, 80, 50], CHROME)).toBe(470);
    });

    it("returns a wider card when task text is long enough to warrant it", () => {
        // textWidth=700 → needed = ceil(700/2)+14 = 364; cardWidth = 364+140 = 504; clamp(470,504,640) = 504
        const w = calcCardWidth([700], CHROME);
        expect(w).toBeGreaterThan(470);
        expect(w).toBeLessThanOrEqual(640);
    });

    it("caps at maximum 640 for very long text", () => {
        // textWidth=2000 → needed = ceil(2000/2)+14 = 1014; cardWidth = 1014+140 = 1154 > 640 → 640
        expect(calcCardWidth([2000], CHROME)).toBe(640);
    });

    it("uses the longest task text across multiple rows", () => {
        // [100, 800, 200]: 800 drives → needed = ceil(800/2)+14 = 414; 414+140 = 554; clamp → 554
        const w = calcCardWidth([100, 800, 200], CHROME);
        expect(w).toBe(554);
    });

    it("returns minimum 470 for empty agent list", () => {
        expect(calcCardWidth([], CHROME)).toBe(470);
    });

    it("rounds up fractional text widths before halving", () => {
        // textWidth=701 → needed = ceil(701/2)+14 = 351+14 = 365; cardWidth = 365+140 = 505
        const w = calcCardWidth([701], CHROME);
        expect(w).toBe(505);
    });

    it("accepts zero chrome gracefully", () => {
        // textWidth=900 → needed = ceil(900/2)+14 = 464; cardWidth = 464+0 = 464 < 470 → 470
        expect(calcCardWidth([900], 0)).toBe(470);
    });
});
