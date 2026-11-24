"use client";

import { clientOnly } from "./clientOnly";

export const AutogrowTextarea = clientOnly(() =>
	import("ics-ui-kit/components/textarea").then((mod) => mod.AutogrowTextarea),
);
