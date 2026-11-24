import { isAbortError } from "@core/utils/isAbortError";
import { readNDJson } from "@core/utils/readNDJson";
import type { SearchGateway } from "@ext/serach/components/model/searchGateway";
import type { IndexingStreamItem, ResourceFilter } from "@ext/serach/Searcher";
import { useEffect, useRef, useState } from "react";

const COMPLETE = 1;

export interface UseSearchIndexingArgs {
	gateway: SearchGateway;
	enabled: boolean;
	reindexOnOpen: boolean;
	catalogName?: string;
	resourceFilter: ResourceFilter;
	onIndexUpdated: () => void;
}

export interface UseSearchIndexingResult {
	inProgress: boolean;
	progress: number;
}

export const useSearchIndexing = (args: UseSearchIndexingArgs): UseSearchIndexingResult => {
	const { enabled, reindexOnOpen, catalogName, resourceFilter } = args;
	const [progress, setProgress] = useState(COMPLETE);
	const progressRef = useRef(COMPLETE);
	const inProgress = progress !== COMPLETE;

	const argsRef = useRef(args);
	argsRef.current = args;

	useEffect(() => {
		if (!enabled) return;

		const controller = new AbortController();

		const updateProgress = (value: number) => {
			if (Object.is(progressRef.current, value)) return;
			progressRef.current = value;
			setProgress(value);
		};

		let announcedVersion = -1;
		const announce = (version: number) => {
			if (version <= announcedVersion || controller.signal.aborted) return;
			announcedVersion = version;
			argsRef.current.onIndexUpdated();
		};

		// A reindex that ends before the stream's first poll leaves it no change to see, so its own answer counts too.
		const bringIndexUpToDate = async () => {
			const refresh = await argsRef.current.gateway.resetIndex(catalogName);
			if (refresh?.changed) announce(refresh.version);
		};

		const run = async () => {
			const { gateway } = argsRef.current;
			try {
				if (reindexOnOpen) void bringIndexUpToDate();

				const stream = await gateway.indexingProgress(resourceFilter, controller.signal);
				if (!stream) return;

				for await (const item of readNDJson<IndexingStreamItem>(stream, controller.signal)) {
					const type = item.type;
					switch (type) {
						case "progress":
							updateProgress(item.progress);
							break;
						case "done":
							updateProgress(COMPLETE);
							break;
						case "updated":
							announce(item.version);
							break;
						default:
							throw new Error(`Unexpected task stream item type ${type}`);
					}
				}
			} catch (error) {
				if (isAbortError(error)) return;
			}
		};

		void run();

		return () => controller.abort();
	}, [enabled, reindexOnOpen, catalogName, resourceFilter]);

	return { inProgress, progress };
};
