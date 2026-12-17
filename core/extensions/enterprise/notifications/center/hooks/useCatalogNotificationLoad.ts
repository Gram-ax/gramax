import useAvailableCatalogClone from "@components/HomePage/CardParts/useAvailableCatalogClone";
import catalogSubject from "@core/Operations/catalogSubject";
import { isSettled } from "@core/Operations/Operation";
import Workspace from "@core-ui/ContextServices/Workspace";
import { useApi } from "@core-ui/hooks/useApi";
import useOperation, { useOperationsStore } from "@core-ui/Operations/useOperation";
import { savePendingOpen, takePendingOpen } from "@ext/enterprise/notifications/center/logic/pendingOpen";
import type { CatalogNotLoaded } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { useEffect, useRef, useState } from "react";

const useCatalogNotificationLoad = (value: CatalogNotLoaded, onClose: () => void) => {
	const { item, catalogName } = value;
	const [loading, setLoading] = useState(false);
	const previousOutcome = useRef<string | null>(null);
	const operations = useOperationsStore();
	const subject = catalogSubject(Workspace.current()?.path, catalogName);
	const watched = useOperation("clone", loading ? subject : null);
	const operation = watched?.id !== previousOutcome.current ? watched : null;
	const { call: stop } = useApi({ url: (api) => api.getOperationCancelUrl(operation?.id) });
	const { start, fallback } = useAvailableCatalogClone(
		{ name: catalogName, repo: item.resourceId, branch: item.branch },
		{
			onError: () => {
				takePendingOpen(catalogName);
				setLoading(false);
			},
			onFallbackCancel: () => {
				takePendingOpen(catalogName);
				onClose();
			},
		},
	);

	useEffect(() => {
		if (!loading || !operation || (operation.status !== "error" && operation.status !== "cancelled")) return;
		takePendingOpen(catalogName);
		setLoading(false);
		if (operation.status === "cancelled") return onClose();
		const error = operation.error;
		if (error)
			ErrorConfirmService.notify(
				new DefaultError(error.message, error.cause, error.props, error.isWarning, error.title, error.icon),
			);
	}, [loading, operation, catalogName, onClose]);

	const load = () => {
		if (loading) return;
		const previous = operations.find("clone", subject);
		previousOutcome.current = previous && isSettled(previous.status) ? previous.id : null;
		savePendingOpen(value);
		setLoading(true);
		start();
	};

	return { loading, load, fallback, stop: operation?.cancellable ? () => void stop() : undefined };
};

export default useCatalogNotificationLoad;
