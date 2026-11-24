import { getCurrentLanguage } from "@ext/localization/locale/translate";
import { customToast, dismiss } from "@ui-kit/Toast";
import { useEffect, useRef, useState } from "react";
import type { MetricsExportFormat, MetricsExportLocale } from "./MetricsExportActionsMenu";
import MetricsExportProgressToast from "./MetricsExportProgressToast";
import MetricsExportToast from "./MetricsExportToast";

export type MetricsExportRequest = (
	format: MetricsExportFormat,
	locale: MetricsExportLocale,
	signal: AbortSignal,
) => Promise<Blob>;

export interface MetricsExportTitles {
	process: string;
	error: string;
}

export const useMetricsExport = (fileName: string, onExport: MetricsExportRequest, titles: MetricsExportTitles) => {
	const [isExporting, setIsExporting] = useState(false);
	const active = useRef<{
		controller: AbortController;
		toastId: string | number;
		completion: { done: boolean };
	} | null>(null);

	useEffect(
		() => () => {
			if (!active.current) return;
			active.current.completion.done = true;
			active.current.controller.abort();
			dismiss(active.current.toastId);
			active.current = null;
		},
		[],
	);

	const download = async (format: MetricsExportFormat) => {
		if (active.current) return;
		const controller = new AbortController();
		const completion = { done: false };
		const cancel = () => {
			completion.done = true;
			controller.abort();
			if (active.current?.controller !== controller) return;
			dismiss(active.current.toastId);
			active.current = null;
			setIsExporting(false);
		};
		const toastId = customToast(
			({ id }) => (
				<MetricsExportProgressToast completion={completion} id={id} onClose={cancel} title={titles.process} />
			),
			{ duration: Infinity, onDismiss: cancel },
		);
		active.current = { controller, toastId, completion };
		setIsExporting(true);
		try {
			const locale = getCurrentLanguage() === "ru" ? "ru" : "en";
			const blob = await onExport(format, locale, controller.signal);
			controller.signal.throwIfAborted();
			downloadFile(blob, MimeTypes[format], `${fileName}.${format}`);
			completion.done = true;
			dismiss(toastId);
		} catch {
			if (!controller.signal.aborted)
				customToast(
					({ id }) => (
						<MetricsExportToast
							closeAction
							id={id}
							onClose={() => dismiss(id)}
							size="sm"
							status="error"
							title={titles.error}
						/>
					),
					{ id: toastId, duration: Infinity },
				);
		} finally {
			if (active.current?.controller === controller) {
				active.current = null;
				setIsExporting(false);
			}
		}
	};

	return { isExporting, download };
};

import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { downloadFile } from "@core-ui/downloadResource";
