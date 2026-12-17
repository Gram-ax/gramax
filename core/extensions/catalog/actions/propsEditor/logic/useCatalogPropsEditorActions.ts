import type { CatalogNamesInUse } from "@app/commands/catalog/getBrotherFileNames";
import { useRouter } from "@core/Api/useRouter";
import Path from "@core/FileProvider/Path/Path";
import type { ReservedCatalogName } from "@core/FileStructue/Catalog/CatalogRegistry";
import { type PortalSettings, resolvePortalProps, toPortalProps } from "@core/FileStructue/Catalog/portalProps";
import { useEditLfsOptions } from "@core/GitLfs/hooks/useEditLfsOptions";
import { customLfsExclude } from "@core/GitLfs/logic/autoLfsAttachments";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import CatalogLogoService from "@core-ui/ContextServices/CatalogLogoService/Context";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type { LogoState } from "@ext/catalog/actions/propsEditor/components/UploadCatalogLogo";
import type { FormData } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import getCatalogEditProps from "@ext/catalog/actions/propsEditor/logic/getCatalogEditProps";
import type CatalogEditProps from "@ext/catalog/actions/propsEditor/model/CatalogEditProps";
import {
	getLogoEmoji,
	isLogoEmoji,
	isLogoIcon,
	makeLogoEmoji,
	makeLogoIcon,
	parseLogoIcon,
} from "@ext/catalog/logo/catalogLogoIcon";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import tryOpenMergeConflict from "@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import type { LfsAutoAttachmentsDialogProps } from "@ext/git/actions/Sync/components/LfsAutoAttachmentsDialog";
import {
	requestAttachmentsMigrationStats,
	requestEnableAutoLfsAttachments,
} from "@ext/git/actions/Sync/logic/autoLfsAttachmentsRequests";
import {
	getCatalogSettingsChanges,
	type PublishCatalogSettingsDialogProps,
} from "@ext/git/core/GitPublish/PublishCatalogSettingsDialog";
import { usePublishBlockedReason } from "@ext/git/core/GitPublish/usePublishBlockedReason";
import type { IconPickerColor } from "@ext/markdown/elements/icon/edit/components/IconPicker/IconPicker";
import type { IconEditorProps } from "@ext/markdown/elements/icon/edit/model/types";
import { useIsRepoOk } from "@ext/storage/logic/utils/useStorage";
import Theme from "@ext/Theme/Theme";
import { useCallback, useEffect, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";

const logoToFormState = (logo: string, fallback: string): LogoState => {
	if (!logo) return null;
	if (isLogoIcon(logo)) {
		const { code, color } = parseLogoIcon(logo);
		return { type: "icon", code, color: (color ?? null) as IconPickerColor };
	}
	if (isLogoEmoji(logo)) return { type: "emoji", emoji: getLogoEmoji(logo) };
	return fallback ? { type: "file", preview: fallback, content: undefined, file: null } : null;
};

type ExtendedCatalogEditProps = Omit<CatalogEditProps, "logo" | "logo_dark" | "lfs" | "portal"> & {
	icons: { name: string; content: string; size: number; type: string }[];
	logo?: {
		light?: LogoState;
		dark?: LogoState;
	};
	lfs?: { patterns?: string[]; lazy?: boolean; auto?: boolean; exclude?: string[] };
	portal: PortalSettings;
};

interface UseCatalogPropsEditorActionsReturn {
	allCatalogNames: string[];
	reservedCatalogNames: ReservedCatalogName[];
	open: boolean;
	setOpen: (value: boolean) => void;
	getOriginalProps: () => Promise<ExtendedCatalogEditProps>;
	onSubmit: (newProps: ExtendedCatalogEditProps, defaultValues: ExtendedCatalogEditProps) => Promise<void>;
	isLoading: boolean;
	error: string | null;
	onToggleAutoLfs: (form: UseFormReturn<FormData>) => (next: boolean) => void;
	autoLfsChecking: boolean;
	/** Whether the last read of the catalog's LFS state answered. While it did not, the form's `lfs` is a zod default. */
	lfsKnown: boolean;
}

export const useCatalogPropsEditorActions = (onClose: () => void): UseCatalogPropsEditorActionsReturn => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const catalogProps = useCatalogPropsStore((state) => state, "shallow");
	const logicPath = useArticlePropsStore((s) => s.data.logicPath);
	const { darkLogo, lightLogo, refreshState, refreshLogo } = CatalogLogoService.value();
	const router = useRouter();
	const isRepoOk = useIsRepoOk();
	// The settings window sits on the import path of SyncService: the network watcher, which imports SyncService, must stay
	// out of it, so the offer to publish leaves the offline check to the publish itself.
	const canPublish = !usePublishBlockedReason() && isRepoOk;

	const [open, setOpenInner] = useState(true);
	const autoLfsModalId = useRef<string | null>(null);
	const [autoLfsChecking, setAutoLfsChecking] = useState(false);
	const autoLfsCheckingRef = useRef(false);
	const [allCatalogNames, setAllCatalogNames] = useState<string[]>([]);
	const [reservedCatalogNames, setReservedCatalogNames] = useState<ReservedCatalogName[]>([]);
	const [isLoading, setIsLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [lfsKnown, setLfsKnown] = useState(false);

	const { getLfsOptions, updateLfsOptions, allowed: allowedEditLfsOptions } = useEditLfsOptions();

	const getOriginalProps = useCallback(async (): Promise<ExtendedCatalogEditProps> => {
		const apiUrlCreator = getApiUrlCreator();
		const res = await FetchService.fetch(apiUrlCreator.getCustomIconsList());
		const { logo, logo_dark, lfs: _autoLfs, ...baseProps } = getCatalogEditProps(catalogProps.data);
		const portal = resolvePortalProps(catalogProps.data.portal);
		if (!res.ok) {
			setLfsKnown(false);
			return { ...baseProps, portal, icons: [] };
		}
		const icons = (await res.json()) ?? [];

		const lfsOptions = allowedEditLfsOptions ? await getLfsOptions() : null;
		// `getLfsOptions` answers `null` on a failed read, which is indistinguishable from "no masks" —
		// blessing that as `[]` would make the next Save strip every `filter=lfs` mask. Drop the key instead.
		const lfsUnknown = allowedEditLfsOptions && !lfsOptions;
		setLfsKnown(!lfsUnknown);
		const lfs = {
			patterns: lfsOptions?.patterns ?? [],
			lazy: lfsOptions?.lazy ?? true,
			auto: catalogProps.data?.lfs?.auto ?? false,
			// Only what this catalog adds: the defaults hold for every catalog and the editor shows them
			// locked, so a copy stored back would be the one thing able to drift from them.
			exclude: customLfsExclude(catalogProps.data?.lfs?.exclude),
		};

		return {
			...baseProps,
			portal,
			logo: {
				light: logoToFormState(logo, lightLogo),
				dark: logoToFormState(logo_dark, darkLogo),
			},
			icons: icons.map((icon: IconEditorProps) => ({
				name: icon.code,
				content: icon.svg,
				size: icon.size,
				type: "image/svg+xml",
			})),
			filterProperty: baseProps.filterProperty
				? baseProps.properties?.find((p) => p.name === baseProps.filterProperty)?.name
				: null,
			...(lfsUnknown ? {} : { lfs }),
		};
	}, [catalogProps.data, allowedEditLfsOptions, getLfsOptions, lightLogo, darkLogo, getApiUrlCreator]);

	const fetchCatalogNames = useCallback(async () => {
		const apiUrlCreator = getApiUrlCreator();
		try {
			const response = await FetchService.fetch(apiUrlCreator.getCatalogBrotherFileNames());
			if (!response.ok) {
				throw new Error(`Failed to fetch catalog names: ${response.statusText}`);
			}
			const { names, reserved }: CatalogNamesInUse = await response.json();
			setAllCatalogNames(names);
			setReservedCatalogNames(reserved);
			setError(null);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Unknown error occurred");
		}
	}, [getApiUrlCreator]);

	useEffect(() => {
		void fetchCatalogNames();
	}, [fetchCatalogNames]);

	const setOpen = useCallback(
		(value: boolean) => {
			if (value) setError(null);
			setOpenInner(value);
			if (!value) onClose?.();
		},
		[onClose],
	);

	const buildNewPath = useCallback(
		(newCatalogProps: ClientCatalogProps) => {
			const basePathName = new Path(newCatalogProps.link.pathname);
			const { filePath } = RouterPathProvider.parseItemLogicPath(new Path(logicPath));
			const isNewPath = RouterPathProvider.isEditorPathname(new Path(router.path).removeExtraSymbols);

			return isNewPath
				? RouterPathProvider.updatePathnameData(basePathName, { filePath }).value
				: Path.join(basePathName.value, ...filePath);
		},
		[router.path, logicPath],
	);

	const deleteIcons = useCallback(
		async (icons: { name: string; content: string }[], initialIcons: { name: string; content: string }[]) => {
			const apiUrlCreator = getApiUrlCreator();
			await initialIcons.forEachAsync(async (icon) => {
				if (icons.some((i) => i.content === icon.content)) return;
				await FetchService.fetch(apiUrlCreator.deleteCustomIcon(icon.name));
			});
		},
		[getApiUrlCreator],
	);

	const uploadIcons = useCallback(
		async (icons: { name: string; content: string }[]) => {
			const apiUrlCreator = getApiUrlCreator();
			await icons.forEachAsync(async (icon) => {
				await FetchService.fetch(
					apiUrlCreator.createCustomIcon(),
					JSON.stringify({
						code: new Path(icon.name).name,
						svg: icon.content,
					}),
				);
			});
		},
		[getApiUrlCreator],
	);

	const updateLogoFiles = useCallback(
		async (
			logoData: ExtendedCatalogEditProps["logo"],
			originalLogoName: string,
			originalLogoDarkName: string,
			catalogName: string,
		): Promise<{ logo?: string; logo_dark?: string }> => {
			const apiUrlCreator = getApiUrlCreator();
			const result: { logo?: string; logo_dark?: string } = {};

			const isUnchangedFileLogo = (state: LogoState): boolean =>
				state?.type === "file" && !state.content && !state.file;

			// Light and dark logos are separate files: one name for both makes the second upload
			// overwrite the first, and every catalog then shows the same logo in both themes.
			const getLogo = async (state: LogoState, theme: Theme): Promise<string> => {
				if (state.type === "icon") return makeLogoIcon(state.code, state.color);
				if (state.type === "emoji") return makeLogoEmoji(state.emoji);

				const ext = state.file?.name.split(".").pop() ?? "svg";
				const fileName = theme === Theme.dark ? `logo_dark.${ext}` : `logo.${ext}`;
				if (state.content) {
					await FetchService.fetch(apiUrlCreator.updateCatalogLogo(catalogName, fileName), state.content);
				}
				return fileName;
			};

			const light = logoData?.light;
			const dark = logoData?.dark;
			const replacesLight = light !== undefined && !isUnchangedFileLogo(light);
			const replacesDark = dark !== undefined && !isUnchangedFileLogo(dark);

			// One request for both themes: a file the two themes share goes only when both are replaced.
			const themesToDelete = [
				replacesLight && originalLogoName && Theme.light,
				replacesDark && originalLogoDarkName && Theme.dark,
			].filter((theme): theme is Theme => Boolean(theme));
			if (themesToDelete.length) {
				await FetchService.fetch(apiUrlCreator.deleteCatalogLogo(catalogName, themesToDelete));
			}

			if (replacesLight) result.logo = light ? await getLogo(light, Theme.light) : "";
			if (replacesDark) result.logo_dark = dark ? await getLogo(dark, Theme.dark) : "";

			return result;
		},
		[getApiUrlCreator],
	);

	const onSubmit = useCallback(
		async (newProps: ExtendedCatalogEditProps, defaultValues: ExtendedCatalogEditProps) => {
			const apiUrlCreator = getApiUrlCreator();
			const originalProps: ExtendedCatalogEditProps = await getOriginalProps();

			const mergedProps = {
				...originalProps,
				...newProps,
			};

			const { logo: logoFormData, icons, lfs, portal, ...restMergedProps } = mergedProps;

			// `getOriginalProps` omits `lfs` when it could not read the catalog's real LFS state, and the
			// schema's zod default then fills that gap with empty lists — saving those would strip every mask.
			// Both samples must carry it: `defaultValues` came from the mount fetch, `originalProps` from this one.
			const lfsSavable = Boolean(originalProps.lfs && defaultValues.lfs);

			setIsLoading(true);
			setError(null);

			try {
				await deleteIcons(icons, defaultValues.icons);
				await uploadIcons(icons);

				if (allowedEditLfsOptions && lfsSavable && lfs) {
					await updateLfsOptions({ patterns: lfs.patterns, lazy: lfs.lazy });
				}

				const logoProps = await updateLogoFiles(
					logoFormData,
					catalogProps.data.logo,
					catalogProps.data.logo_dark,
					catalogProps.data.name,
				);

				const propsToSend = {
					...restMergedProps,
					...logoProps,
					portal: toPortalProps(portal, catalogProps.data.portal),
					// `patterns` lives in `.gitattributes`; only the switch and its exclusions belong in props.
					...(lfsSavable ? { lfs: { auto: lfs?.auto ?? false, exclude: lfs?.exclude ?? [] } } : {}),
				};

				const response = await FetchService.fetch<ClientCatalogProps>(
					apiUrlCreator.updateCatalogProps(),
					JSON.stringify(propsToSend),
					MimeTypes.json,
				);

				if (!response.ok) {
					throw new Error(`Failed to update catalog props: ${response.statusText}`);
				}

				const newCatalogProps = await response.json();
				catalogProps.update(newCatalogProps);

				const newPath = buildNewPath(newCatalogProps);
				void router.pushPath(newPath);

				if (Object.keys(logoProps).length > 0) {
					await refreshState();
					await refreshLogo();
				}

				// The save may have renamed the catalog, so the publish goes to the name it returned. The files decide,
				// not the form: the LFS switch writes `.gitattributes` without making the form dirty.
				const publishUrlCreator = apiUrlCreator.fromNewArticlePath("", newCatalogProps.name);
				const files = canPublish ? await getCatalogSettingsChanges(publishUrlCreator) : [];
				// Replaces the settings window instead of following it: its close resets the modal stack later.
				if (files.length)
					ModalToOpenService.setValue<PublishCatalogSettingsDialogProps>(ModalToOpen.PublishCatalogSettings, {
						apiUrlCreator: publishUrlCreator,
						files,
					});
				else setOpen(false);
			} catch (err) {
				setError(err instanceof Error ? err.message : "Unknown error occurred");
			} finally {
				setIsLoading(false);
			}
		},
		[
			getOriginalProps,
			buildNewPath,
			router,
			setOpen,
			deleteIcons,
			uploadIcons,
			allowedEditLfsOptions,
			updateLfsOptions,
			updateLogoFiles,
			catalogProps,
			refreshState,
			refreshLogo,
			getApiUrlCreator,
			canPublish,
		],
	);

	const settleAutoLfs = useCallback(
		(form: UseFormReturn<FormData>) => (enabled: boolean, mergeData?: MergeData, patterns?: string[]) => {
			// Turning it on is saved by the command itself, before the migration — so the form only
			// mirrors what is already on disk.
			if (enabled) form.setValue("lfs.auto", true, { shouldDirty: false });
			// The migration added masks to `.gitattributes` after this form read it, so the form's next Save
			// would `setAttrMany` them away. Union in what the command reports, keeping the user's order first.
			if (patterns) {
				const current = form.getValues("lfs.patterns") ?? [];
				const merged = [...new Set([...current, ...patterns])];
				form.setValue("lfs.patterns", merged, { shouldDirty: false });
			}
			if (autoLfsModalId.current) ModalToOpenService.removeModal(autoLfsModalId.current);
			autoLfsModalId.current = null;
			tryOpenMergeConflict({ mergeData });
		},
		[],
	);

	const onToggleAutoLfs = useCallback(
		(form: UseFormReturn<FormData>) => {
			const apiUrlCreator = getApiUrlCreator();
			return (next: boolean) => {
				// Turning it off is an ordinary form field — it saves with the rest of the form.
				if (!next) return form.setValue("lfs.auto", false, { shouldDirty: true });
				// Without a read there is no mask list, so the form drops its whole `lfs` block on Save —
				// the exclusions the user edits here would migrate files and then not persist. The switch
				// is disabled for the same reason; this is the guard behind it.
				if (!lfsKnown) return;
				// The dialog is what keeps this form open, so a second entry would orphan the first. The ref,
				// not the state, guards the window before the re-render lands.
				if (autoLfsModalId.current || autoLfsCheckingRef.current) return;
				autoLfsCheckingRef.current = true;
				setAutoLfsChecking(true);

				const exclude = form.getValues("lfs.exclude") ?? [];

				void (async () => {
					try {
						const stats = await requestAttachmentsMigrationStats(apiUrlCreator, exclude);
						// `FetchService` already told the user why; the switch stays off because nothing was saved.
						if (!stats) return;

						if (stats.added.length) {
							autoLfsModalId.current = ModalToOpenService.addModal<LfsAutoAttachmentsDialogProps>(
								// Pushed onto the stack, not set as its only entry: this form is itself a
								// `ModalToOpenService` modal, and `setValue` would replace the whole stack.
								ModalToOpen.LfsAutoAttachments,
								{ apiUrlCreator, exclude, stats, onSettled: settleAutoLfs(form) },
							);
							return;
						}

						// Nothing to append, so nothing to warn about — the same command just saves the setting.
						const { enabled, mergeData, patterns } = await requestEnableAutoLfsAttachments(
							apiUrlCreator,
							exclude,
						);
						settleAutoLfs(form)(enabled, mergeData, patterns);
					} catch (e) {
						// `FetchService` only reports responses it received; a network throw would be silent.
						ErrorConfirmService.notify(
							new DefaultError(null, e instanceof Error ? e : new Error(String(e)), {
								errorCode: ErrorCode.CommandFailed,
							}),
						);
					} finally {
						autoLfsCheckingRef.current = false;
						setAutoLfsChecking(false);
					}
				})();
			};
		},
		[settleAutoLfs, lfsKnown, getApiUrlCreator],
	);

	return {
		allCatalogNames,
		reservedCatalogNames,
		open,
		setOpen,
		getOriginalProps,
		onSubmit,
		isLoading,
		error,
		onToggleAutoLfs,
		autoLfsChecking,
		lfsKnown,
	};
};
