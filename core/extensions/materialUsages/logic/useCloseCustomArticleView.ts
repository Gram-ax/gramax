import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import AgentSkillService from "@ext/agent/components/skills/AgentSkillService";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import FragmentUpdateService from "@ext/markdown/elements/fragment/edit/components/FragmentUpdateService";
import FragmentService from "@ext/markdown/elements/fragment/edit/components/Tab/FragmentService";
import TemplateService from "@ext/templates/components/TemplateService";
import { useCallback } from "react";

export const useCloseCustomArticleView = () => {
	const apiUrlCreator = useApiUrlCreator();
	const { selectedID: selectedSkillId } = AgentSkillService.value;
	const { selectedID: selectedFragmentId } = FragmentService.value;
	const { selectedID: selectedTemplateId } = TemplateService.value;

	return useCallback(() => {
		if (!selectedSkillId && !selectedFragmentId && !selectedTemplateId) return;
		const close = () => {
			for (const service of [AgentSkillService, FragmentService, TemplateService]) {
				service.closeItem({ refresh: false });
			}
		};
		if (!selectedFragmentId) {
			close();
			return;
		}
		void (async () => {
			try {
				await FragmentUpdateService.updateContent(selectedFragmentId, apiUrlCreator);
			} catch (error) {
				ErrorConfirmService.notify(
					error instanceof DefaultError
						? error
						: new DefaultError(null, error, { errorCode: ErrorCode.CommandFailed }),
				);
			} finally {
				close();
			}
		})();
	}, [apiUrlCreator, selectedFragmentId, selectedSkillId, selectedTemplateId]);
};
