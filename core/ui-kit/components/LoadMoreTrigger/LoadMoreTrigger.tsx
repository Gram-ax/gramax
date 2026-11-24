import { LoadMoreTrigger as UiKitLoadMoreTrigger } from "ics-ui-kit/components/search-select";
import type { ComponentProps } from "react";

type LoadMoreTriggerProps = ComponentProps<typeof UiKitLoadMoreTrigger> & {
	isLoading?: boolean;
};

export const LoadMoreTrigger = ({ isLoading = false, ...props }: LoadMoreTriggerProps) => {
	// the trigger fires only when it enters the view; remounting it after each page lets it load the next one while still visible
	if (isLoading) return null;
	return <UiKitLoadMoreTrigger {...props} />;
};
