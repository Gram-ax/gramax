import { useEffect, useState } from "react";

export const useRetryCountdown = (seconds: number, since: number) => {
	const [left, setLeft] = useState(() =>
		Math.min(seconds, Math.max(0, Math.ceil(seconds - (Date.now() - since) / 1000))),
	);

	useEffect(() => {
		if (left <= 0) return;
		const timer = setTimeout(() => setLeft(left - 1), 1000);
		return () => clearTimeout(timer);
	}, [left]);

	return left;
};
