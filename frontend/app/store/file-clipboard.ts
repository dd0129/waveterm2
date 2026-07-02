// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { atom, PrimitiveAtom } from "jotai";

export type FileClipboardOp = "copy" | "cut";

export type FileClipboardEntry = {
    uris: string[];
    paths: string[];
    op: FileClipboardOp;
    srcConn: string;
};

export const fileClipboardAtom: PrimitiveAtom<FileClipboardEntry> = atom(null) as PrimitiveAtom<FileClipboardEntry>;

export type PasteSource = "atom" | "system" | "none";

/**
 * Decides which clipboard source to use for a paste operation.
 *
 * "atom" wins when both sources have the same path set — meaning the OS clipboard
 * was written by our own in-app copy (which mirrors local copies), so the atom
 * carries richer info (op, srcConn, cut semantics). When the sets differ, the OS
 * clipboard is newer (user copied something else in Finder/another app), so
 * "system" wins. Remote in-app copies are never mirrored to the OS clipboard, so
 * if the user subsequently copies something in Finder the sets will always differ
 * and system wins correctly.
 */
export function selectPasteSource(
    atomEntry: FileClipboardEntry | null,
    sysFiles: { path: string; isdir: boolean }[] | null
): PasteSource {
    const hasAtom = atomEntry != null && atomEntry.paths.length > 0;
    const hasSys = sysFiles != null && sysFiles.length > 0;

    if (!hasAtom && !hasSys) return "none";
    if (hasAtom && !hasSys) return "atom";
    if (!hasAtom && hasSys) return "system";

    // both have entries — compare path sets (order-insensitive)
    const atomSet = new Set(atomEntry.paths);
    const sysSet = new Set(sysFiles.map((f) => f.path));
    if (atomSet.size !== sysSet.size) return "system";
    for (const p of sysSet) {
        if (!atomSet.has(p)) return "system";
    }
    return "atom";
}
