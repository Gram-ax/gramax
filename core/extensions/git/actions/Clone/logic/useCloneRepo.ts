import { useRouter } from "@core/Api/useRouter";
import { type UseApiProps, useDeferApi } from "@core-ui/hooks/useApi";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import type { CloneOptions } from "@ext/storage/models/CloneArgs";
import { useCallback } from "react";
import type StorageData from "../../../../storage/models/StorageData";
import getClonePathname from "./getClonePathname";

export type StartCloneResponse = { alreadyExist: boolean };

export type UseCloneRepoProps = {
	storageData?: StorageData;
	skipCheck?: boolean;
	redirectOnClone?: string;
	existingCatalogPath?: string;
	deleteIfExists?: boolean;
} & CloneOptions &
	Pick<UseApiProps, "onStart" | "onError">;

export type StartCloneProps = {
	data: StorageData;
};

export const useCloneRepo = ({ onError, ...props }: UseCloneRepoProps) => {
	const router = useRouter();

	const { isDocportal, isWeb, isTauri } = usePlatform();
	const { existingCatalogPath = props.redirectOnClone } = props;

	const redirect = useCallback(
		(data: GitStorageData) => {
			if (isDocportal) return;
			if (!existingCatalogPath && !data) return;

			const path = existingCatalogPath || getClonePathname(data);

			if (path) void router.pushPath(path);
		},
		[router, isDocportal, existingCatalogPath],
	);

	const { call } = useDeferApi<StartCloneResponse>({
		onError,
	});

	const startClone = async (defer?: UseCloneRepoProps) => {
		const data = defer ? { ...props, ...defer } : props;

		if (!data.storageData) return;

		// The browser and the desktop pull LFS objects on demand; a clone that pulls them all blocks the catalog until it ends.
		const skipLfsPull = data.skipLfsPull ?? (isWeb || isTauri);

		return await call({
			url: (api) =>
				api.startClone(
					data.storageData.name,
					data.isBare,
					data.skipCheck,
					data.branch,
					data.deleteIfExists,
					skipLfsPull,
				),
			opts: {
				// Not in the query: the web fetch service decodes query values, turning a nested group's `%2F` into `/`.
				body: { data: data.storageData, redirectOnClone: data.redirectOnClone },
				parse: "json",
			},
			onDone: ({ alreadyExist }) =>
				alreadyExist ? redirect(data.storageData as unknown as GitStorageData) : data.onStart?.(),
		});
	};

	return { startClone };
};
