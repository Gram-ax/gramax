import { useRouter } from "@core/Api/useRouter";
import Url from "@core-ui/ApiServices/Types/Url";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useHomepageLayoutStore } from "../store/homepageLayoutStore";

export const useHomeLink = (): Url | null => {
	const router = useRouter();
	const { logo, cloudServiceUrl } = PageDataContextService.value.conf;
	const { isStatic, isStaticCli } = usePlatform();
	const workspacePath = WorkspaceService.current()?.path;
	const pathname = useHomepageLayoutStore((state) => (state.workspacePath === workspacePath ? state.homeHref : "/"));

	const isVisible = (!(isStatic || isStaticCli) || !!cloudServiceUrl) && !logo.imageUrl;
	if (!isVisible) return null;

	return Url.fromRouter(router, { pathname });
};
