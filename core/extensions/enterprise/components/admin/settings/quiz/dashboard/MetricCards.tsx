import type { ReactNode } from "react";

export const MetricCards = ({ children }: { children: ReactNode }) => (
	<div className="flex flex-wrap gap-1.5">{children}</div>
);
