import t from "@ext/localization/locale/translate";
import { toast } from "@ui-kit/Toast";

/** A change of the readers' feedback that did not save: the reader of the portal, the editor and the GES admin see the same. */
export const toastNotSaved = () =>
	toast(t("quiz.footer.error-title"), { status: "error", icon: "triangle-alert", size: "md" });
