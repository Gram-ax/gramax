import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import { ConflictIndicator } from "@ext/git/core/GitConflict/components/ConflictIndicator";

export const NavigationConflictIndicator = ({ path }: { path: string }) => {
	const hasConflict = GitIndexService.hasConflictByPath(path);
	if (!hasConflict) return null;

	return <ConflictIndicator />;
};
