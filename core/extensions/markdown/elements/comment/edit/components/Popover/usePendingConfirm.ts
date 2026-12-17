import type { JSONContent } from "@tiptap/core";
import { useCallback, useRef, useState } from "react";

// The editor keeps the key handler it was created with, so the confirm it calls is stable and reads the latest props.
export const usePendingConfirm = (onConfirm: (content: JSONContent[]) => unknown) => {
	const [sending, setSending] = useState(false);
	const pending = useRef(false);
	const latest = useRef(onConfirm);
	latest.current = onConfirm;

	const confirm = useCallback((content: JSONContent[]) => {
		if (pending.current) return;
		const result = latest.current(content);
		if (!(result instanceof Promise)) return;
		pending.current = true;
		setSending(true);
		void result.finally(() => {
			pending.current = false;
			setSending(false);
		});
	}, []);

	return { confirm, sending };
};
