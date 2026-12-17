import type { Environment } from "@app/resolveModule/env";
import ContextProviderServices from "@components/ContextProviderServices";
import { EventBoundary } from "@components/EventBoundary";
import type { PageProps } from "@components/Pages/models/Pages";
import ErrorBoundary from "@ext/errorHandlers/client/components/ErrorBoundary";

export type ContextProvidersProps = {
	pageProps: PageProps;
	refreshPage?: () => Promise<void> | void;
	clearData?: () => void;
	children: JSX.Element;
	platform: Environment;
	resetKey?: string;
	/** Portal administration has no reader events, plugins or visit metrics. */
	isAdmin?: boolean;
	/** Inside the providers, outside the error boundary: it stays while the page shows a crash. */
	beside?: JSX.Element;
};

export default function ContextProviders({ children, beside, ...props }: ContextProvidersProps) {
	const events = (
		<EventBoundary disabled={props.isAdmin} platform={props.platform}>
			{children}
		</EventBoundary>
	);
	return (
		<ContextProviderServices {...props}>
			<>
				{beside}
				{props.isAdmin ? (
					events
				) : (
					<ErrorBoundary context={props.pageProps.context} resetKey={props.resetKey}>
						{events}
					</ErrorBoundary>
				)}
			</>
		</ContextProviderServices>
	);
}
