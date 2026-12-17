import { classNames } from "@components/libs/classNames";
import { useRouter } from "@core/Api/useRouter";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
// biome-ignore lint/style/noRestrictedImports: legacy styled component, migrate to Tailwind later
import styled from "@emotion/styled";
import t from "@ext/localization/locale/translate";
import Alert, { AlertType } from "@ext/markdown/elements/alert/render/component/Alert";
import { addScopeToPath } from "@ext/versioning/addScopeToPath";
import { Icon } from "@ui-kit/Icon";
import type { HTMLAttributes } from "react";

export type NotActualRevisionWarningProps = HTMLAttributes<HTMLDivElement>;

// todo: remove word break in code
const NotActualRevisionWarning = (props: NotActualRevisionWarningProps) => {
	const resolvedVersion = useCatalogPropsStore((state) => state.data.resolvedVersion);
	const router = useRouter();

	const { className, ...restProps } = props;

	const url = addScopeToPath(router.path);

	return (
		<div className={classNames(className, {}, ["article-body"])} data-qa="switch-version-warning" {...restProps}>
			<Alert title={t("versions.not-actual-warning.header")} type={AlertType.warning}>
				<div>
					<div>
						{t("versions.not-actual-warning.1")}
						<code>
							<Icon icon="tag" size="em" />
							<span>{resolvedVersion?.name}</span>
						</code>
					</div>
					<div
						dangerouslySetInnerHTML={{
							// biome-ignore lint/style/useNamingConvention: __html is React's own key for dangerouslySetInnerHTML
							__html: t("versions.not-actual-warning.2", { link: url }),
						}}
					/>
				</div>
			</Alert>
		</div>
	);
};

export default styled(NotActualRevisionWarning)`
	flex: 0 !important;
`;
