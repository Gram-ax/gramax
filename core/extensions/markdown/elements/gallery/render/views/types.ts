import type { GalleryItem } from "@ext/markdown/elements/gallery/logic/getGalleryItemRatio";
import type { ReactNode } from "react";

export interface GalleryViewProps {
	scope: string;
	items: GalleryItem[];
	isPrint?: boolean;
	children: ReactNode;
}
