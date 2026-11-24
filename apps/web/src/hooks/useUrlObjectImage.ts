import FetchService from "@core-ui/ApiServices/FetchService";
import type Url from "@core-ui/ApiServices/Types/Url";
import useObjectUrl from "@core-ui/hooks/useObjectUrl";
import { resolveFileKind } from "@core-ui/utils/resolveFileKind";
import { type DependencyList, useEffect } from "react";

const useUrlObjectImage = (src: Url, deps: DependencyList = []) => {
	const { url: data, setBlob, clear } = useObjectUrl();

	// biome-ignore lint/correctness/useExhaustiveDependencies: deps are caller-provided invalidation triggers
	useEffect(() => {
		if (!src) return;

		const loadImage = async () => {
			const res = await FetchService.fetch(src);
			if (!res?.body) return clear();
			const body = res.body as unknown as Buffer;
			setBlob(new Blob([body], { type: resolveFileKind(body) }));
		};
		void loadImage();
	}, [typeof src === "string" ? src : src?.toString(), ...deps]);

	return data;
};

export default useUrlObjectImage;
