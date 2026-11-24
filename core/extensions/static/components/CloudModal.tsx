import CloudStateService from "@core-ui/ContextServices/CloudState";
import useWatch from "@core-ui/hooks/useWatch";
import LoginGoogle from "@ext/static/components/LoginGoogle";
import UploadCloud from "@ext/static/components/UploadCloud";
import Uploaded from "@ext/static/components/Uploaded";
import { Dialog, DialogContent } from "@ui-kit/Dialog";
import { useState } from "react";

enum CloudModalState {
	loggedIn = "loggedIn",
	notLoggedIn = "notLoggedIn",
	uploaded = "uploaded",
}

const CloudModal = ({ onClose }: { onClose: () => void }) => {
	const { clientName, checkCatalogVersion, checkClientName } = CloudStateService.value;
	const [state, setState] = useState<CloudModalState>(
		clientName ? CloudModalState.loggedIn : CloudModalState.notLoggedIn,
	);
	const [videosOmitted, setVideosOmitted] = useState(false);

	useWatch(() => {
		if (state === CloudModalState.notLoggedIn && clientName) setState(CloudModalState.loggedIn);
		if (!clientName) setState(CloudModalState.notLoggedIn);
	}, [clientName]);

	return (
		<Dialog
			onOpenChange={(isOpen) => {
				if (!isOpen) {
					onClose();
				}
			}}
			open
		>
			<DialogContent data-modal-root>
				{state === CloudModalState.notLoggedIn && (
					<LoginGoogle
						onLogin={() => {
							void checkClientName();
						}}
					/>
				)}
				{state === CloudModalState.loggedIn && (
					<UploadCloud
						onUpload={(result) => {
							checkCatalogVersion();
							setVideosOmitted(result.videosOmitted);
							setState(CloudModalState.uploaded);
						}}
					/>
				)}
				{state === CloudModalState.uploaded && <Uploaded videosOmitted={videosOmitted} />}
			</DialogContent>
		</Dialog>
	);
};

export default CloudModal;
