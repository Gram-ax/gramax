import DateUtils from "@core-ui/utils/dateUtils";
import type { NotificationItem, NotificationReason } from "@ext/enterprise/notifications/center/types";
import t, { pluralize, type TranslationKey } from "@ext/localization/locale/translate";

const HEADINGS: Record<string, TranslationKey> = {
	"article.changed": "notifications.center.heading.article-changed",
	"catalog.created": "notifications.center.heading.catalog-created",
	subscribed: "notifications.center.heading.subscribed",
	"mention.article": "notifications.center.heading.mention-article",
	"mention.comment": "notifications.center.heading.mention-comment",
	"comment.new": "notifications.center.heading.comment-new",
	"comment.reply": "notifications.center.heading.comment-reply",
	"review.assigned": "notifications.center.heading.review-assigned",
	"review.approved": "notifications.center.heading.review-approved",
	"review.merged": "notifications.center.heading.review-merged",
};

const REASONS: Record<NotificationReason, TranslationKey> = {
	addressee: "notifications.center.reason.addressee",
	mentioned: "notifications.center.reason.mentioned",
	participant: "notifications.center.reason.participant",
	author: "notifications.center.reason.author",
	reviewer: "notifications.center.reason.reviewer",
	owner: "notifications.center.reason.owner",
	article_subscription: "notifications.center.reason.article_subscription",
	section_subscription: "notifications.center.reason.section_subscription",
	catalog_subscription: "notifications.center.reason.catalog_subscription",
	branch_subscription: "notifications.center.reason.branch_subscription",
};

const articlesCount = (count: number) =>
	pluralize(count, {
		one: t("notifications.center.articles.one"),
		few: t("notifications.center.articles.few"),
		many: t("notifications.center.articles.many"),
	});

export const headingOf = (item: NotificationItem): string => {
	const title = item.title;
	if (item.type === "article.changed" && item.objectsCount > 1)
		return t("notifications.center.heading.article-changed-many", {
			title,
			count: articlesCount(item.objectsCount),
		});
	if (item.type === "branch.changed")
		return t("notifications.center.heading.branch-changed", {
			title: item.branch ?? title,
			count: articlesCount(item.objectsCount),
		});
	const key = HEADINGS[item.type];
	return key ? t(key, { title }) : title;
};

export const reasonOf = (item: NotificationItem): string => {
	if (item.reason === "addressee" && item.type === "broadcast")
		return t("notifications.center.reason.addressee-broadcast");
	return t(REASONS[item.reason], { catalog: item.catalogTitle ?? "" });
};

const dueOf = (item: NotificationItem): string | undefined =>
	item.requirementState === "pending" && item.dueAt
		? t("notifications.center.due", {
				date: DateUtils.formatDate(item.dueAt, { day: "2-digit", month: "2-digit" }),
			})
		: undefined;

export const metaOf = (item: NotificationItem): string =>
	[item.actor, dueOf(item) ?? item.catalogTitle].filter(Boolean).join(" · ");
