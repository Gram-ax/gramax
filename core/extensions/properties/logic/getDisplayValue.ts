import DateUtils from "@core-ui/utils/dateUtils";
import t from "@ext/localization/locale/translate";
import getComponents from "@ext/markdown/core/render/components/getComponents/getComponents";
import Renderer from "@ext/markdown/core/render/components/Renderer";
import { getInputComponent } from "@ext/properties/components/Helpers/CustomInputRenderer";
import { PropertyTypes } from "@ext/properties/models";
import type { JSONContent } from "@tiptap/core";

const getDisplayValue = (type: PropertyTypes, value: string[] | string, isExists: boolean = false) => {
	if (type === PropertyTypes.blockMd && value?.[0])
		return Renderer(value[0] as unknown as JSONContent, { components: getComponents() });
	if (type === PropertyTypes.flag) return isExists ? t("yes") : t("no");
	if (!getInputComponent(type)) return Array.isArray(value) ? value.join(", ") : value;

	if (type === PropertyTypes.date) {
		const date = Array.isArray(value) ? value[0] : value;
		if (!date) return "";
		return DateUtils.formatDate(date);
	}

	return Array.isArray(value) ? value.join(", ") : value;
};

export default getDisplayValue;
