import { LfsPointerError, type ResourceError } from "@core-ui/ContextServices/ResourceService/errors";
import t from "@ext/localization/locale/translate";
import { InlineError } from "@ui-kit/InlineError";

export interface ImageErrorProps {
	resourceError?: ResourceError;
}

// An LFS pointer is not a broken image, just a file not downloaded yet — hence `info`.
const getErrorData = (resourceError: ResourceError) =>
	resourceError instanceof LfsPointerError
		? { icon: "cloud-alert", body: t("git.lfs.file-is-pointer"), status: "info" as const }
		: { icon: "circle-alert", body: t("alert.image.path"), status: "error" as const };

const ImageError = ({ resourceError }: ImageErrorProps) => {
	const { icon, body, status } = getErrorData(resourceError);

	return (
		// The article stylesheet and keyboard navigation look for these on the slot.
		<div className="main-container my-2" data-focusable="true">
			<InlineError className="min-w-0" icon={icon} status={status} title={t("alert.image.unavailable")}>
				{body}
			</InlineError>
		</div>
	);
};

export default ImageError;
