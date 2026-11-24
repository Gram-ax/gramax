import { Toast } from "@ui-kit/Toast";
import type { ComponentProps, SyntheticEvent } from "react";

const stopPropagation = (event: SyntheticEvent) => event.stopPropagation();

const MetricsExportToast = (props: ComponentProps<typeof Toast>) => (
	<div onClick={stopPropagation} onPointerDown={stopPropagation} style={{ pointerEvents: "auto" }}>
		<Toast {...props} />
	</div>
);

export default MetricsExportToast;
