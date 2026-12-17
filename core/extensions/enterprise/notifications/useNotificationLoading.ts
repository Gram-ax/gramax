import { useEffect, useRef, useState } from "react";

export const useNotificationLoading = (loading: boolean) => {
	const [visible, setVisible] = useState(false);
	const shownAt = useRef<number | null>(null);

	useEffect(() => {
		if (loading) {
			if (shownAt.current !== null) return;
			const timer = setTimeout(() => {
				shownAt.current = Date.now();
				setVisible(true);
			}, 100);
			return () => clearTimeout(timer);
		}
		const remaining = shownAt.current === null ? 0 : Math.max(0, 150 - (Date.now() - shownAt.current));
		const hide = () => {
			shownAt.current = null;
			setVisible(false);
		};
		if (!remaining) {
			hide();
			return;
		}
		const timer = setTimeout(hide, remaining);
		return () => clearTimeout(timer);
	}, [loading]);

	return { showSkeleton: visible, pending: loading || visible };
};
