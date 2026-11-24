import type { Mermaid } from "mermaid";

let queue: Promise<unknown> = Promise.resolve();

// Mermaid keeps one database per diagram type for the whole page, and `getDiagramFromText` skips mermaid's own
// queue: two parses running together read each other's tasks. Every call into mermaid waits for the previous one.
const withMermaid = <T>(call: (mermaid: Mermaid) => Promise<T>): Promise<T> => {
	const result = queue.then(async () => call((await import("mermaid")).default));
	queue = result.catch(() => undefined);
	return result;
};

export default withMermaid;
