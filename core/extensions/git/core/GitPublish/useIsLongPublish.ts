import { createContext, useContext, useEffect, useState } from "react";

export const PUBLISH_PROGRESS_DELAY_MS = 5000;

/** How long a publish goes before its progress is shown. The application never provides another value. */
export const PublishProgressDelayContext = createContext(PUBLISH_PROGRESS_DELAY_MS);

/** Whether the publish has been going long enough to show its progress. */
const useIsLongPublish = (isGoing: boolean): boolean => {
	const delayMs = useContext(PublishProgressDelayContext);
	const [isLong, setIsLong] = useState(false);

	useEffect(() => {
		if (!isGoing || delayMs <= 0) return;

		const timer = setTimeout(() => setIsLong(true), delayMs);
		return () => {
			clearTimeout(timer);
			setIsLong(false);
		};
	}, [isGoing, delayMs]);

	return isGoing && (delayMs <= 0 || isLong);
};

export default useIsLongPublish;
