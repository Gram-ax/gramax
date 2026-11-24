import { getExecutingEnvironment } from "@app/resolveModule/env";
import { useRouter } from "@core/Api/useRouter";
import { useCallbackRef } from "@core-ui/hooks/useCallbackRef";
import openNewTab from "@core-ui/utils/openNewTab";
import { useContentLinkTarget } from "./useContentLinkTarget";

/** Opens a plain left click on a link of the read-only text block like a link of a home card. */
export const useContentLinkClick = () => {
	const resolveTarget = useContentLinkTarget();
	const router = useRouter();
	return useCallbackRef((event: MouseEvent) => {
		const href = event.target instanceof Element ? event.target.closest("a")?.getAttribute("href") : null;
		if (!href || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
			return false;
		const target = resolveTarget(href);
		if (target.kind === "internal") void router.pushPath(target.path);
		else if (target.kind === "external") {
			if (getExecutingEnvironment() === "tauri") openNewTab(target.url);
			else if (target.scheme === "mailto" || target.scheme === "tg") window.location.href = target.url;
			else window.open(target.url, "_blank", "noopener,noreferrer");
		}
		event.preventDefault();
		return true;
	});
};
