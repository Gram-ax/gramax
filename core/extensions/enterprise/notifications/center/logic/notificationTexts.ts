import { ALL_ROLES, getRoleName, type RoleId } from "@ext/enterprise/components/admin/settings/components/roles/Access";
import type { NotificationItem, NotificationMessage } from "@ext/enterprise/notifications/center/types";
import t, { type TranslationKey } from "@ext/localization/locale/translate";

const HEADINGS: Record<string, TranslationKey> = {
	"article.changed": "notifications.center.heading.article-changed",
	"catalog.created": "notifications.center.heading.catalog-created",
	"mention.article": "notifications.center.heading.mention-article",
	"mention.comment": "notifications.center.heading.mention-comment",
	"comment.new": "notifications.center.heading.comment-new",
	"comment.reply": "notifications.center.heading.comment-reply",
	"review.assigned": "notifications.center.heading.review-assigned",
	"review.approved": "notifications.center.heading.review-approved",
	"review.merged": "notifications.center.heading.review-merged",
};

const messageOf = (message: NotificationMessage | undefined, fallback?: string) => {
	if (!message) return fallback;
	const values = { ...message.values };
	if (message.key.startsWith("catalog-invitation.")) {
		for (const field of ["role", "previous"]) {
			const role = values[field] as RoleId;
			if (ALL_ROLES.includes(role)) values[field] = getRoleName(role);
		}
	}
	const translated = t(message.key as TranslationKey, values);
	return typeof translated === "string" && translated !== message.key ? translated : fallback;
};

export const descriptionOf = (item: NotificationItem) => {
	if (item.templates?.textParts?.length) {
		const parts = item.templates.textParts.map((part) => messageOf(part));
		return parts.every(Boolean) ? parts.join(" ") : item.text;
	}
	return messageOf(item.templates?.text, item.text);
};

export const headingOf = (item: NotificationItem): string => {
	const title = messageOf(item.templates?.title, item.title);
	if (item.type === "article.changed" && (item.scope || item.objectsCount > 1)) {
		const key = item.scope === "section" ? "section-changed" : "article-changed-many";
		return t(`notifications.center.heading.${key}`, { title });
	}
	if (item.type === "branch.changed")
		return t("notifications.center.heading.branch-changed", {
			title: item.branch ?? title,
		});
	const key = HEADINGS[item.type];
	return key ? t(key, { title }) : title;
};

export const metaOf = (item: NotificationItem): string => [item.actor, item.catalogTitle].filter(Boolean).join(" · ");
