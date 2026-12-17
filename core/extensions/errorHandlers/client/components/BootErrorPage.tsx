import { ErrorDetails } from "@ext/errorHandlers/client/components/ErrorDetails";
import type BootError from "@ext/errorHandlers/logic/BootError";
import formatBootReport from "@ext/errorHandlers/logic/formatBootReport";
import t from "@ext/localization/locale/translate";
import {
	PageState,
	PageStateAction,
	PageStateButtonGroup,
	PageStateDescription,
	PageStateFeatureIcon,
	PageStateTitle,
} from "@ui-kit/PageState";

/** The web app never started: says why in the reader's terms, and carries the record support will ask for. */
const BootErrorPage = ({ error }: { error: BootError }) => (
	<div className="flex h-full w-full items-center justify-center p-4">
		<PageState className="min-w-0 max-w-full">
			<PageStateFeatureIcon className="text-status-error" icon="circle-x" />
			<PageStateTitle>{t(`app.error.boot.${error.reason}.title`)}</PageStateTitle>
			<PageStateDescription className="flex flex-col gap-2">
				<p>{t(`app.error.boot.${error.reason}.desc`)}</p>
				<p>
					{error.reason === "storage"
						? t("app.error.boot.storage.action", { host: window.location.host })
						: t(`app.error.boot.${error.reason}.action`)}
				</p>
			</PageStateDescription>
			<div className="mt-4 w-full min-w-0 max-w-xl text-left">
				<ErrorDetails
					className=""
					content={formatBootReport(error.report)}
					triggerRowClassName="justify-center"
				/>
			</div>
			<PageStateButtonGroup>
				<PageStateAction onClick={() => window.location.reload()}>{t("app.error.boot.retry")}</PageStateAction>
			</PageStateButtonGroup>
		</PageState>
	</div>
);

export default BootErrorPage;
