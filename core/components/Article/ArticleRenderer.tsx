import { classNames } from "@components/libs/classNames";

// Also read by plugins: `plugins/send-to-client` finds the open article's body by this mark — change them together.
export const ARTICLE_PARENT_SELECTOR = "[data-article-parent]";

export const ArticleParent = ({ children }: { children: React.ReactNode }) => {
	return (
		<div className={classNames("article-body")} data-article-parent="">
			{children}
		</div>
	);
};
