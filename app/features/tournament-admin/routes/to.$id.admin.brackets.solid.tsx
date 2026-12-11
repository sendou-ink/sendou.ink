// twin-of: to.$id.admin.brackets.tsx@f33f8afc2f1e
import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { Divider } from "~/components/Divider";
import { sortableAttributes } from "~/components/DragAndDrop";
import { FormMessage } from "~/components/FormMessage";
import { Input } from "~/components/Input";
import { GripVertical } from "~/components/icons/lucide";
import { Redirect } from "~/components/Redirect";
import { SubmitButton } from "~/components/SubmitButton";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import { SendouForm } from "~/form/SendouForm";
import { useFetcher } from "~/glue/fetcher";
import { useFormAction } from "~/glue/form-action";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { invariant } from "~/utils/invariant";
import { tournamentAdminPage } from "~/utils/urls";
import {
	bracketProgressionFormSchema,
	formValuesToInputBrackets,
	progressionToFormValues,
} from "../../calendar/calendar-progression-form";
import { BracketProgressionFormFields } from "../../calendar/components/BracketProgressionFormFields";
import { VenueTimeNotice } from "../../calendar/components/VenueTimeNotice";
import { adminBracketsActionSchema } from "../tournament-admin-schemas";
import { createVerticalSort } from "../vertical-sort";
import styles from "./to.$id.admin.brackets.module.css";

export default function TournamentAdminBracketsPage() {
	const tournament = useTournament();
	const user = useUser();

	const showReopen = () =>
		Boolean(
			DANGEROUS_CAN_ACCESS_DEV_CONTROLS &&
				tournament().ctx.isFinalized &&
				tournament().isAdmin(user()),
		);
	const showEditBrackets = () =>
		tournament().isAdmin(user()) &&
		tournament().hasStarted &&
		!tournament().ctx.isFinalized;
	const showBracketOrder = () =>
		!tournament().ctx.isFinalized && tournament().bracketsMeta.length > 1;

	return (
		<Show
			when={!tournament().ctx.isFinalized || showReopen()}
			fallback={<Redirect to={tournamentAdminPage(tournament().ctx.id)} />}
		>
			<div class="stack lg">
				{showEditBrackets() ? (
					<>
						<Divider smallText>Edit brackets</Divider>
						<BracketProgressionEdit />
					</>
				) : null}
				{showBracketOrder() ? (
					<>
						<Divider smallText>Bracket order</Divider>
						<BracketOrder />
					</>
				) : null}
				<Divider smallText>Bracket reset</Divider>
				<BracketReset />
				{showReopen() ? (
					<>
						<Divider smallText>Reopen tournament (dev only)</Divider>
						<ReopenTournament />
					</>
				) : null}
			</div>
		</Show>
	);
}

function BracketOrder() {
	const tournament = useTournament();
	const savedOrder = () =>
		Progression.bracketIdxsInOrder(
			tournament().ctx.settings.bracketOrder,
			tournament().bracketsMeta.length,
		);

	// remounts the list (dropping an unsaved order) when the saved order changes, as React's `key`
	return (
		<Show when={`order:${savedOrder().join()}`} keyed>
			{(_key) => <BracketOrderList savedOrder={savedOrder()} />}
		</Show>
	);
}

function BracketOrderList(props: { savedOrder: number[] }) {
	const tournament = useTournament();
	// initialised once, the parent remounts the list when the saved order changes
	const [order, setOrder] = createSeededSignal<number[]>(
		() => props.savedOrder,
	);

	const sort = createVerticalSort<number>({
		ids: order,
		onDrop: (activeId, overId) =>
			setOrder((prev) =>
				arrayMove(prev, prev.indexOf(activeId), prev.indexOf(overId)),
			),
	});

	const isChanged = () => order().some((idx, i) => idx !== props.savedOrder[i]);

	return (
		<div class="stack md">
			<ol class={styles.bracketOrder}>
				<For each={order()}>
					{(bracketIdx) => (
						<SortableBracket
							ref={(element) => sort.itemRef(element, bracketIdx)}
							name={tournament().bracketsMeta[bracketIdx].name}
							isDragging={sort.isDragging(bracketIdx)}
							describedById={sort.describedById}
							style={sort.itemStyle(bracketIdx)}
							onHandlePointerDown={(event) =>
								sort.onHandlePointerDown(event, bracketIdx)
							}
							onHandleKeyDown={(event) =>
								sort.onHandleKeyDown(event, bracketIdx)
							}
						/>
					)}
				</For>
			</ol>
			<sort.Accessibility />
			<div class="stack horizontal sm items-center justify-between">
				<FormMessage type="info">
					Drag to change the order the brackets are shown in on the brackets
					page. Teams progress between brackets the same as before.
				</FormMessage>
				<ActionButton
					schema={adminBracketsActionSchema}
					action="UPDATE_BRACKET_ORDER"
					fields={{ bracketOrder: order() }}
					isDisabled={!isChanged()}
					size="small"
					testId="save-bracket-order-button"
				>
					Save order
				</ActionButton>
			</div>
		</div>
	);
}

function SortableBracket(props: {
	ref: (element: HTMLLIElement) => void;
	name: string;
	isDragging: boolean;
	describedById: string;
	style: JSX.CSSProperties | undefined;
	onHandlePointerDown: (event: PointerEvent) => void;
	onHandleKeyDown: (event: KeyboardEvent) => void;
}) {
	return (
		<li
			ref={props.ref}
			style={props.style}
			class={[styles.bracket, { [styles.isDragging]: props.isDragging }]}
			data-testid="bracket-order-item"
		>
			<button
				type="button"
				class={styles.dragHandle}
				aria-label={`${props.name} (drag to reorder)`}
				{...sortableAttributes(props.describedById, () => props.isDragging)}
				onPointerDown={(event) => props.onHandlePointerDown(event)}
				onKeyDown={(event) => props.onHandleKeyDown(event)}
			>
				<GripVertical aria-hidden="true" />
			</button>
			<span class={styles.bracketName}>{props.name}</span>
		</li>
	);
}

function BracketReset() {
	const tournament = useTournament();
	const fetcher = useFetcher();
	const formAction = useFormAction(() => undefined);
	const inProgressBrackets = () =>
		tournament().bracketsMeta.filter((b) => !b.preview);
	const [selectedBracketId, setSelectedBracketId] = createSignal<
		number | undefined
	>(undefined);
	const [confirmText, setConfirmText] = createSignal("");

	const bracketToDelete = () =>
		selectedBracketId() ?? inProgressBrackets()[0].id;

	const bracketToDeleteName = () =>
		inProgressBrackets().find((bracket) => bracket.id === bracketToDelete())
			?.name;

	return (
		<Show
			when={inProgressBrackets().length > 0}
			fallback={<div class="text-lighter text-sm">No brackets in progress</div>}
		>
			<div>
				<form
					method="post"
					action={formAction()}
					class="stack horizontal sm items-end"
					onSubmit={(event) => {
						event.preventDefault();
						void fetcher.submit(
							new FormData(event.currentTarget, event.submitter),
							{
								method: "post",
								action: formAction(),
							},
						);
					}}
				>
					<div class="flex-same-size">
						<label for="bracket">Bracket</label>
						<select
							id="bracket"
							name="stageId"
							value={bracketToDelete()}
							onChange={(e) =>
								setSelectedBracketId(Number(e.currentTarget.value))
							}
						>
							<For each={inProgressBrackets()}>
								{(bracket) => (
									<option
										value={bracket.id}
										selected={bracket.id === bracketToDelete()}
									>
										{bracket.name}
									</option>
								)}
							</For>
						</select>
					</div>
					<div class="flex-same-size">
						<label for="bracket-confirmation">
							Type bracket name (&quot;{bracketToDeleteName()}&quot;) to confirm
						</label>
						<Input
							value={confirmText()}
							onChange={(e) => setConfirmText(e.currentTarget.value)}
							id="bracket-confirmation"
							disableAutoComplete
						/>
					</div>
					<SubmitButton
						schema={adminBracketsActionSchema}
						_action="RESET_BRACKET"
						state={fetcher.state()}
						isDisabled={confirmText() !== bracketToDeleteName()}
						testId="reset-bracket-button"
					>
						Reset
					</SubmitButton>
				</form>
				<FormMessage type="error" class="mt-2">
					Resetting a bracket will delete all the match results in it (but not
					other brackets) and reset the bracket to its initial state allowing
					you to change participating teams.
				</FormMessage>
			</div>
		</Show>
	);
}

function BracketProgressionEdit() {
	const tournament = useTournament();
	const { submit } = useActionSubmit(adminBracketsActionSchema);

	const disabledBracketIdxs = () =>
		tournament()
			.bracketsMeta.filter((bracket) => !bracket.preview)
			.map((bracket) => bracket.idx);

	return (
		<SendouForm
			schema={bracketProgressionFormSchema}
			defaultValues={progressionToFormValues(
				tournament().ctx.settings.bracketProgression,
			)}
			submitButtonText="Save changes"
			fullWidth
			timeZone={tournament().venue?.timezone}
			onApply={(values) => {
				const inputBrackets = formValuesToInputBrackets(
					values.brackets,
					values.progression,
					{ tournamentStartTime: tournament().ctx.startsAt },
				);

				// started brackets pass through untouched: re-deriving their settings from form values
				// could register them as changed and fail the server's guard
				const originalInputBrackets =
					Progression.validatedBracketsToInputFormat(
						tournament().ctx.settings.bracketProgression,
					);
				for (const idx of disabledBracketIdxs()) {
					if (originalInputBrackets[idx]) {
						inputBrackets[idx] = originalInputBrackets[idx];
					}
				}

				const validated = Progression.validatedBrackets(inputBrackets);
				invariant(Progression.isBrackets(validated), "Invalid progression");

				submit("UPDATE_TOURNAMENT_PROGRESSION", {
					bracketProgression: validated,
				});
			}}
		>
			<VenueTimeNotice timeZone={tournament().venue?.timezone ?? null} />
			<BracketProgressionFormFields
				isInvitational={tournament().isInvitational}
				disabledBracketIdxs={disabledBracketIdxs()}
				isTournamentInProgress
			/>
		</SendouForm>
	);
}

function ReopenTournament() {
	const tournament = useTournament();
	const [confirmText, setConfirmText] = createSignal("");

	return (
		<div>
			<div class="stack horizontal sm items-end">
				<div class="flex-same-size">
					<label for="reopen-confirmation">
						Type tournament name (&quot;{tournament().ctx.name}&quot;) to
						confirm
					</label>
					<Input
						value={confirmText()}
						onChange={(e) => setConfirmText(e.currentTarget.value)}
						id="reopen-confirmation"
						disableAutoComplete
					/>
				</div>
				<ActionButton
					schema={adminBracketsActionSchema}
					action="REOPEN_TOURNAMENT"
					isDisabled={confirmText() !== tournament().ctx.name}
					variant="destructive"
					testId="reopen-tournament-button"
				>
					Reopen
				</ActionButton>
			</div>
			<FormMessage type="error" class="mt-2">
				Reopening a tournament will delete all results, skill calculations, and
				badges awarded from this tournament. Use this to test finalization
				multiple times.
			</FormMessage>
		</div>
	);
}

function arrayMove<T>(array: T[], from: number, to: number) {
	const result = [...array];
	const [moved] = result.splice(from, 1);
	result.splice(to, 0, moved);

	return result;
}
