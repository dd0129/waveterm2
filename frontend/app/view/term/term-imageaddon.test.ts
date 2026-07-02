// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { ImageAddon } from "@xterm/addon-image";
import { Terminal } from "@xterm/xterm";
import { describe, expect, it } from "vitest";

describe("ImageAddon / xterm core compatibility", () => {
    // A beta addon-image paired with a stable @xterm/xterm core throws
    // "registerApcHandler is not a function" inside loadAddon, which crashes
    // TermWrap construction. This guards the version pairing.
    it("loads into the installed xterm core without throwing", () => {
        const terminal = new Terminal({ allowProposedApi: true });
        const imageAddon = new ImageAddon({ sixelSupport: true, iipSupport: true, pixelLimit: 16777216 });
        expect(() => terminal.loadAddon(imageAddon)).not.toThrow();
    });
});
