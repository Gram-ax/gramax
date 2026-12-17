import AlertError from "@components/AlertError";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import t from "@ext/localization/locale/translate";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import getComponents from "@ext/markdown/core/render/components/getComponents/getComponents";
import Renderer from "@ext/markdown/core/render/components/Renderer";
import type { FragmentError, FragmentRenderData } from "@ext/markdown/elements/fragment/edit/model/types";
import getFragmentScope from "@ext/markdown/elements/fragment/logic/getFragmentScope";
import getFragmentErrorMessage from "@ext/markdown/elements/fragment/render/logic/getFragmentErrorMessage";
import type { JSONContent } from "@tiptap/core";
import { createContext, useContext, useMemo } from "react";

const fragmentClassName =
	"-mx-2 -mt-1 mb-[0.2em] px-2 py-1 [&_*[data-focusable=true]]:![outline-offset:unset] [&_*[data-focusable=true]]:![outline:unset]";

interface FragmentProps extends Pick<FragmentRenderData, "id" | "owner" | "path" | "material" | "reference"> {
	type?: string;
	content: JSONContent[];
	error?: FragmentError;
	isPrint?: boolean;
}

// A fragment nested in another one was looked up in the catalog that owns the outer one, and so are its resources.
const EnclosingFragmentOwner = createContext<string | undefined>(undefined);

/** A fragment whose scope is still loading waits in a neutral note: nothing has gone wrong yet. */
const FragmentStandIn = ({ error }: { error?: FragmentError }) => {
	const message = getFragmentErrorMessage(error);
	if (error?.reason === "scope-not-ready" && error.state === "loading")
		return (
			<div className="mb-[0.2em] rounded-lg border border-dashed border-secondary-border px-4 py-3 text-muted">
				{message}
			</div>
		);
	return <AlertError error={{ message }} title={t("fragment-render-error")} />;
};

const Fragment = (props: FragmentProps) => {
	const { id, type, owner, material, reference, content, error, isPrint } = props;
	const lookupCatalog = useContext(EnclosingFragmentOwner);
	const contents = useMemo(() => Renderer(content, { components: getComponents() }, isPrint), [content, isPrint]);

	return content ? (
		<ResourceService.Provider
			articleCatalog={lookupCatalog}
			articleScope={getFragmentScope(type)}
			id={id}
			provider="fragment"
		>
			<EnclosingFragmentOwner.Provider value={owner}>
				<BlockFrame asChild>
					<div
						className={fragmentClassName}
						data-component="fragment"
						data-fragment-id={id}
						data-iseditable={false}
						data-material-kind={material?.kind}
						data-material-owner={material?.owner}
						data-material-path={material?.path}
						data-material-reference-id={reference?.id}
						data-material-reference-looked-up-in={reference?.lookedUpIn}
						data-material-reference-scope={reference ? (reference.scope ?? "") : undefined}
					>
						{contents}
					</div>
				</BlockFrame>
			</EnclosingFragmentOwner.Provider>
		</ResourceService.Provider>
	) : (
		<FragmentStandIn error={error} />
	);
};

export default Fragment;
