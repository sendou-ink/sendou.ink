// twin-of: plus.suggestions.tsx@4717493fcce0

import type { JSX } from "@solidjs/web";
import type { MetaFunction } from "react-router";
import { For, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { Catcher } from "~/components/Catcher";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { SquarePen, Trash } from "~/components/icons/lucide";
import { NoteAvatar } from "~/components/NoteAvatar";
import { RelativeTime } from "~/components/RelativeTime";
import type { Tables } from "~/db/tables";
import { useUser } from "~/features/auth/core/user";
import type * as PlusSuggestionRepository from "~/features/plus-suggestions/PlusSuggestionRepository.server";
import { plusSuggestionCommentPage } from "~/features/plus-suggestions/plus-suggestions-urls";
import {
	isVotingActive,
	nextNonCompletedVoting,
} from "~/features/plus-voting/core";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { hasPermission } from "~/modules/permissions/utils";
import {
	useSearchParam,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import { metaTags, ogPageImage, type SerializeFrom } from "~/utils/remix";
import type { loader } from "../loaders/plus.suggestions.server";
import type { PlusTier } from "../plus-suggestions-constants";
import { editSuggestionFormSchema } from "../plus-suggestions-schemas";
import {
	PLUS_TIER_PARAMS,
	type PlusTierParam,
	plusSuggestionsSearchParams,
} from "../plus-suggestions-search-params";
import {
	canAddCommentToSuggestionFE,
	canSuggestNewUser,
} from "../plus-suggestions-utils";
import styles from "./plus.suggestions.module.css";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Plus Server suggestions",
		ogTitle: "Plus Server suggestions",
		description:
			"This season's suggestions to the Plus Server (+1, +2 and +3).",
		image: ogPageImage("plus"),
		location: args.location,
	});
};

export type PlusSuggestionsLoaderData = SerializeFrom<typeof loader>;

export default function PlusSuggestionsPage(props: { children?: JSX.Element }) {
	const data = useLoaderData<PlusSuggestionsLoaderData>();
	const [params, setSearchParams] = useSearchParamsTyped(
		plusSuggestionsSearchParams,
	);
	const user = useUser();
	const tierVisible = () => data.tier;

	const handleTierChange = (tier: PlusTierParam) => {
		setSearchParams({ tier });
	};

	return (
		<Show
			when={nextNonCompletedVoting(new Date())}
			fallback={
				<div class="text-center text-lighter text-sm">
					Suggestions can't be made till next voting date is announced
				</div>
			}
		>
			{props.children}
			<EditSuggestionDialog suggestions={data.suggestions} />
			<div class={styles.container}>
				<div class="stack md">
					<SuggestedForInfo />
					{params().alert ? (
						<Alert variation="WARNING">
							You do not have permissions to suggest or suggesting is not
							possible right now
						</Alert>
					) : null}
					<div class="stack lg">
						<div
							class={[
								styles.topContainer,
								{
									[styles.topContainerCentered]: !canSuggestNewUser({
										user: user(),
										hasSuggestedThisMonth: data.summary.hasSuggested,
									}),
								},
							]}
						>
							<div class={styles.radios}>
								{PLUS_TIER_PARAMS.map((tierParam) => {
									const tier = Number(tierParam);

									return (
										<div class={styles.radioContainer}>
											<label for={tierParam} class={styles.radioLabel}>
												+{tier}{" "}
												<span class={styles.usersCount}>
													(
													{
														data.summary.suggestionCountsByTier[
															tier as PlusTier
														]
													}
													)
												</span>
											</label>
											<input
												id={tierParam}
												name="tier"
												type="radio"
												checked={tierVisible() === tier}
												onChange={() => handleTierChange(tierParam)}
												data-cy={`plus${tier}-radio`}
											/>
										</div>
									);
								})}
							</div>
						</div>
						<div class="stack lg">
							<For
								each={data.suggestions}
								keyed={(suggestion) =>
									`${suggestion.suggested.id}-${tierVisible()}`
								}
							>
								{(suggestion) => (
									<SuggestedUser
										suggestion={suggestion()}
										tier={tierVisible()}
									/>
								)}
							</For>
							{data.suggestions.length === 0 ? (
								<div class={[styles.suggestedInfoText, "text-center"]}>
									No suggestions yet
								</div>
							) : null}
						</div>
					</div>
				</div>
			</div>
		</Show>
	);
}

function SuggestedForInfo() {
	const data = useLoaderData<PlusSuggestionsLoaderData>();

	return (
		<Show when={data.summary.suggestedForTiers.length > 0}>
			<div class="stack md">
				{!isVotingActive() ? (
					<div class="stack horizontal md">
						<For each={data.summary.suggestedForTiers}>
							{(tier) => (
								<FormWithConfirm
									fields={[
										["_action", "DELETE_SUGGESTION_OF_THEMSELVES"],
										["tier", tier],
									]}
									dialogHeading={`Delete your suggestion to +${tier}? You won't appear in next voting.`}
								>
									<SendouButton
										size="small"
										variant="destructive"
										type="submit"
									>
										Delete
									</SendouButton>
								</FormWithConfirm>
							)}
						</For>
					</div>
				) : null}
			</div>
		</Show>
	);
}

function SuggestedUser(props: {
	suggestion: PlusSuggestionRepository.FindAllByMonthItem;
	tier: number;
}) {
	const data = useLoaderData<PlusSuggestionsLoaderData>();
	const user = useUser();
	const suggestedUserCard = useUserCardData(
		() => props.suggestion.suggested.id,
	);

	return (
		<div class="stack md">
			<div class={styles.suggestedUserInfo}>
				<h2 class={styles.suggestedUserHeading}>
					<UserCard userId={props.suggestion.suggested.id}>
						<span class={styles.suggestedUserTrigger}>
							<NoteAvatar
								sentiment={suggestedUserCard()?.privateNote?.sentiment}
							>
								<Avatar user={props.suggestion.suggested} size="md" />
							</NoteAvatar>
							<span class="truncate">
								{props.suggestion.suggested.username}
							</span>
						</span>
					</UserCard>
				</h2>
				{canAddCommentToSuggestionFE({
					user: user(),
					suggestions: data.suggestions,
					suggested: { id: props.suggestion.suggested.id },
					targetPlusTier: Number(props.tier),
				}) ? (
					<LinkButton
						class={styles.commentButton}
						size="small"
						variant="outlined"
						to={plusSuggestionCommentPage({
							tier: props.tier,
							userId: props.suggestion.suggested.id,
						})}
						prefetch="intent"
					>
						Comment
					</LinkButton>
				) : null}
			</div>
			<PlusSuggestionComments
				suggestion={props.suggestion}
				deleteButtonArgs={{
					suggested: props.suggestion.suggested,
					tier: String(props.tier),
				}}
			/>
		</div>
	);
}

export function PlusSuggestionComments(props: {
	suggestion: PlusSuggestionRepository.FindAllByMonthItem;
	deleteButtonArgs?: {
		tier: string;
		suggested: PlusSuggestionRepository.FindAllByMonthItem["suggested"];
	};
	defaultOpen?: true;
}) {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const [, setEditingSuggestionId] = useSearchParam(
		plusSuggestionsSearchParams,
		"editingSuggestionId",
	);

	return (
		<details open={props.defaultOpen} class="w-full">
			<summary class={styles.viewCommentsAction}>
				Comments ({props.suggestion.entries.length})
			</summary>
			<div class="stack sm mt-2">
				<For each={props.suggestion.entries} keyed={(entry) => entry.id}>
					{(entry) => (
						<fieldset class={styles.comment}>
							<legend>
								<UserCard userId={entry().author.id}>
									{entry().author.username}
								</UserCard>
							</legend>
							{entry().text}
							<div class="stack horizontal xs items-center">
								<span class={styles.commentTime}>
									<RelativeTime
										timestamp={databaseTimestampToDate(
											entry().createdAt,
										).getTime()}
									>
										{entry().createdAtRelative}
									</RelativeTime>
								</span>
								{entry().updatedAt ? (
									<span class="plus__edited-indicator">
										(
										<RelativeTime
											timestamp={databaseTimestampToDate(
												entry().updatedAt!,
											).getTime()}
										>
											edited
										</RelativeTime>
										)
									</span>
								) : null}
								{props.deleteButtonArgs &&
								hasPermission(entry(), "EDIT", user()) ? (
									<SendouButton
										class="plus__edit-button"
										icon={<SquarePen />}
										variant="minimal"
										aria-label={t("common:actions.edit")}
										onClick={() => setEditingSuggestionId(entry().id)}
									/>
								) : null}
								{props.deleteButtonArgs &&
								hasPermission(entry(), "DELETE", user()) ? (
									<CommentDeleteButton
										suggestionId={entry().id}
										tier={props.deleteButtonArgs.tier}
										suggestedUsername={
											props.deleteButtonArgs.suggested.username
										}
										isFirstSuggestion={
											props.suggestion.entries[0].id === entry().id
										}
									/>
								) : null}
							</div>
						</fieldset>
					)}
				</For>
			</div>
		</details>
	);
}

function CommentDeleteButton(props: {
	suggestionId: Tables["PlusSuggestion"]["id"];
	tier: string;
	suggestedUsername: string;
	isFirstSuggestion?: boolean;
}) {
	return (
		<FormWithConfirm
			fields={[
				["suggestionId", props.suggestionId],
				["_action", "DELETE_COMMENT"],
			]}
			dialogHeading={
				props.isFirstSuggestion
					? `Delete your suggestion of ${props.suggestedUsername} to +${props.tier}?`
					: `Delete your comment to ${props.suggestedUsername}'s +${props.tier} suggestion?`
			}
		>
			<SendouButton
				class={styles.deleteButton}
				icon={<Trash />}
				variant="minimal-destructive"
				aria-label="Delete comment"
			/>
		</FormWithConfirm>
	);
}

function EditSuggestionDialog(props: {
	suggestions: PlusSuggestionRepository.FindAllByMonthItem[];
}) {
	const { t } = useTranslation(["common"]);
	const [editingSuggestionId, setEditingSuggestionId] = useSearchParam(
		plusSuggestionsSearchParams,
		"editingSuggestionId",
	);

	const entry = () => {
		const id = editingSuggestionId();
		return typeof id === "number" ? findEntryById(props.suggestions, id) : null;
	};

	const handleClose = () => {
		setEditingSuggestionId(null);
	};

	return (
		<SendouDialog
			isOpen={Boolean(entry())}
			onClose={handleClose}
			heading={t("common:actions.edit")}
		>
			<Show when={entry()}>
				{(editedEntry) => (
					<SendouForm
						schema={editSuggestionFormSchema}
						defaultValues={{
							suggestionId: editedEntry().id,
							comment: editedEntry().text,
						}}
					>
						{({ FormField }) => <FormField name="comment" />}
					</SendouForm>
				)}
			</Show>
		</SendouDialog>
	);
}

function findEntryById(
	suggestions: PlusSuggestionRepository.FindAllByMonthItem[],
	id: number,
) {
	for (const suggestion of suggestions) {
		for (const entry of suggestion.entries) {
			if (entry.id === id) return entry;
		}
	}
	return null;
}

export const ErrorBoundary = Catcher;
