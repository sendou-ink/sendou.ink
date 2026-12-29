import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import { createMemo, For, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { Catcher } from "~/components/Catcher";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { SquarePen, Trash } from "~/components/icons/lucide";
import { RelativeTime } from "~/components/RelativeTime";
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
import { useUserCards } from "~/features/user-card/user-card-hooks";
import { SendouForm } from "~/form/SendouForm";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { hasPermission } from "~/modules/permissions/utils";
import {
	useLocationSearchParams,
	useSearchParam,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import { ogPageImage } from "~/utils/meta-tags";
import * as mutations from "../api/plus-suggestion-mutations";
import * as queries from "../api/plus-suggestion-queries";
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

export const route = defineFileRoute("/plus/suggestions", {
	preload: ({ location }) =>
		void queries.plusSuggestions(
			plusSuggestionsSearchParams.parse(new URLSearchParams(location.search))
				.tier,
		),
	info: { standalone: true },
});

type PlusSuggestionsData = Awaited<ReturnType<typeof queries.plusSuggestions>>;

export default function PlusSuggestionsPage(props: { children?: JSX.Element }) {
	const searchParams = useLocationSearchParams(plusSuggestionsSearchParams);
	const data = createMemo(() => queries.plusSuggestions(searchParams().tier));
	const deleteEntry = useMutation(mutations.deleteSuggestionEntry);
	const [params, setSearchParams] = useSearchParamsTyped(
		plusSuggestionsSearchParams,
	);
	const user = useUser();
	const tierVisible = () => data().tier;

	useUserCards(() =>
		data().suggestions.flatMap((suggestion) => [
			suggestion.suggested.id,
			...suggestion.entries.map((entry) => entry.author.id),
		]),
	);

	useMetaTags(() => ({
		title: "Plus Server suggestions",
		ogTitle: "Plus Server suggestions",
		description:
			"This season's suggestions to the Plus Server (+1, +2 and +3).",
		image: ogPageImage("plus"),
	}));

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
			<EditSuggestionDialog suggestions={data().suggestions} />
			<div class={styles.container}>
				<div class="stack md">
					<SuggestedForInfo
						suggestedForTiers={data().summary.suggestedForTiers}
					/>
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
										hasSuggestedThisMonth: data().summary.hasSuggested,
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
														data().summary.suggestionCountsByTier[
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
								each={data().suggestions}
								keyed={(suggestion) =>
									`${suggestion.suggested.id}-${tierVisible()}`
								}
							>
								{(suggestion) => (
									<SuggestedUser
										suggestion={suggestion()}
										suggestions={data().suggestions}
										tier={tierVisible()}
										onDeleteEntry={(entryId) => void deleteEntry(entryId)}
									/>
								)}
							</For>
							{data().suggestions.length === 0 ? (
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

function SuggestedForInfo(props: {
	suggestedForTiers: PlusSuggestionsData["summary"]["suggestedForTiers"];
}) {
	const deleteSuggestionOfSelf = useMutation(mutations.deleteSuggestionOfSelf);

	return (
		<Show when={props.suggestedForTiers.length > 0}>
			<div class="stack md">
				{!isVotingActive() ? (
					<div class="stack horizontal md">
						<For each={props.suggestedForTiers}>
							{(tier) => (
								<FormWithConfirm
									onConfirm={() =>
										void deleteSuggestionOfSelf(tier as PlusTier)
									}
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
	suggestions: PlusSuggestionRepository.FindAllByMonthItem[];
	tier: number;
	onDeleteEntry: (entryId: number) => void;
}) {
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
							<Avatar
								user={props.suggestion.suggested}
								size="md"
								sentiment={suggestedUserCard()?.privateNote?.sentiment}
							/>
							<span class="truncate">
								{props.suggestion.suggested.username}
							</span>
						</span>
					</UserCard>
				</h2>
				{canAddCommentToSuggestionFE({
					user: user(),
					suggestions: props.suggestions,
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
					onDelete: props.onDeleteEntry,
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
		onDelete: (entryId: number) => void;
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
									<span>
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
										icon={<SquarePen />}
										variant="minimal"
										aria-label={t("common:actions.edit")}
										onClick={() => setEditingSuggestionId(entry().id)}
									/>
								) : null}
								{props.deleteButtonArgs &&
								hasPermission(entry(), "DELETE", user()) ? (
									<CommentDeleteButton
										onDelete={() =>
											props.deleteButtonArgs?.onDelete(entry().id)
										}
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
	onDelete: () => void;
	tier: string;
	suggestedUsername: string;
	isFirstSuggestion?: boolean;
}) {
	return (
		<FormWithConfirm
			onConfirm={() => props.onDelete()}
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
						mutation={mutations.editSuggestion}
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
