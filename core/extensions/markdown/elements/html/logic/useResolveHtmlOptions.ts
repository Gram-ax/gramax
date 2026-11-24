import type Theme from "@ext/Theme/Theme";
import { useTheme } from "@ext/Theme/useTheme";
import { useMemo } from "react";

export type HtmlOptions = {
	theme?: Theme;
};

export const useResolveHtmlOptions = (): HtmlOptions => {
	const theme = useTheme();
	return useMemo(() => ({ theme }), [theme]);
};
