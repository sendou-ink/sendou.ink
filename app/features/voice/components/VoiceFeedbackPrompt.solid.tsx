// twin-of: VoiceFeedbackPrompt.tsx@29b4f31561c8
import { createSignal, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Star } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { voiceClient } from "../voice-client";
import { VOICE_FEEDBACK_COMMENT_MAX_LENGTH } from "../voice-constants";
import { useVoiceSnapshot } from "../voice-hooks";
import styles from "./VoiceFeedbackPrompt.module.css";

const RATINGS = [1, 2, 3, 4, 5];

/** Asks how the call the user just left went, in the header's voice panel. */
export function VoiceFeedbackPrompt() {
	const snapshot = useVoiceSnapshot();

	return (
		<Show when={snapshot().pendingFeedback?.voiceSessionId} keyed>
			{(_voiceSessionId) => <FeedbackForm />}
		</Show>
	);
}

function FeedbackForm() {
	const { t } = useTranslation(["common"]);
	const [rating, setRating] = createSignal<number | null>(null);
	const [comment, setComment] = createSignal("");

	return (
		<div class={styles.feedback}>
			<span class="text-sm font-semi-bold">
				{t("common:chat.voice.feedback.question")}
			</span>
			<div class={styles.stars}>
				{RATINGS.map((value) => (
					<button
						type="button"
						class={[
							styles.star,
							{
								[styles.starSelected]: rating() !== null && value <= rating()!,
							},
						]}
						aria-label={t("common:chat.voice.feedback.rating", {
							rating: value,
						})}
						aria-pressed={rating() === value ? "true" : "false"}
						onClick={() => setRating(value)}
					>
						<Star size={18} />
					</button>
				))}
			</div>
			{rating() !== null ? (
				<textarea
					class={styles.comment}
					value={comment()}
					maxlength={VOICE_FEEDBACK_COMMENT_MAX_LENGTH}
					placeholder={t("common:chat.voice.feedback.comment")}
					onInput={(event) => setComment(event.currentTarget.value)}
				/>
			) : null}
			<div class={styles.actions}>
				{rating() !== null ? (
					<SendouButton
						size="small"
						onClick={() =>
							void voiceClient.submitFeedback({
								rating: rating()!,
								comment: comment().trim() || null,
							})
						}
					>
						{t("common:actions.submit")}
					</SendouButton>
				) : null}
				<SendouButton
					size="small"
					variant="minimal"
					onClick={() => voiceClient.dismissFeedback()}
				>
					{t("common:actions.dismiss")}
				</SendouButton>
			</div>
		</div>
	);
}
