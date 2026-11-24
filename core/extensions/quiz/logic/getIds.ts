import type { Article } from "@core/FileStructue/Article/Article";
import { XxHash } from "@core/Hash/Hasher";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";

const SAFE_INTEGER_BITS = 53;

/** The id is a JS number on the wire and a bigint in the database, so it keeps the 53 bits a number holds exactly. */
export const getTestId = async (article: Article, catalogName: string, gvc: GitVersionControl): Promise<number> => {
	const headCommit = (await gvc.getHeadCommit()).toString();
	const source = new TextEncoder().encode(`${headCommit}\0${catalogName}\0${article.ref.path.value}`);
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", source));
	const high = BigInt(new DataView(digest.buffer).getUint32(0)) << 32n;
	const low = BigInt(new DataView(digest.buffer).getUint32(4));
	return Number((high | low) >> BigInt(64 - SAFE_INTEGER_BITS));
};

export const getArticleId = (article: Article): number => {
	return XxHash.single(article.ref.path.value);
};
