import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import { GesError } from "@ext/enterprise/errors/GesError";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import type { StaticSiteCopy } from "@ext/enterprise-cloud/types/StaticSiteCopy";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import t from "@ext/localization/locale/translate";
import { translateTemplate } from "@ext/localization/locale/translateTemplate";
import { Dialog, DialogBody, DialogContent, DialogFooterTemplate, DialogHeader, DialogTitle } from "@ui-kit/Dialog";
import { Icon } from "@ui-kit/Icon";
import { Loader } from "@ui-kit/Loader";
import { useEffect, useState } from "react";

type SiteState =
	| { status: "loading" }
	| { status: "not-found" }
	| { status: "failed" }
	| { status: "ready"; site: StaticSiteCopy };

interface StaticSiteCopyModalProps {
	siteId: string;
	onClose: () => void;
}

export const StaticSiteCopyModal = ({ siteId, onClose }: StaticSiteCopyModalProps) => {
	const { url: gesCloudUrl } = PageDataContextService.value.conf.enterpriseCloud;
	const apiUrlCreator = useApiUrlCreator();
	const [state, setState] = useState<SiteState>({ status: "loading" });
	const [isStarting, setIsStarting] = useState(false);

	useEffect(() => {
		new GesCloudApi(gesCloudUrl)
			.getStaticSiteCopy(siteId)
			.then((site) => setState(site ? { status: "ready", site } : { status: "not-found" }))
			.catch((error) => {
				if (!(error instanceof GesError)) throw error;
				setState({ status: "failed" });
			})
			.catch((error) =>
				ErrorConfirmService.notify(new DefaultError(null, error, { errorCode: ErrorCode.CommandFailed })),
			);
	}, [gesCloudUrl, siteId]);

	const copy = async (site: StaticSiteCopy) => {
		setIsStarting(true);
		const res = await FetchService.fetch(
			apiUrlCreator.getCopyStaticSiteUrl(),
			JSON.stringify({ siteId, scopePath: site.scopePath, catalogName: site.catalogName }),
			MimeTypes.json,
		);
		setIsStarting(false);
		if (!res.ok) return;

		onClose();
		refreshPage();
	};

	return (
		<Dialog onOpenChange={(open) => !open && onClose()} open>
			<DialogContent data-modal-root>
				<DialogHeader>
					<DialogTitle>{t("enterprise-cloud.static-site-copy.title")}</DialogTitle>
				</DialogHeader>
				<DialogBody>
					{state.status === "loading" && (
						<div className="flex justify-center py-6">
							<Loader />
						</div>
					)}
					{state.status === "ready" &&
						translateTemplate("enterprise-cloud.static-site-copy.description", {
							site: (
								<a
									className="inline-flex items-center gap-1 text-primary underline"
									href={state.site.url}
									rel="noopener noreferrer"
									target="_blank"
								>
									{state.site.title || state.site.catalogName}
									<Icon aria-hidden="true" icon="external-link" size="em" />
								</a>
							),
						})}
					{state.status === "not-found" && t("enterprise-cloud.static-site-copy.not-found")}
					{state.status === "failed" && t("enterprise-cloud.static-site-copy.error")}
				</DialogBody>
				<DialogFooterTemplate
					primaryButton={state.status === "ready" && t("enterprise-cloud.static-site-copy.copy")}
					primaryButtonProps={
						state.status === "ready" ? { disabled: isStarting, onClick: () => copy(state.site) } : undefined
					}
					secondaryButton={t("close")}
					secondaryButtonProps={{ onClick: onClose }}
				/>
			</DialogContent>
		</Dialog>
	);
};
