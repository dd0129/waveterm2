// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { modalsModel } from "@/app/store/modalmodel";
import { useEffect } from "react";

type ImageLightboxModalProps = {
    imageSrc: string;
};

function ImageLightboxModal({ imageSrc }: ImageLightboxModalProps) {
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                modalsModel.popModal();
            }
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, []);

    return (
        <div
            className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/80 cursor-pointer"
            onClick={() => modalsModel.popModal()}
        >
            <img
                src={imageSrc}
                className="max-w-[90vw] max-h-[90vh] object-contain rounded shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            />
        </div>
    );
}

ImageLightboxModal.displayName = "ImageLightboxModal";

export { ImageLightboxModal };
