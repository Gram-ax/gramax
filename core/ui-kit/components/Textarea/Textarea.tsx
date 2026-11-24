"use client";

import { clientOnly } from "./clientOnly";

export const Textarea = clientOnly(() => import("ics-ui-kit/components/textarea").then((mod) => mod.Textarea));
