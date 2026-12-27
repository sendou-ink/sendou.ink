/** Whether the key press belongs to an IME composition, e.g. the Enter confirming Japanese text. */
export function isComposing(
	event: Pick<KeyboardEvent, "isComposing" | "keyCode">,
) {
	// Safari reports the Enter that confirms the text as keyCode 229 after compositionend
	return event.isComposing || event.keyCode === 229;
}
