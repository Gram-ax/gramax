import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { GesConnectStorage } from "@ext/enterprise/components/Catalog/GesConnectStorage";
import { GesCloudConnectStorage } from "@ext/enterprise-cloud/components/Catalog/ConnectStorage";
import useHasRemoteStorage from "@ext/storage/logic/utils/useHasRemoteStorage";
import InitSource from "../../storage/components/InitSource";
import InitStorage from "../../storage/components/InitStorage";

export type ConnectStorageTrigger = (props: {
	isLoading: boolean;
	disabled: boolean;
	onClick?: () => void;
}) => JSX.Element;

const DefaultConnectStorage = ({ trigger }: { trigger: ConnectStorageTrigger }) => {
	const hasRemoteStorage = useHasRemoteStorage();
	const element = trigger({ isLoading: false, disabled: false });
	return hasRemoteStorage ? <InitSource trigger={element} /> : <InitStorage trigger={element} />;
};

const ConnectStorage = ({ trigger }: { trigger: ConnectStorageTrigger }) => {
	const { conf } = PageDataContextService.value;
	const hasRemoteStorage = useHasRemoteStorage();
	if (conf.enterpriseCloud.url && conf.enterpriseCloud.enabled) return <GesCloudConnectStorage trigger={trigger} />;
	if (conf.enterprise.gesUrl && !hasRemoteStorage) return <GesConnectStorage trigger={trigger} />;
	return <DefaultConnectStorage trigger={trigger} />;
};

export default ConnectStorage;
