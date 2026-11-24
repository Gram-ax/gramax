import multiLayoutSearcher from "@core-ui/languageConverter/multiLayoutSearcher";
import {
	buildChatSearchArticle,
	type ChatMessageChunkMetadata,
	type ChatSearchResult,
	toChatSearchResult,
} from "@ext/agent/components/search/chatSearchResults";
import type { SessionStatePayload } from "@ext/agent/components/types/chat";
import { traced } from "@ext/loggers/opentelemetry";
import { createSearchTokenizer } from "@ext/serach/modulith/createSearchTokenizer";
import { ArticleIndex } from "@ics/article-search/data/index";
import { MemoryFsProvider } from "@ics/article-search/fs";
import { DefaultSearcher } from "@ics/article-search/search";

const TENANT = "agent-chats";
const INDEX_PATH = "agent-chats";

const withoutBreadcrumbs = async (articleIds: string[]) => articleIds.map((): string[] => []);

export type ChatSearchIndex = {
	search: (query: string) => Promise<ChatSearchResult[]>;
};

export const createChatSearchIndex = async (sessions: SessionStatePayload[]): Promise<ChatSearchIndex> => {
	const tokenizer = createSearchTokenizer();
	const index = await ArticleIndex.open(new MemoryFsProvider(), INDEX_PATH, tokenizer);
	const sessionsById = new Map<string, SessionStatePayload>();

	for (const session of sessions) {
		const article = buildChatSearchArticle(session);
		if (!article) continue;
		index.putArticle(article);
		sessionsById.set(article.id, session);
	}

	const searcher = new DefaultSearcher({ reader: index, tokenizer });

	const searchOnce = async (query: string): Promise<ChatSearchResult[]> => {
		const [results] = await searcher.search<ChatMessageChunkMetadata>({
			tenant: TENANT,
			getBreadcrumbArticleIds: withoutBreadcrumbs,
			items: [{ query, prefixLastWord: true }],
		});

		return results.flatMap((result) => {
			const session = sessionsById.get(result.articleId);
			return session ? [toChatSearchResult(result, session)] : [];
		});
	};

	const search = multiLayoutSearcher({ searcher: searchOnce });
	return {
		search: (query: string) => traced("agent-chat-search", { omitResult: true }, () => search(query)),
	};
};
