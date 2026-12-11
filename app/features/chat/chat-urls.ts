import { chatSearchParams } from "./chat-search-params";

export const chatOpenedPage = ({
	pageUrl,
	roomId,
}: {
	pageUrl: string;
	roomId: number;
}) => chatSearchParams.href(pageUrl, { chat: roomId });

export const CHAT_CUSTOM_IMAGES_API_URL = "/api/chat/custom-images";
