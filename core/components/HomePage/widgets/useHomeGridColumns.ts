import { useBreakpoint } from "@core-ui/hooks/useBreakpoint";
import { NARROW_GRID_COLUMNS, WIDE_GRID_COLUMNS } from "../utils/gridSize";

export const useHomeGridColumns = () => {
	const isNarrow = useBreakpoint() === "sm";
	return { cols: isNarrow ? NARROW_GRID_COLUMNS : WIDE_GRID_COLUMNS, isNarrow };
};
