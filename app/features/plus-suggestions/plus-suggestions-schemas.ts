import * as v from "valibot";
import { idConstant, selectDynamic, textArea, userSearch } from "~/form/fields";
import { PLUS_SUGGESTION } from "./plus-suggestions-constants";

export const followUpCommentFormSchema = v.object({
	tier: idConstant(),
	suggestedId: idConstant(),
	comment: textArea({
		label: "labels.comment",
		maxLength: PLUS_SUGGESTION.FOLLOW_UP_COMMENT_MAX_LENGTH,
	}),
});

const suggestionTextFormFieldSchema = textArea({
	label: "labels.comment",
	maxLength: PLUS_SUGGESTION.TEXT_MAX_LENGTH,
});

export const newSuggestionFormSchema = v.object({
	tier: selectDynamic({ label: "labels.plusTier" }),
	userId: userSearch({ label: "labels.user" }),
	comment: suggestionTextFormFieldSchema,
});

export const editSuggestionFormSchema = v.object({
	suggestionId: idConstant(),
	comment: suggestionTextFormFieldSchema,
});
