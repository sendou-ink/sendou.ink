import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import { Divider } from "~/components/Divider";
import { sortableAttributes } from "~/components/DragAndDrop";
import { SendouButton } from "~/components/elements/Button";
import { FormMessage } from "~/components/FormMessage";
import { Input } from "~/components/Input";
import { GripVertical } from "~/components/icons/lucide";
import { Redirect } from "~/components/Redirect";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import { SendouForm } from "~/form/SendouForm";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { type Mutation, useMutation } from "~/hooks/useMutation";
import { arrayMove } from "~/utils/arrays";
import { invariant } from "~/utils/invariant";
import { tournamentAdminPage } from "~/utils/urls";
import {
	bracketProgressionFormSchema,
	formValuesToInputBrackets,
	progressionToFormValues,
} from "../../calendar/calendar-progression-form";
import { BracketProgressionFormFields } from "../../calendar/components/BracketProgressionFormFields";
import { VenueTimeNotice } from "../../calendar/components/VenueTimeNotice";
import * as mutations from "../api/tournament-admin-mutations";
import { createVerticalSort } from "../vertical-sort";
import styles from "./to.$id.admin.brackets.module.css";

export default function TournamentAdminBracketsPage() {
	const tournament = useTournament();
	const user = useUser();
	// the page's, as its section unmounts once the tournament is reopened
	const reopenTournament = useMutation(mutations.reopenTournament);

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
						<ReopenTournament reopen={reopenTournament} />
					</>
				) : null}
			</div>
		</Show>
	);
}

function BracketOrder() {
	const tournament = useTournament();
	// here, as the list remounts once the saved order lands
	const updateBracketOrder = useMutation(mutations.updateBracketOrder);
	const savedOrder = () =>
		Progression.bracketIdxsInOrder(
			tournament().ctx.settings.bracketOrder,
			tournament().bracketsMeta.length,
		);

	// remounts the list (dropping an unsaved order) when the saved order changes, as React's `key`
	return (
		<Show when={`order:${savedOrder().join()}`} keyed>
			{(_key) => (
				<BracketOrderList savedOrder={savedOrder()} save={updateBracketOrder} />
			)}
		</Show>
	);
}

function BracketOrderList(props: {
	savedOrder: number[];
	save: Mutation<Parameters<typeof mutations.updateBracketOrder>, unknown>;
}) {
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
				<SendouButton
					isDisabled={!isChanged()}
					isPending={props.save.pending()}
					size="small"
					testId="save-bracket-order-button"
					onClick={() =>
						void props.save({
							tournamentId: tournament().ctx.id,
							bracketOrder: order(),
						})
					}
				>
					Save order
				</SendouButton>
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
	const resetBracket = useMutation(mutations.resetBracket);
	const inProgressBrackets = () =>
		tournament().bracketsMeta.filter((b) => !b.preview);
	const [selectedBracketId, setSelectedBracketId] = createSignal<
		number | undefined
	>(undefined);
	const [confirmText, setConfirmText] = createSignal("");

	const selectedBracket = () =>
		inProgressBrackets().find(
			(bracket) => bracket.id === selectedBracketId(),
		) ?? inProgressBrackets().at(0);
	const bracketToDelete = () => selectedBracket()?.id;
	const bracketToDeleteName = () => selectedBracket()?.name;

	return (
		<Show
			when={inProgressBrackets().length > 0}
			fallback={<div class="text-lighter text-sm">No brackets in progress</div>}
		>
			<div>
				<form
					class="stack horizontal sm items-end"
					onSubmit={(event) => {
						event.preventDefault();
						const stageId = bracketToDelete();
						if (stageId === undefined) return;

						void resetBracket({
							tournamentId: tournament().ctx.id,
							stageId,
						});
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
					<SendouButton
						type="submit"
						isPending={resetBracket.pending()}
						isDisabled={confirmText() !== bracketToDeleteName()}
						testId="reset-bracket-button"
					>
						Reset
					</SendouButton>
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
	const updateTournamentProgression = useMutation(
		mutations.updateTournamentProgression,
	);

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
				if (updateTournamentProgression.pending()) return;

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

				void updateTournamentProgression({
					tournamentId: tournament().ctx.id,
					// server function arguments can't hold `undefined`, which the brackets' optional fields are left as
					bracketProgression: JSON.parse(
						JSON.stringify(validated),
					) as typeof validated,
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

function ReopenTournament(props: {
	reopen: Mutation<Parameters<typeof mutations.reopenTournament>, unknown>;
}) {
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
				<SendouButton
					isDisabled={confirmText() !== tournament().ctx.name}
					isPending={props.reopen.pending()}
					variant="destructive"
					testId="reopen-tournament-button"
					onClick={() => void props.reopen(tournament().ctx.id)}
				>
					Reopen
				</SendouButton>
			</div>
			<FormMessage type="error" class="mt-2">
				Reopening a tournament will delete all results, skill calculations, and
				badges awarded from this tournament. Use this to test finalization
				multiple times.
			</FormMessage>
		</div>
	);
}
