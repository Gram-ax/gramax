import FetchService from "@core-ui/ApiServices/FetchService";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type { HealthcheckResult } from "@ext/healthcheck/logic/errorCheckLevels";
import { useEffect, useState } from "react";

export interface HealthcheckRun {
	result: HealthcheckResult | null;
	failed: boolean;
}

const running: HealthcheckRun = { result: null, failed: false };

/** One check of the whole catalog per opening of the dialog. */
const useHealthcheck = (): HealthcheckRun => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const [run, setRun] = useState<HealthcheckRun>(running);

	useEffect(() => {
		let isCurrent = true;
		const check = async () => {
			const res = await FetchService.fetch<HealthcheckResult>(getApiUrlCreator().getHealthcheckUrl());
			const result = res?.ok ? await res.json() : null;
			if (isCurrent) setRun(result ? { result, failed: false } : { ...running, failed: true });
		};
		check().catch(() => isCurrent && setRun({ ...running, failed: true }));
		return () => {
			isCurrent = false;
		};
	}, [getApiUrlCreator]);

	return run;
};

export default useHealthcheck;
