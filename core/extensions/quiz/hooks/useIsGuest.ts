import PageDataContextService from "@core-ui/ContextServices/PageDataContext";

export const useIsGuest = (): boolean => PageDataContextService.value.user.isGuest;
