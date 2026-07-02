// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { useRef } from "react";
import { useDrag, useDrop, XYCoord } from "react-dnd";

type SortableDragItem = {
    id: string;
    index: number;
};

// Shared hover-to-reorder behavior for the ToDo panel's project rail and item list. The row
// element is the drop target (so hovering anywhere over a row can trigger a swap); a separate
// handle element is the drag source, so clicks elsewhere in the row (checkboxes, text, buttons)
// keep working normally instead of starting a drag.
export function useSortableRow<RowEl extends HTMLElement, HandleEl extends HTMLElement>(
    dndType: string,
    id: string,
    index: number,
    moveRow: (dragIndex: number, hoverIndex: number) => void,
    onDrop: () => void
) {
    const rowRef = useRef<RowEl>(null);
    const handleRef = useRef<HandleEl>(null);

    const [, drop] = useDrop<SortableDragItem>({
        accept: dndType,
        hover(item, monitor) {
            if (!rowRef.current) return;
            const dragIndex = item.index;
            const hoverIndex = index;
            if (dragIndex === hoverIndex) return;

            const hoverBoundingRect = rowRef.current.getBoundingClientRect();
            const hoverMiddleY = (hoverBoundingRect.bottom - hoverBoundingRect.top) / 2;
            const clientOffset = monitor.getClientOffset();
            const hoverClientY = ((clientOffset as XYCoord)?.y ?? 0) - hoverBoundingRect.top;

            if (dragIndex < hoverIndex && hoverClientY < hoverMiddleY) return;
            if (dragIndex > hoverIndex && hoverClientY > hoverMiddleY) return;

            moveRow(dragIndex, hoverIndex);
            item.index = hoverIndex;
        },
        drop() {
            onDrop();
        },
    });

    const [{ isDragging }, drag] = useDrag({
        type: dndType,
        item: (): SortableDragItem => ({ id, index }),
        collect: (monitor) => ({ isDragging: monitor.isDragging() }),
    });

    drop(rowRef);
    drag(handleRef);

    return { rowRef, handleRef, isDragging };
}

// Small grip glyph for drag handles; kept here so both the project rail and the item list render
// an identical affordance.
export function DragHandleGlyph() {
    return (
        <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
            <circle cx="2.5" cy="2.5" r="1.3" />
            <circle cx="7.5" cy="2.5" r="1.3" />
            <circle cx="2.5" cy="7" r="1.3" />
            <circle cx="7.5" cy="7" r="1.3" />
            <circle cx="2.5" cy="11.5" r="1.3" />
            <circle cx="7.5" cy="11.5" r="1.3" />
        </svg>
    );
}
