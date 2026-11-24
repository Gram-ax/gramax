import { Loader } from "@ui-kit/Loader";
import { dismiss } from "@ui-kit/Toast";
import { useEffect } from "react";
import MetricsExportToast from "./MetricsExportToast";

interface MetricsExportProgressToastProps {
	id: string | number;
	completion: { done: boolean };
	title: string;
	onClose: () => void;
}

const MetricsExportProgressToast = ({ id, completion, title, onClose }: MetricsExportProgressToastProps) => {
	useEffect(() => {
		// Sonner queues toast creation, so a fast export can finish before the toast mounts.
		if (completion.done) dismiss(id);
	}, [completion, id]);
	return (
		<MetricsExportToast
			closeAction
			focus="medium"
			id={id}
			onClose={onClose}
			primaryAction={<Loader size="md" />}
			size="sm"
			status="info"
			title={title}
		/>
	);
};

export default MetricsExportProgressToast;
