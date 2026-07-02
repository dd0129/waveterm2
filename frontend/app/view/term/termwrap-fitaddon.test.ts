// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import fs from "fs";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FitAddon } from "./fitaddon";

const originalWindow = (globalThis as any).window;

afterEach(() => {
    (globalThis as any).window = originalWindow;
    vi.restoreAllMocks();
});

describe("TermWrap fit addon integration", () => {
    it("uses Wave's fit addon so terminal padding participates in cols calculation", () => {
        const src = fs.readFileSync(path.join(__dirname, "termwrap.ts"), "utf8");

        expect(src).toContain('import { FitAddon } from "./fitaddon"');
        expect(src).not.toContain('import { FitAddon } from "@xterm/addon-fit"');
    });

    it("applies CJK spacing trim fix to xterm's root element", () => {
        const src = fs.readFileSync(path.join(__dirname, "term.scss"), "utf8");

        expect(src).toContain("&.xterm");
        expect(src).toContain("text-spacing-trim: space-all");
    });

    it("does not require xterm's old core.viewport private field", () => {
        const parentElement = {};
        const terminalElement = { parentElement };
        const fitAddon = new FitAddon();

        (globalThis as any).window = {
            getComputedStyle: vi.fn((element) => ({
                getPropertyValue: (property: string) => {
                    if (element === parentElement) {
                        return property === "height" ? "240px" : "640px";
                    }
                    return "0px";
                },
            })),
        };

        fitAddon.activate({
            element: terminalElement,
            options: { overviewRuler: { width: 6 }, scrollback: 2000 },
            _core: {
                _renderService: {
                    dimensions: {
                        css: {
                            cell: { width: 8, height: 16 },
                        },
                    },
                },
            },
        } as any);

        expect(fitAddon.proposeDimensions()).toEqual({ cols: 79, rows: 15 });
    });
});
