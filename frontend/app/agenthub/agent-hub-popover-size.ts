// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

const MinCardWidth = 470;
const MaxCardWidth = 640;
// Extra slack added to the half-text-width to account for CJK / word-wrap not splitting at exactly
// 50% of a line (words can only break at spaces, so the longer "half" is often a full word wider).
const LineWrapSlack = 14;

/**
 * Given measured single-line pixel widths for each agent's task text and the
 * fixed horizontal chrome (avatar + gaps + right column + card padding), compute
 * the card width that makes the longest task text fit within its 2-line clamp.
 *
 * Pure function — no DOM access, fully testable in vitest.
 *
 * @param taskTextWidths  Array of single-line text widths in px (one per agent row).
 * @param chrome          Horizontal space in px taken by everything except the task element.
 *                        Measured once from a live render (width-independent fixed layout).
 */
export function calcCardWidth(taskTextWidths: number[], chrome: number): number {
    if (taskTextWidths.length === 0) {
        return MinCardWidth;
    }
    const maxTextWidth = Math.max(...taskTextWidths);
    const requiredTaskWidth = Math.ceil(maxTextWidth / 2) + LineWrapSlack;
    const desired = requiredTaskWidth + chrome;
    return Math.min(MaxCardWidth, Math.max(MinCardWidth, desired));
}

export { MinCardWidth, MaxCardWidth };
