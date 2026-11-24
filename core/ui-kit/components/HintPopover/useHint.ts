import { useCallback, useEffect } from "react";
import { type HintId, useHintsStore } from "./HintsStore";

export const useHint = (id: HintId, when: boolean) => {
	const available = useHintsStore((state) => !state.dismissed.includes(id) && !state.closed.includes(id));
	const open = useHintsStore((state) => state.requested[0] === id);

	useEffect(() => {
		if (!when || !available) return;
		const { request, withdraw } = useHintsStore.getState();
		request(id);
		return () => withdraw(id);
	}, [id, when, available]);

	const dismiss = useCallback((forever: boolean) => useHintsStore.getState().dismiss(id, forever), [id]);

	return { open, dismiss };
};
