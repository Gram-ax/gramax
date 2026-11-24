import { type VideoArticle, videoFileKey } from "@ext/markdown/elements/video/logic/addedVideoFiles";

const queues = new Map<string, Promise<unknown>>();

const enqueueVideoFileMove = <T>(article: VideoArticle, path: string, move: () => Promise<T>): Promise<T> => {
	const key = videoFileKey(article, path);
	const next = (queues.get(key) ?? Promise.resolve()).then(move, move);
	const tail = next.catch(() => undefined);
	queues.set(key, tail);
	void tail.then(() => queues.get(key) === tail && queues.delete(key));
	return next;
};

export const videoFileMovesDone = (article: VideoArticle, path: string): Promise<unknown> =>
	queues.get(videoFileKey(article, path)) ?? Promise.resolve();

export default enqueueVideoFileMove;
