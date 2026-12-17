import Skeleton from "@components/Atoms/ImageSkeleton";
import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import { useGetResource } from "@core-ui/ContextServices/ResourceService/hooks/useGetResource";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import useIsClient from "@core-ui/hooks/useIsClient";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import BlockCommentView from "@ext/markdown/elements/comment/edit/components/View/BlockCommentView";
import DiagramError from "@ext/markdown/elements/diagrams/component/DiagramError";
import buildNavigationFromSpec from "@ext/markdown/elements/openApi/edit/logic/buildNavigationFromSpec";
import { collectRefsFromJson } from "@ext/markdown/elements/openApi/edit/logic/getAllRefs";
import OpenApiRenderBoundary from "@ext/markdown/elements/openApi/render/OpenApiRenderBoundary";
import {
	classifyResourceError,
	type OpenApiUserError,
	parseOpenApiText,
	presentOpenApiError,
	reportOpenApiRenderError,
	validateOpenApiSpec,
} from "@ext/markdown/elements/openApi/render/openApiErrors";
import buildOpenApiMessages from "@ext/markdown/elements/openApi/render/openApiMessages";
import { bundleOpenApiSpec, fetchOpenApiRefFiles } from "@ext/markdown/elements/openApi/render/resolveOpenApiRefs";
import type { OpenApiDiagnostic, OpenApiSpec } from "@gramax/openapi-viewer";
import { lazy, Suspense, useCallback, useMemo, useRef, useState } from "react";

const LazyOpenApiViewer = lazy(() => import("./OpenApiViewer"));

interface OpenApiProps {
	src?: string;
	showSchemas?: boolean;
	showInfo?: boolean;
	commentId?: string;
	isPrint?: boolean;
	isEditing?: boolean;
}

const OpenApi = (props: OpenApiProps) => {
	const { src = "", showSchemas = true, showInfo = true, commentId, isPrint, isEditing = false } = props;
	const [spec, setSpec] = useState<OpenApiSpec>();
	const [userError, setUserError] = useState<OpenApiUserError>();
	const [renderError, setRenderError] = useState<Error>();
	const [isLoaded, setIsLoaded] = useState(false);
	const specRef = useRef<OpenApiSpec>();
	// Loading external $refs is async and useGetResource does not serialize its calls: editing the spec in
	// the editor starts a new pass while the previous one is still waiting on the backend. Without this
	// counter the pass that finished last won, so a stale result could become the current one.
	const loadGeneration = useRef(0);
	const specTextRef = useRef("");
	const apiUrlCreator = useApiUrlCreator();
	const resourceService = ResourceService.value;
	// Every hook below must run unconditionally on every render (rules of hooks) -- these only gate the
	// JSX at the bottom and the one place a hook's own callback body needs to bail out (useGetResource).
	const hasServices = !!apiUrlCreator && !!resourceService;
	// The server cannot load the spec, so the block renders only after hydration; the spec loads meanwhile.
	const isClient = useIsClient();
	const navigation = useMemo(() => spec && JSON.stringify(buildNavigationFromSpec(spec)), [spec]);

	const reportRenderError = useCallback(
		(error: Error, phase = "render", diagnostics: OpenApiDiagnostic[] = []) => {
			setRenderError(error);
			reportOpenApiRenderError(error, phase, {
				path: src,
				spec: specRef.current,
				specText: specTextRef.current,
				diagnostics,
			});
		},
		[src],
	);

	useGetResource(
		async (buffer, resourceError) => {
			if (!hasServices) return;
			const generation = ++loadGeneration.current;
			const superseded = () => generation !== loadGeneration.current;
			const failed = (issue: OpenApiUserError) => {
				setUserError(issue);
				setRenderError(undefined);
				setIsLoaded(true);
			};
			try {
				const resourceIssue = classifyResourceError(resourceError, buffer, src);
				if (resourceIssue) {
					failed(resourceIssue);
					return;
				}
				const text = buffer.toString();
				specTextRef.current = text;
				const parsed = parseOpenApiText(text, src);
				if (parsed.error) {
					failed(parsed.error);
					return;
				}
				const refs = collectRefsFromJson(parsed.spec);
				const resolvedSpec = refs.length
					? bundleOpenApiSpec(src, parsed.spec, await fetchOpenApiRefFiles(apiUrlCreator, src, text))
					: parsed.spec;
				if (superseded()) return;
				const structureError = validateOpenApiSpec(resolvedSpec, src);
				if (structureError) {
					failed(structureError);
					return;
				}

				specRef.current = resolvedSpec;
				setSpec(resolvedSpec);
				setUserError(undefined);
				setRenderError(undefined);
				setIsLoaded(true);
			} catch (error) {
				// Adapter-core interaction (ref bundling, structure validation, a non-syntax parse failure) --
				// a renderer bug (D), not something the reader/author can fix. Never leave the block spinning.
				if (superseded()) return;
				setUserError(undefined);
				reportRenderError(error instanceof Error ? error : new Error(String(error)), "load");
				setIsLoaded(true);
			}
		},
		src,
		undefined,
		undefined,
		isPrint,
	);

	if (!isClient || !hasServices) return null;

	const presentedError = userError && presentOpenApiError(userError);
	const errorBlock = presentedError ? (
		<DiagramError
			error={{ message: presentedError.message, stack: presentedError.details }}
			title={presentedError.title}
		/>
	) : renderError ? (
		<DiagramError
			error={{ message: t("openApi.errors.runtimeMessage") }}
			title={t("openApi.errors.runtimeTitle")}
		/>
	) : null;

	return (
		<div data-testid="open-api" data-toc-items={errorBlock ? undefined : navigation}>
			{errorBlock ? (
				errorBlock
			) : (
				<BlockFrame asChild>
					<div className="openapi-block">
						<BlockCommentView commentId={commentId}>
							<Skeleton height="8em" isLoaded={isLoaded} width="100%">
								<Suspense
									fallback={
										<div className={cn("flex", "place-content-center")}>
											<SpinnerLoader height={75} width={75} />
										</div>
									}
								>
									<OpenApiRenderBoundary onError={reportRenderError} resetKey={spec}>
										<LazyOpenApiViewer
											hideInfo={!showInfo}
											hideSchemas={!showSchemas}
											isPrint={isPrint}
											messages={buildOpenApiMessages()}
											onError={reportRenderError}
											onRendered={() => setRenderError(undefined)}
											showDiagnostics={isEditing && !isPrint}
											showErrorShell={false}
											spec={spec ?? {}}
										/>
									</OpenApiRenderBoundary>
								</Suspense>
							</Skeleton>
						</BlockCommentView>
					</div>
				</BlockFrame>
			)}
		</div>
	);
};

export default OpenApi;
