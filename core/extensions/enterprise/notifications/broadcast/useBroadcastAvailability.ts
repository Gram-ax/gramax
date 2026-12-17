import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import t from "@ext/localization/locale/translate";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BroadcastClient from "./BroadcastClient";
import type { BroadcastAvailability } from "./types";

type Availability = BroadcastAvailability | { status: "loading" };

export const broadcastUnavailableReason = (availability: Availability): string | undefined => {
	if (availability.status === "allowed") return;
	return t(
		`notifications.broadcast.availability.${availability.status}`,
		availability.status === "wrong-branch" ? { branch: availability.mainBranch } : {},
	);
};

export const useBroadcastAvailability = (catalogName: string | undefined) => {
	const apiUrlCreator = useApiUrlCreator();
	const client = useMemo(() => new BroadcastClient(apiUrlCreator), [apiUrlCreator]);
	const currentBranch = useCatalogPropsStore((state) => state.data?.currentBranch);
	const key = JSON.stringify([catalogName, currentBranch]);
	const [result, setResult] = useState<{ key: string; availability: BroadcastAvailability }>();
	const requestId = useRef(0);
	const refresh = useCallback(async () => {
		if (!catalogName) return { status: "unavailable" } as const;
		const id = ++requestId.current;
		const availability = await client
			.availability(catalogName)
			.catch((): BroadcastAvailability => ({ status: "unavailable" }));
		if (id === requestId.current) setResult({ key, availability });
		return availability;
	}, [client, catalogName, key]);
	useEffect(() => {
		void refresh();
		return () => {
			requestId.current++;
		};
	}, [refresh]);
	const availability: Availability = result?.key === key ? result.availability : { status: "loading" };
	return { availability, refresh, reason: broadcastUnavailableReason(availability) };
};
