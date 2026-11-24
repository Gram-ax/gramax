import Path from "@core/FileProvider/Path/Path";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { downloadServiceResource } from "@core-ui/downloadResource";
import { useCallbackRef } from "@core-ui/hooks/useCallbackRef";
import { useContentLinkClick } from "./useContentLinkClick";

export const useContentClick = (editable: boolean) => {
	const resources = ResourceService.value;
	const onLinkClick = useContentLinkClick();
	return useCallbackRef((event: MouseEvent) => {
		const target = event.target instanceof Element ? event.target : null;
		if (editable) {
			if (target?.closest("a")) event.preventDefault();
			return false;
		}
		const src = target?.closest("gr-file")?.getAttribute("resourcepath");
		if (!src) return onLinkClick(event);
		void downloadServiceResource(resources, new Path(src));
		event.preventDefault();
		return true;
	});
};
