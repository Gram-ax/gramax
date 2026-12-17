import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import { type ComponentProps, lazy, Suspense } from "react";

// Its emoji and icon alias tables weigh 1.5 MB, and a session rarely opens it.
const IconPicker = lazy(() =>
	import("@ext/markdown/elements/icon/edit/components/IconPicker/IconPicker").then(({ IconPicker }) => ({
		default: IconPicker,
	})),
);

export const LazyIconPicker = (props: ComponentProps<typeof IconPicker>) => (
	<Suspense fallback={<SpinnerLoader />}>
		<IconPicker {...props} />
	</Suspense>
);
