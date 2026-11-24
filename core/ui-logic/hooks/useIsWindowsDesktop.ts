import { usePlatform } from "@core-ui/hooks/usePlatform";

export const useIsWindowsDesktop = () => {
	const { isTauri } = usePlatform();
	return isTauri && navigator.userAgent.includes("Windows");
};
