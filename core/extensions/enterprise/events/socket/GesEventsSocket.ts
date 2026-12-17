import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { WebSocketClient, WebSocketMessageType } from "./WebSocketClient";

enum GesMessageType {
	ArticleNotification = "articleNotification",
	Notification = "notification",
	Invalidate = "invalidate",
}

type AnyMessageType = WebSocketMessageType | GesMessageType;

// GES released before /enterprise/ws/events knows only this path: switch once those are no longer supported.
const SOCKET_PATH = "/enterprise/ws/notifications";

export const NOTIFICATION_ITEM_EVENT = "item";
export const NOTIFICATION_REMINDER_EVENT = "reminder";
export const INVALIDATE_EVENT = "invalidate";

export type InvalidationScope = "permissions" | "workspace" | "catalogs";
export const ALL_INVALIDATION_SCOPES: InvalidationScope[] = ["permissions", "workspace", "catalogs"];

export interface NotificationMessage {
	type: GesMessageType.ArticleNotification;
	id: string;
	notificationId: number;
	articleTitle: string;
	articlePath: string;
	catalogName: string;
	previewText?: string;
	action: "created" | "updated";
	timestamp: number;
	author?: string;
}

interface WebSocketMessage {
	type: AnyMessageType;
	[key: string]: unknown;
}

type MessageHandler = (data: WebSocketMessage) => void;

export class GesEventsSocket extends WebSocketClient<WebSocketMessage> {
	private _auth: { token: string } | { service: string } | null = null;
	private _version: string | null = null;

	private readonly _messageHandlers: Record<AnyMessageType, MessageHandler> = {
		[WebSocketMessageType.ConnectionEstablished]: (data) => {
			addEvent("connectionEstablished", Level.Important);
			this._emit("connect", {});
			if (this._isNewVersion(data.version)) this._emit(INVALIDATE_EVENT, ALL_INVALIDATION_SCOPES);
		},
		[GesMessageType.ArticleNotification]: (data) => {
			addEvent("notificationReceived", Level.Internal, {
				notificationId: String(data.notificationId ?? ""),
				articleTitle: String(data.articleTitle ?? ""),
			});
			this._emit("notification", data);
		},
		[GesMessageType.Notification]: (data) => {
			this._emit(data.reminder ? NOTIFICATION_REMINDER_EVENT : NOTIFICATION_ITEM_EVENT, data.notification);
		},
		[GesMessageType.Invalidate]: (data) => {
			this._isNewVersion(data.version);
			this._emit(INVALIDATE_EVENT, data.scopes as InvalidationScope[]);
		},
	};

	// A version other than the last one seen also covers what GES changed while this client was away. GES gives none
	// until it has read all its data once.
	private _isNewVersion(version: unknown): boolean {
		if (typeof version !== "string") return false;
		const known = this._version;
		this._version = version;
		return known !== null && known !== version;
	}

	connect(gesUrl: string, token: string): void {
		this._auth = { token };
		this._connectToUrl(this._socketUrl(gesUrl));
	}

	connectAsService(gesUrl: string, serviceToken: string): void {
		this._auth = { service: serviceToken };
		this._connectToUrl(this._socketUrl(gesUrl));
	}

	private _socketUrl(gesUrl: string): string {
		return `${gesUrl.replace(/^http/, "ws")}${SOCKET_PATH}`;
	}

	protected _onConnected(): void {
		this._sendRaw({ type: "auth", ...this._auth });
	}

	protected _handleMessage(data: WebSocketMessage): void {
		this._messageHandlers[data.type]?.(data);
	}
}

export const gesEventsSocket = new GesEventsSocket();
