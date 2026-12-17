import Button from "@components/Atoms/Button/Button";
import { ButtonStyle } from "@components/Atoms/Button/ButtonStyle";
import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import FetchService from "@core-ui/ApiServices/FetchService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { useState } from "react";
import { useRouter } from "../../../logic/Api/useRouter";

interface CreateArticleProps {
	className?: string;
	data: ArticlePageData;
	onCreate?: () => void;
}

const CreateFirstArticle = (props: CreateArticleProps) => {
	const { className, onCreate } = props;
	const router = useRouter();
	const [isLoading, setIsLoading] = useState(false);
	const apiUrlCreator = useApiUrlCreator();
	const isReadOnly = PageDataContextService.value.conf.isReadOnly;
	const url = apiUrlCreator.createArticle(props.data.rootRef?.path);

	const onClickHandler = () => {
		setIsLoading(true);
		void FetchService.fetch(url).then(async (response) => {
			if (!response.ok) return void refreshPage();
			onCreate?.();
			void router.pushPath((await response.json()).pathname);
		});
		setIsLoading(false);
	};

	if (isReadOnly) return null;

	return (
		<Button buttonStyle={ButtonStyle.default} className={className} onClick={onClickHandler}>
			{isLoading ? <SpinnerLoader height={16} lineWidth={1.5} width={16} /> : <Icon icon="plus" size="em" />}
			<span>{t("article.create.title")}</span>
		</Button>
	);
};

export default CreateFirstArticle;
