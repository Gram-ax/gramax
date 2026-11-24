import Icon from "@components/Atoms/Icon";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import Workspace from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useIsEnterprise } from "@ext/enterprise/utils/useIsEnterprise";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { gramaxDownloadLink } from "@ext/errorHandlers/model/links";
import t from "@ext/localization/locale/translate";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { editCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import useEditUrl from "./useEditUrl";

const DESKTOP_APP_LISTENING_ADDRESS = "http://127.0.0.1:52055/";

interface EditInGramaxButtonProps {
	text: string;
	pathname: string;
	articlePath: string;
	targetSelf?: boolean;
	onClick?: (callback: () => void) => void;
}

const openHref = (href: string, target: string) => {
	const a = document.createElement("a");
	a.href = href;
	a.target = target;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
};

const EditInGramaxButton = ({ text, targetSelf, onClick, pathname, articlePath }: EditInGramaxButtonProps) => {
	const url = useEditUrl(pathname, articlePath);

	const onSelect = () => {
		onClick
			? onClick(() => openHref(url, targetSelf ? "_self" : "_blank"))
			: openHref(url, targetSelf ? "_self" : "_blank");
	};

	return (
		<DropdownMenuItem onSelect={onSelect}>
			<Icon code="gramax" />
			{text}
			<Icon code="external-link" />
		</DropdownMenuItem>
	);
};

const tryOpen = async (url: string) => {
	try {
		const controller = new AbortController();
		const id = setTimeout(() => controller.abort(), 500);
		const res = await fetch(url, { signal: controller.signal });
		clearTimeout(id);
		return res.ok;
	} catch (e) {
		console.error(e);
		return false;
	}
};

const EditInDesktop = ({ pathname, articlePath }: { pathname: string; articlePath: string }) => {
	const handleOpen = async (openProtocol: () => void) => {
		const ok = await tryOpen(DESKTOP_APP_LISTENING_ADDRESS + pathname);
		if (ok) return;

		openProtocol();

		setTimeout(() => {
			if (document.hasFocus()) {
				ErrorConfirmService.notify(
					new DefaultError(
						t("open-in.error.cannot-open-desktop.desc"),
						null,
						{
							messageTemplate: {
								key: "open-in.error.cannot-open-desktop.desc",
								values: {
									download: gramaxDownloadLink(t("open-in.error.cannot-open-desktop.download")),
								},
							},
						},
						true,
						t("open-in.error.cannot-open-desktop.title"),
					),
				);
			}
		}, 2000);
	};

	return (
		<EditInGramaxButton
			articlePath={articlePath}
			onClick={handleOpen}
			pathname={pathname}
			targetSelf
			text={t("open-in.desktop")}
		/>
	);
};

const EditInWeb = ({ pathname, articlePath }: { pathname: string; articlePath: string }) =>
	!PageDataContextService.value?.conf.isRelease && (
		<EditInGramaxButton articlePath={articlePath} pathname={pathname} text={t("open-in.web")} />
	);

const EditInWebFromDocPortal = ({ pathname, articlePath }: { pathname: string; articlePath: string }) => (
	<EditInGramaxButton articlePath={articlePath} pathname={pathname} text={t("open-in.gramax")} />
);

const editInGramaxComponents = {
	next: EditInWebFromDocPortal,
	tauri: EditInWeb,
	web: EditInDesktop,
};

const EditInGramax = ({ pathname, articlePath }: { pathname: string; articlePath: string }) => {
	const { environment } = usePlatform();
	const workspacePath = Workspace.current().path;
	const { isDocportal, isStatic, isStaticCli } = usePlatform();
	const isEnterprise = useIsEnterprise();

	const { sourceName, catalogName } = useCatalogPropsStore((state) => ({
		sourceName: state.data?.sourceName,
		catalogName: state.data?.name,
	}));
	const canEditCatalog = PermissionService.useCheckPermission(editCatalogPermission, workspacePath, catalogName);
	const shouldShowEditInGramax =
		!isEnterprise && !isDocportal && !isStatic && !isStaticCli && (canEditCatalog || !sourceName);

	return shouldShowEditInGramax ? editInGramaxComponents[environment]({ pathname, articlePath }) : null;
};

export default EditInGramax;
