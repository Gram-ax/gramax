import getLogo from "@components/HomePage/logos/getLogo";
import { getSrc } from "@components/HomePage/logos/utils";
import { useBreakpoint } from "@core-ui/hooks/useBreakpoint";
import type Theme from "@ext/Theme/Theme";

export const HomeLogoImage = ({ theme, src }: { theme: Theme; src?: string }) => {
	const breakpoint = useBreakpoint();
	const isMobile = breakpoint !== "xl" && breakpoint !== "lg" && breakpoint !== "2xl";

	return (
		<img alt={`logo-${theme}`} className="home-icon h-[2.25rem]" src={src || getSrc(getLogo(theme, isMobile))} />
	);
};
