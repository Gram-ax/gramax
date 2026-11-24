import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import Workspace from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";

export const useIsQuizEditable = () => {
	const { isDocportal, isStatic, isStaticCli } = usePlatform();
	const isReadOnly = PageDataContextService.value.conf.isReadOnly;
	const enterprise = Workspace.current()?.enterprise;
	return (
		!isDocportal && !isStatic && !isStaticCli && !isReadOnly && !!enterprise?.gesUrl && !!enterprise.modules?.quiz
	);
};
