import * as v from "valibot";
import { ServerConfig } from "~/config.server";
import * as ChatRoomResolver from "~/features/chat/ChatRoomResolver.server";
import { DEFAULT_MAX_BODY_BYTES, readBodyWithin } from "~/form/parse.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { logger } from "~/utils/logger";
import * as Daily from "../core/Daily.server";
import * as VoicePresence from "../core/VoicePresence.server";
import * as VoiceRepository from "../VoiceRepository.server";
import { VOICE_NETWORK_QUALITY_STATES } from "../voice-constants";

const participantSchema = v.object({
	room: v.string(),
	user_id: v.nullish(v.string()),
	session_id: v.string(),
});

const eventSchema = v.variant("type", [
	v.object({
		type: v.literal("participant.joined"),
		payload: participantSchema,
	}),
	v.object({
		type: v.literal("participant.left"),
		payload: v.object({
			...participantSchema.entries,
			joined_at: v.number(),
			duration: v.number(),
			networkQualityState: v.optional(
				v.fallback(v.picklist(VOICE_NETWORK_QUALITY_STATES), "unknown"),
			),
		}),
	}),
]);

export const POST = defineHandler(async ({ request }) => {
	// the signature covers the raw body, which a parsed one can't reproduce
	const body = await readBodyWithin(request, DEFAULT_MAX_BODY_BYTES);
	const rawBody = await body.text();
	const secret = ServerConfig.daily.webhookSecret;

	// Daily checks a new webhook endpoint with `{"test":"test"}` and needs a 200
	const parsed = v.safeParse(eventSchema, safeJsonParse(rawBody));
	if (!parsed.success || !secret) return null;

	const isSigned = Daily.isValidWebhookSignature({
		rawBody,
		timestamp: request.headers.get("X-Webhook-Timestamp") ?? "",
		signature: request.headers.get("X-Webhook-Signature") ?? "",
		secret,
	});
	if (!isSigned) {
		throw new Response(null, { status: 401 });
	}

	const event = parsed.output;
	const chatRoomId = Daily.chatRoomIdFromRoomName(event.payload.room);
	const userId = Number(event.payload.user_id);
	if (chatRoomId === null || !Number.isInteger(userId)) return null;

	if (event.type === "participant.left") {
		await VoiceRepository.updateFromLeftWebhook({
			dailySessionId: event.payload.session_id,
			durationSeconds: Math.round(event.payload.duration),
			networkQualityState: event.payload.networkQualityState ?? null,
			leftAt: Temporal.Instant.fromEpochMilliseconds(
				Math.round(event.payload.joined_at + event.payload.duration) * 1000,
			),
		});
	}

	const room = await ChatRoomResolver.resolve(chatRoomId);
	if (!room) {
		logger.warn(`Voice webhook for unknown chat room ${chatRoomId}`);
		return null;
	}

	if (event.type === "participant.joined") {
		VoicePresence.add(room, userId);
		return null;
	}

	// the leftover connection of a page that was refreshed leaves after the user is already back
	const hasRejoined = await VoiceRepository.hasOtherConnectedSession({
		roomId: chatRoomId,
		userId,
		dailySessionId: event.payload.session_id,
	});
	if (!hasRejoined) VoicePresence.remove(room, [userId]);

	return null;
});

function safeJsonParse(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}
