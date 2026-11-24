import { useArticleConflict } from "@ext/git/core/GitConflict/components/articleConflictContext";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import type { ReactNode } from "react";

const ArticleLetGo = ({ children }: { children: ReactNode }) => {
	const { data } = useArticleConflict();
	if (!data?.deleteOnFinish) return <>{children}</>;

	return (
		<div className="flex min-h-0 flex-1 flex-col" data-article-let-go>
			<div className="flex items-center gap-2 px-[1em] py-[0.5em] text-[0.875em] text-status-warning-fg">
				<Icon icon="trash-2" size="sm" />
				{t("diff.conflict.article-let-go")}
			</div>
			<div className="min-h-0 flex-1 line-through">{children}</div>
		</div>
	);
};

export default ArticleLetGo;
