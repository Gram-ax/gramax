import { GlassToolbar } from "@ui-kit/GlassToolbar";
import type { ReactNode } from "react";

export const SearchToolbarGroup = ({ search, timer }: { search: ReactNode; timer?: ReactNode }) => (
	<GlassToolbar className="shrink-0" variant={timer ? "default" : "single"}>
		{timer}
		{search}
	</GlassToolbar>
);
