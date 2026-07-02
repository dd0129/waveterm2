// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { cn } from "@/util/util";
import { useAtomValue } from "jotai";
import type { CSSProperties } from "react";
import { memo, useCallback, useEffect, useState } from "react";
import { DragHandleGlyph, useSortableRow } from "./todo-dnd";
import type { ProjectSummary } from "./todo-model";
import { TodoModel } from "./todo-model";

const PROJECT_ROW_DND_TYPE = "TODO_PROJECT_ROW";
const PROJECT_SWATCH_COLORS = ["#e0965c", "#e0708a", "#9b8cf0", "#7fbfa0", "#c9a05c", "#7ea0c9"];
const ProjectNameClampStyle: CSSProperties = {
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 2,
};

function swatchColor(name: string): string {
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
    return PROJECT_SWATCH_COLORS[Math.abs(hash) % PROJECT_SWATCH_COLORS.length];
}

type ProjectRowProps = {
    proj: ProjectSummary;
    index: number;
    isSelected: boolean;
    moveRow: (dragIndex: number, hoverIndex: number) => void;
    onDrop: () => void;
    onSelect: (name: string) => void;
};

const ProjectRow = memo(({ proj, index, isSelected, moveRow, onDrop, onSelect }: ProjectRowProps) => {
    const { rowRef, handleRef, isDragging } = useSortableRow<HTMLDivElement, HTMLSpanElement>(
        PROJECT_ROW_DND_TYPE,
        proj.name,
        index,
        moveRow,
        onDrop
    );

    return (
        <div
            ref={rowRef}
            className={cn(
                "group flex items-center pl-[10px] pr-[8px] py-[7px] rounded-[6px] mx-[6px] my-[1px]",
                "cursor-pointer gap-[6px] relative transition-colors duration-100",
                "border border-[rgba(255,255,255,0.09)]",
                isSelected
                    ? "bg-[rgba(91,141,239,0.15)] border-[rgba(91,141,239,0.50)]"
                    : "hover:border-[rgba(255,255,255,0.22)] hover:bg-[rgba(255,255,255,0.07)]",
                isDragging && "opacity-40"
            )}
            onClick={() => onSelect(proj.name)}
        >
            {isSelected && <span className="absolute left-0 top-1 bottom-1 w-[2.5px] bg-[#5b8def] rounded-r-[2px]" />}
            <span
                ref={handleRef}
                className={cn(
                    "w-[10px] h-[14px] flex-shrink-0 flex items-center justify-center",
                    "opacity-0 group-hover:opacity-100 transition-opacity duration-100",
                    "cursor-grab active:cursor-grabbing text-[#3d4a5c] hover:text-[#8891a0]"
                )}
            >
                <DragHandleGlyph />
            </span>
            <span
                className="w-[6px] h-[6px] rounded-full flex-shrink-0"
                style={{ backgroundColor: swatchColor(proj.name) }}
            />
            <span
                title={proj.name}
                style={isSelected ? ProjectNameClampStyle : undefined}
                className={cn(
                    "text-[12px] flex-1 overflow-hidden",
                    isSelected ? "whitespace-normal break-words leading-[1.25]" : "whitespace-nowrap text-ellipsis",
                    isSelected ? "text-[#e9edf5] font-semibold" : "text-[#c3cad6] font-medium"
                )}
            >
                {proj.name}
            </span>
            <span
                className={cn(
                    "font-mono text-[10px] whitespace-nowrap",
                    isSelected ? "text-[#8891a0]" : "text-[#7a8699]"
                )}
            >
                {proj.done}/{proj.total}
            </span>
            {proj.hasRunning && (
                <span className="w-[5px] h-[5px] rounded-full bg-[#2ee6c5] shadow-[0_0_4px_#2ee6c5] flex-shrink-0" />
            )}
            {!proj.hasRunning && proj.hasWaiting && (
                <span className="w-[5px] h-[5px] rounded-full bg-[#f5b23a] shadow-[0_0_4px_#f5b23a] flex-shrink-0" />
            )}
        </div>
    );
});
ProjectRow.displayName = "ProjectRow";

export const TodoProjectRail = memo(() => {
    const model = TodoModel.getInstance();
    const projects = useAtomValue(model.projectsAtom);
    const selectedProject = useAtomValue(model.selectedProjectAtom);
    const [showAdd, setShowAdd] = useState(false);
    const [addInput, setAddInput] = useState("");
    const [localOrder, setLocalOrder] = useState<string[]>([]);

    useEffect(() => {
        setLocalOrder(projects.map((p) => p.name));
    }, [projects]);

    const moveRow = useCallback((dragIndex: number, hoverIndex: number) => {
        setLocalOrder((prev) => {
            const next = [...prev];
            const [moved] = next.splice(dragIndex, 1);
            next.splice(hoverIndex, 0, moved);
            return next;
        });
    }, []);

    const commitOrder = useCallback(() => {
        model.reorderProjects(localOrder);
    }, [localOrder]);

    function handleAddProject() {
        const name = addInput.trim();
        if (name === "") {
            setShowAdd(false);
            return;
        }
        model.addProject(name);
        model.selectProject(name);
        setAddInput("");
        setShowAdd(false);
    }

    const projectMap = new Map(projects.map((p) => [p.name, p]));

    return (
        <div
            className={cn(
                "w-[156px] border-r border-[rgba(255,255,255,0.12)] flex flex-col flex-shrink-0",
                "overflow-y-auto py-[6px] bg-[#18202e]",
                "[&::-webkit-scrollbar]:w-[3px]",
                "[&::-webkit-scrollbar-thumb]:bg-[rgba(255,255,255,0.18)]",
                "[&::-webkit-scrollbar-thumb]:rounded-[2px]"
            )}
        >
            {projects.length === 0 && !showAdd && (
                <div className="px-3 py-2 text-[11px] text-[#3d4a5c]">还没有项目</div>
            )}

            {localOrder.map((name, index) => {
                const proj = projectMap.get(name);
                if (proj == null) return null;
                return (
                    <ProjectRow
                        key={name}
                        proj={proj}
                        index={index}
                        isSelected={selectedProject === name}
                        moveRow={moveRow}
                        onDrop={commitOrder}
                        onSelect={(n) => model.selectProject(n)}
                    />
                );
            })}

            {showAdd ? (
                <div className="px-[10px] py-[6px]">
                    <input
                        autoFocus
                        type="text"
                        className={cn(
                            "w-full bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.12)] rounded-[5px]",
                            "px-[7px] py-[4px] text-[11.5px] text-[#e9edf5] outline-none font-[inherit]",
                            "placeholder:text-[#3d4a5c]",
                            "focus:border-[rgba(46,230,197,0.4)]",
                            "transition-colors duration-100"
                        )}
                        placeholder="项目名…"
                        value={addInput}
                        onChange={(e) => setAddInput(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") handleAddProject();
                            if (e.key === "Escape") {
                                setShowAdd(false);
                                setAddInput("");
                            }
                        }}
                        onBlur={handleAddProject}
                    />
                </div>
            ) : (
                <div
                    className="flex items-center gap-[6px] px-[10px] py-[7px] pl-[12px] cursor-pointer mt-1 text-[#3d4a5c] text-[11.5px] transition-colors duration-100 hover:text-[#646f80]"
                    onClick={() => setShowAdd(true)}
                >
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M6 2v8M2 6h8" />
                    </svg>
                    项目
                </div>
            )}
        </div>
    );
});
TodoProjectRail.displayName = "TodoProjectRail";
