import { Loader } from "@ui-kit/Loader";
import { useEffect, useState } from "react";
import { formatElapsed } from "../utils/formatDuration";

export const WorkingStatus = ({ label, startedAt }: { label: string; startedAt: number }) => {
	const [elapsed, setElapsed] = useState(() => Date.now() - startedAt);

	useEffect(() => {
		setElapsed(Date.now() - startedAt);
		const id = setInterval(() => setElapsed(Date.now() - startedAt), 1000);
		return () => clearInterval(id);
	}, [startedAt]);

	return (
		<div className="flex select-none items-center gap-2 text-sm text-muted-foreground">
			<Loader className="px-0 text-muted-foreground" size="sm" />
			<span>{label}</span>
			<span className="tabular-nums">{formatElapsed(elapsed)}</span>
		</div>
	);
};
