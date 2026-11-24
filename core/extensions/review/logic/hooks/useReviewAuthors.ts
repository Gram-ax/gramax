import { RequestStatus, useApi } from "@core-ui/hooks/useApi";
import useGitCommitAuthors from "@ext/git/actions/Branch/components/useGitCommitAuthors";
import t from "@ext/localization/locale/translate";
import useCurrentAuthor from "@ext/markdown/elements/comment/edit/logic/hooks/useCurrentAuthor";
import type { AuthoredCommentsByAuthor } from "@ext/markdown/elements/comment/edit/logic/stores/CommentsStore";
import { useReviewStore } from "@ext/review/logic/store/ReviewStore";
import { useMemo } from "react";

type Author = {
	name: string;
	email: string;
};

export const useReviewAuthors = (): { authors: Author[]; isLoading: boolean } => {
	const currentAuthor = useCurrentAuthor();
	const catalogItems = useReviewStore((s) => s.catalogItems);
	const { authors: commitAuthors, isLoading: isCommitAuthorsLoading } = useGitCommitAuthors(true);
	const { data: comments, status } = useApi<AuthoredCommentsByAuthor>({
		url: (api) => api.getCommentsByAuthors(),
		parse: "json",
		auto: true,
	});

	const authors = useMemo(() => {
		const names = new Map<string, string>();
		for (const author of commitAuthors) names.set(author.email, author.name);
		for (const item of catalogItems ?? []) {
			if (item.author.name) names.set(item.author.email, item.author.name);
		}

		const others = Object.entries(comments ?? {})
			.filter(([email, authored]) => authored.total > 0 && email !== currentAuthor.mail)
			.sort(([, a], [, b]) => b.total - a.total)
			.map(([email]) => ({ email, name: names.get(email) || email || t("comment-author-you") }));

		const you = t("comment-author-you");
		const currentName = currentAuthor.name ? `${currentAuthor.name} (${you})` : you;

		return [{ email: currentAuthor.mail, name: currentName }, ...others];
	}, [comments, commitAuthors, catalogItems, currentAuthor.mail, currentAuthor.name]);

	const isCommentsLoading = status === RequestStatus.Init || status === RequestStatus.Loading;

	return { authors, isLoading: isCommentsLoading || isCommitAuthorsLoading };
};
