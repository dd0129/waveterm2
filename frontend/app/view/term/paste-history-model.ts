// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { globalStore } from "@/app/store/jotaiStore";
import * as jotai from "jotai";

export interface PasteHistoryEntry {
    text: string;
    time: number;
}

const MaxEntries = 50;

export class PasteHistoryModel {
    private static instance: PasteHistoryModel | null = null;

    // Not persisted to disk — paste history often contains passwords and secrets.
    // Cleared on restart is the safe default.
    entriesAtom: jotai.PrimitiveAtom<PasteHistoryEntry[]> = jotai.atom<PasteHistoryEntry[]>([]);

    private constructor() {}

    static getInstance(): PasteHistoryModel {
        if (!PasteHistoryModel.instance) {
            PasteHistoryModel.instance = new PasteHistoryModel();
        }
        return PasteHistoryModel.instance;
    }

    static resetInstance(): void {
        PasteHistoryModel.instance = null;
    }

    getEntries(): PasteHistoryEntry[] {
        return globalStore.get(this.entriesAtom);
    }

    record(text: string): void {
        if (!text || !text.trim()) {
            return;
        }
        const current = globalStore.get(this.entriesAtom);
        const filtered = current.filter((e) => e.text !== text);
        const updated = [{ text, time: Date.now() }, ...filtered].slice(0, MaxEntries);
        globalStore.set(this.entriesAtom, updated);
    }
}
