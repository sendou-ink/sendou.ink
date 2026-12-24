import type { RouteProps } from "@solidjs/router";
import * as R from "remeda";
import { createMemo, For, Show } from "solid-js";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { UserSearch } from "~/components/elements/UserSearch";
import { Trash } from "~/components/icons/lucide";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useMutation } from "~/hooks/useMutation";
import { useHasPermission, useHasRole } from "~/modules/permissions/hooks";
import { badgePage } from "~/utils/urls";
import * as mutations from "../api/badge-mutations";
import * as queries from "../api/badge-queries";
import * as BadgeOwners from "../core/BadgeOwners";
import styles from "./badges.$id.edit.module.css";

const MAX_COPIES_PER_OWNER = 100;

export default function EditBadgePage(props: RouteProps<"/badges/:id/edit">) {
	const isStaff = useHasRole("STAFF");
	const badge = createMemo(() => queries.badgeDetails(props.params.id));
	const canManageBadge = useHasPermission(badge, "MANAGE");

	return (
		<SendouDialog
			heading={`Editing winners of ${badge().displayName}`}
			onCloseTo={badgePage(badge().id)}
		>
			<div class="stack md">
				{isStaff() ? <Managers badge={badge()} /> : null}
				{isStaff() && canManageBadge() ? <Divider class="mt-2" /> : null}
				{canManageBadge() ? <Owners badge={badge()} /> : null}
			</div>
		</SendouDialog>
	);
}

function Managers(props: { badge: queries.BadgeData }) {
	const replaceManagers = useMutation(mutations.replaceManagers);
	const [managers, setManagers] = createSeededSignal(() =>
		props.badge.managers.map((m) => ({ id: m.id, name: m.username })),
	);

	const amountOfChanges = () =>
		managers()
			.filter((m) => !props.badge.managers.some((om) => om.id === m.id))
			// maps to id to keep typescript happy
			.map((m) => m.id)
			// needed so we can also list amount of removed managers
			.concat(
				props.badge.managers
					.filter((om) => !managers().some((m) => m.id === om.id))
					.map((m) => m.id),
			).length;

	return (
		<div class="stack md" data-testid="badge-managers-editor">
			<div class="stack sm">
				<h3 class={styles.editSmallHeader}>Managers</h3>
				<Show
					when={
						managers()
							.map((m) => m.id)
							.join("-") || "empty"
					}
					keyed
				>
					{(_key) => (
						<UserSearch
							label="Add new manager"
							class="text-center"
							name="new-manager"
							onChange={(user) => {
								if (!user) return;
								if (managers().some((m) => m.id === user.id)) {
									return;
								}

								setManagers([...managers(), user]);
							}}
						/>
					)}
				</Show>
				<ul class={styles.editUsersList}>
					<For each={managers()}>
						{(manager) => (
							<li>
								{manager.name}
								<SendouButton
									shape="circle"
									size="small"
									icon={<Trash />}
									variant="minimal-destructive"
									aria-label="Delete badge manager"
									onClick={() =>
										setManagers(managers().filter((m) => m.id !== manager.id))
									}
								/>
							</li>
						)}
					</For>
				</ul>
			</div>
			<div>
				<SendouButton
					onClick={() =>
						void replaceManagers({
							badgeId: props.badge.id,
							managerIds: managers().map((m) => m.id),
						})
					}
					isPending={replaceManagers.pending()}
					isDisabled={amountOfChanges() === 0}
				>
					{submitButtonText(amountOfChanges())}
				</SendouButton>
			</div>
		</div>
	);
}

function submitButtonText(count: number) {
	if (count === 0) return "Submit";
	if (count === 1) return `Submit ${count} change`;

	return `Submit ${count} changes`;
}

function Owners(props: { badge: queries.BadgeData }) {
	const replaceOwners = useMutation(mutations.replaceOwners);
	const [owners, setOwners] = createSeededSignal<
		Array<{ id: number; name: string; count: number }>
	>(() =>
		props.badge.owners.map((o) => ({
			id: o.id,
			name: o.username,
			count: o.count,
		})),
	);

	const ownerDifferences = createMemo(() =>
		BadgeOwners.changes(
			owners().map((o) => ({ ...o, username: o.name })),
			props.badge.owners,
		),
	);

	const userInputKey = () =>
		owners()
			.map((o) => `${o.id}-${o.count}`)
			.join("-");

	return (
		<div class="stack md" data-testid="badge-owners-editor">
			<div class="stack sm">
				<h3 class={styles.editSmallHeader}>Owners</h3>
				<Show when={userInputKey() || "empty"} keyed>
					{(_key) => (
						<UserSearch
							label="Add new owner"
							class="text-center"
							name="new-owner"
							onChange={(user) => {
								if (!user) return;
								setOwners((previousOwners) => {
									const existingOwner = previousOwners.find(
										(o) => o.id === user.id,
									);
									if (existingOwner) {
										return previousOwners.map((o) =>
											o.id === user.id ? { ...o, count: o.count + 1 } : o,
										);
									}
									return [...previousOwners, { count: 1, ...user }];
								});
							}}
						/>
					)}
				</Show>
			</div>
			<ul class={styles.editUsersList}>
				<For each={owners()} keyed={(owner) => owner.id}>
					{(owner) => (
						<li>
							{owner().name}
							<input
								class={styles.editNumberInput}
								type="number"
								aria-label={`Copies owned by ${owner().name}`}
								value={String(owner().count)}
								min={0}
								max={MAX_COPIES_PER_OWNER}
								onInput={(e) => {
									const count = copiesCount(e.currentTarget.value);
									// an edit landing on the same count leaves the signal unchanged
									if (count === owner().count) {
										e.currentTarget.value = String(count);
									}
									setOwners(
										owners().map((o) =>
											o.id === owner().id ? { ...o, count } : o,
										),
									);
								}}
							/>
						</li>
					)}
				</For>
			</ul>
			{ownerDifferences().length > 0 ? (
				<ul class={styles.editDifferences}>
					<For each={ownerDifferences()} keyed={(o) => o.id}>
						{(o) => (
							<li>
								{o().type === "added" ? (
									<>
										{o().difference}{" "}
										<span class="text-success font-semi-bold">added</span> to{" "}
										{o().username}
									</>
								) : (
									<>
										{o().difference}{" "}
										<span class="text-error font-semi-bold">removed</span> from{" "}
										{o().username}
									</>
								)}
							</li>
						)}
					</For>
				</ul>
			) : null}
			<div>
				<SendouButton
					onClick={() =>
						void replaceOwners({
							badgeId: props.badge.id,
							ownerIds: BadgeOwners.toOwnerIds(owners()),
						})
					}
					isPending={replaceOwners.pending()}
					isDisabled={ownerDifferences().length === 0}
				>
					Submit
				</SendouButton>
			</div>
		</div>
	);
}

function copiesCount(inputValue: string) {
	return R.clamp(Math.trunc(Number(inputValue)) || 0, {
		min: 0,
		max: MAX_COPIES_PER_OWNER,
	});
}
