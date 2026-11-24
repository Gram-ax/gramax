import type { HomeFolder, HomeWidget } from "../utils/homeLayoutTypes";

export type ActiveDrag =
	| { type: "card"; name: string }
	| { type: "folder"; folder: HomeFolder }
	| { type: "widget"; widget: HomeWidget; width?: number; height?: number }
	| { type: "group"; key: string; title: string }
	| null;

export type DropIndicator = { targetType: "card" | "folder"; targetId: string } | null;
