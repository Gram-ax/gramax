import { Loader } from "@ui-kit/Loader";
import { useCallback, useEffect, useState } from "react";

const HEALTH_TIMEOUT_MS = 10000;

interface UseHealthCheckProps {
	healthcheckDataProvider: () => Promise<boolean>;
}

export const useHealthCheck = ({ healthcheckDataProvider }: UseHealthCheckProps) => {
	const [isHealthy, setIsHealthy] = useState<boolean | undefined>(undefined);
	const [attempt, setAttempt] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: attempt reruns the check on retry
	useEffect(() => {
		const timeoutPromise = new Promise<boolean>((resolve) => {
			setTimeout(() => resolve(false), HEALTH_TIMEOUT_MS);
		});

		void Promise.race([healthcheckDataProvider(), timeoutPromise]).then(setIsHealthy);
	}, [healthcheckDataProvider, attempt]);

	const healthCheckLoader =
		isHealthy === undefined ? (
			<div className="flex items-center justify-center h-full">
				<Loader style={{ transform: "scale(3)" }} />
			</div>
		) : null;

	const recheck = useCallback(() => {
		setIsHealthy(undefined);
		setAttempt((count) => count + 1);
	}, []);

	return { isHealthy, healthCheckLoader, recheck };
};
