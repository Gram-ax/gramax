import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import ConnectStorage from "@ext/catalog/actions/ConnectStorage";
import t from "@ext/localization/locale/translate";
import { GlassToolbar, GlassToolbarButton, GlassToolbarIcon, GlassToolbarText } from "@ui-kit/GlassToolbar";

const ConnectStorageToolbar = () => {
	const { enterpriseCloud, enterprise } = PageDataContextService.value.conf;

	return (
		<GlassToolbar className="w-fit" variant="single">
			<ConnectStorage
				trigger={({ isLoading, disabled, onClick }) => (
					<GlassToolbarButton
						data-qa="qa-connect-storage"
						data-testid="connect-storage-trigger"
						disabled={disabled}
						focusable
						onClick={onClick}
					>
						{isLoading ? (
							<GlassToolbarIcon
								className="animate-spin motion-reduce:animate-none"
								icon="loader-circle"
							/>
						) : (
							<GlassToolbarIcon icon="cloud-off" />
						)}
						<GlassToolbarText className="text-xs font-medium">
							{(enterpriseCloud.url && enterpriseCloud.enabled) || enterprise.gesUrl
								? t("publish-catalog")
								: t("connect-storage")}
						</GlassToolbarText>
					</GlassToolbarButton>
				)}
			/>
		</GlassToolbar>
	);
};

export default ConnectStorageToolbar;
