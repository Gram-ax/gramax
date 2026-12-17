import Anchor from "@components/controls/Anchor";
import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
import t from "@ext/localization/locale/translate";
import CloudModalBody from "@ext/static/components/CloudModalBody";
import useGetCatalogCloudUrl from "@ext/static/utils/cloudUrl";
import { Alert, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import { Description } from "@ui-kit/Description";
import { DialogClose, DialogHeader, DialogTitle } from "@ui-kit/Dialog";
import { FormFooter } from "@ui-kit/Form";
import { Icon } from "@ui-kit/Icon";

const OmittedVideosAlert = () => (
	<Alert className="mb-3" focus="high" status="warning">
		<AlertIcon icon="alert-triangle" />
		<AlertTitle>{t("cloud.uploaded-modal.videos-omitted")}</AlertTitle>
		<AlertDescription>{t("cloud.uploaded-modal.videos-omitted-hint")}</AlertDescription>
	</Alert>
);

const Uploaded = ({ videosOmitted }: { videosOmitted: boolean }) => {
	const url = useGetCatalogCloudUrl();

	const onCopyClick = () => {
		void tryCopyToClipboard(url);
	};

	return (
		<>
			<DialogHeader>
				<div className="flex items-center">
					<div className="mr-3 flex text-2xl text-primary-fg [&_svg]:[stroke-width:2]">
						<Icon icon="cloud-check" size="xl" />
					</div>
					<DialogTitle>{t("cloud.uploaded-modal.title")}</DialogTitle>
				</div>
			</DialogHeader>
			<CloudModalBody>
				{videosOmitted && <OmittedVideosAlert />}
				<p>
					{`${t("cloud.uploaded-modal.link")}: `}
					<br />
					<Anchor className="anchor" data-qa="qa-clickable" href={url}>
						{url}
					</Anchor>
				</p>
				<Description>{t("cloud.uploaded-modal.description")}</Description>
			</CloudModalBody>
			<FormFooter
				primaryButton={
					<DialogClose>
						<Button onClick={onCopyClick} startIcon="copy">
							{`${t("copy")} ${t("link2").toLowerCase()}`}
						</Button>
					</DialogClose>
				}
			/>
		</>
	);
};

export default Uploaded;
