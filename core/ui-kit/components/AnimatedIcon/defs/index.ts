import type { AnimatedIconLoader } from "lucide-animated-icons/core";

export const customAnimatedIconLoaders = {
	"big-check2": () => import("./big-check2"),
	bpmn: () => import("./bpmn"),
	"color-highlighter": () => import("./color-highlighter"),
	comment: () => import("./comment"),
	"delete-column": () => import("./delete-column"),
	"delete-row": () => import("./delete-row"),
	drawio: () => import("./drawio"),
	"heading-2-custom": () => import("./heading-2-custom"),
	"heading-3-custom": () => import("./heading-3-custom"),
	"heading-4-custom": () => import("./heading-4-custom"),
	loader: () => import("./loader"),
	"merge-cells": () => import("./merge-cells"),
	mermaid: () => import("./mermaid"),
	"message-circle-2": () => import("./message-circle-2"),
	openapi: () => import("./openapi"),
	"plant-uml": () => import("./plant-uml"),
	"split-cells": () => import("./split-cells"),
} satisfies Record<string, AnimatedIconLoader>;
