// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { getBlockComponentModel, getFocusedBlockId } from "@/app/store/global";
import { modalsModel } from "@/app/store/modalmodel";
import { cn } from "@/util/util";
import { useAtomValue } from "jotai";
import React from "react";
import ReactDOM from "react-dom";
import { TermViewModel } from "./term-model";
import { PasteHistoryModel } from "./paste-history-model";

function formatRelativeTime(ts: number): string {
    const diff = Math.floor((Date.now() - ts) / 1000);
    if (diff < 60) return `${diff}秒前`;
    if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;
    return `${Math.floor(diff / 86400)}天前`;
}

function pasteToFocusedTerm(text: string): void {
    const blockId = getFocusedBlockId();
    if (!blockId) return;
    const bcm = getBlockComponentModel(blockId);
    if (!bcm?.viewModel || bcm.viewModel.viewType !== "term") return;
    const termVm = bcm.viewModel as TermViewModel;
    termVm.termRef?.current?.terminal?.paste(text);
}

function PasteHistoryModal() {
    const model = PasteHistoryModel.getInstance();
    const entries = useAtomValue(model.entriesAtom);

    const [query, setQuery] = React.useState("");
    const [selectedIdx, setSelectedIdx] = React.useState(0);
    const inputRef = React.useRef<HTMLInputElement>(null);
    const listRef = React.useRef<HTMLDivElement>(null);

    const filtered = React.useMemo(() => {
        if (!query) return entries;
        const q = query.toLowerCase();
        return entries.filter((e) => e.text.toLowerCase().includes(q));
    }, [entries, query]);

    React.useEffect(() => {
        setSelectedIdx(0);
    }, [query]);

    React.useEffect(() => {
        inputRef.current?.focus();
    }, []);

    React.useEffect(() => {
        const item = listRef.current?.children[selectedIdx] as HTMLElement | undefined;
        item?.scrollIntoView({ block: "nearest" });
    }, [selectedIdx]);

    function handleSelect(text: string) {
        pasteToFocusedTerm(text);
        modalsModel.popModal();
    }

    function handleKeyDown(e: React.KeyboardEvent) {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setSelectedIdx((i) => Math.min(i + 1, filtered.length - 1));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setSelectedIdx((i) => Math.max(i - 1, 0));
        } else if (e.key === "Enter") {
            e.preventDefault();
            if (filtered[selectedIdx]) {
                handleSelect(filtered[selectedIdx].text);
            }
        }
    }

    function formatPreview(text: string): React.ReactNode {
        const lines = text.split("\n");
        if (lines.length === 1) return <span className="ph-preview-text">{text}</span>;
        return (
            <>
                <span className="ph-preview-text">{lines[0]}</span>
                <span className="ph-preview-lines"> +{lines.length - 1}行</span>
            </>
        );
    }

    const renderModal = () => (
        <div className="fixed inset-0 z-[1000] flex items-start justify-center pt-[15vh]" onKeyDown={handleKeyDown}>
            <div className="absolute inset-0 bg-black/40" onClick={() => modalsModel.popModal()} />
            <div className="relative flex w-[600px] max-w-[90vw] flex-col overflow-hidden rounded-lg border border-[var(--modal-border-color)] bg-[var(--modal-bg-color)] shadow-2xl">
                <input
                    ref={inputRef}
                    className="w-full border-b border-[var(--modal-border-color)] bg-transparent px-4 py-3 text-primary outline-none"
                    placeholder="搜索粘贴历史…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    autoFocus
                />
                {filtered.length === 0 ? (
                    <div className="px-4 py-3 text-secondary">
                        {entries.length === 0 ? "暂无粘贴历史" : "无匹配项"}
                    </div>
                ) : (
                    <div ref={listRef} className="max-h-[50vh] overflow-y-auto py-1">
                        {filtered.map((entry, idx) => (
                            <div
                                key={idx}
                                className={cn(
                                    "flex cursor-pointer flex-col gap-0.5 px-4 py-2",
                                    idx === selectedIdx ? "bg-accent/20" : "hover:bg-white/5"
                                )}
                                onClick={() => handleSelect(entry.text)}
                                onMouseEnter={() => setSelectedIdx(idx)}
                            >
                                <div className="truncate text-sm text-primary">{formatPreview(entry.text)}</div>
                                <div className="text-xs text-secondary">{formatRelativeTime(entry.time)}</div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );

    return ReactDOM.createPortal(renderModal(), document.getElementById("main")!);
}

PasteHistoryModal.displayName = "PasteHistoryModal";

export { PasteHistoryModal };
