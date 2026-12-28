import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createEffect, createMemo, createSignal, Show } from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { toastQueue } from "~/components/elements/Toast";
import { ArrowLeft, Import, UserPlus } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { useUser } from "~/features/auth/core/user";
import {
	type CounterPickMapPool,
	CounterPickMapPoolPicker,
	MapPoolValidationStatusMessage,
	useCounterPickMapPoolValidationStatus,
} from "~/features/tournament/components/CounterPickMapPoolPicker";
import * as OrganizerRoster from "~/features/tournament/core/OrganizerRoster";
import { useTournament } from "~/features/tournament/tournament-context";
import type { TournamentTeamFull } from "~/features/tournament-bracket/core/Tournament.server";
import { FormField } from "~/form/FormField";
import { FormFieldMessages } from "~/form/fields/FormFieldWrapper";
import {
	SendouForm,
	useFormFieldContext,
	useFormValue,
} from "~/form/SendouForm";
import type {
	ArrayItemRenderContext,
	CustomFieldRenderProps,
	SelectOption,
	TeamSearchFieldOptions,
	TournamentSearchFieldOptions,
	UserSearchFieldOptions,
} from "~/form/types";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { tournamentAdminPage } from "~/utils/urls";
import * as mutations from "../api/tournament-admin-mutations";
import * as queries from "../api/tournament-admin-queries";
import {
	type AdminRegistrationFormValues,
	adminRegistrationFormSchema,
	type ImportTeamFormValues,
	importTeamFormSchema,
	newPlaceholderOwnerId,
} from "../tournament-admin-registration-schemas";

export const route = defineFileRoute("/to/:id/admin/registration/:tid?", {
	preload: ({ params }) =>
		void queries.tournamentAdminRegistration(params.id, params.tid ?? null),
});

type RosterMemberValue = {
	_key?: string;
	isPlaceholder?: boolean;
	userId?: number | null;
	placeholderName?: string | null;
	inGameName?: string | null;
	tournamentName?: string | null;
};

type ImportableTeam = queries.ImportableTeamsData["teams"][number];

type LinkedTeamPrefill = {
	id: number;
	name: string;
	avatarUrl?: string | null;
};

type OwnerOption = SelectOption & { rowKey?: string; isPlaceholder: boolean };

export default function TournamentAdminRegistrationPage(
	props: RouteProps<"/to/:id/admin/registration/:tid?">,
) {
	const { t } = useTranslation(["common"]);
	const tournament = useTournament();
	const data = createMemo(() =>
		queries.tournamentAdminRegistration(
			props.params.id,
			props.params.tid ?? null,
		),
	);

	const defaultValues = (): Partial<AdminRegistrationFormValues> & {
		tournamentId: number;
	} => {
		const team = data().team;
		if (!team) return { tournamentId: tournament().ctx.id };

		const owner = team.members.find((member) => member.role === "OWNER");
		const requireInGameNames = tournament().ctx.settings.requireInGameNames;

		return {
			tournamentId: tournament().ctx.id,
			tournamentTeamId: team.id,
			linkedTeam: Boolean(team.team),
			pickUpName: team.team ? null : team.name,
			logo:
				!team.team &&
				team.pickupAvatarUrl &&
				typeof team.avatarImgId === "number"
					? {
							type: "EXISTING",
							imgId: team.avatarImgId,
							url: team.pickupAvatarUrl,
						}
					: null,
			teamId: team.team?.id ?? null,
			ownerId: owner ? String(owner.userId) : "",
			members: team.members.map((member) =>
				member.isPlaceholder
					? {
							isPlaceholder: true,
							userId: member.userId,
							placeholderName: member.username,
							inGameName: requireInGameNames
								? (member.inGameName ?? null)
								: null,
							tournamentName: null,
						}
					: {
							isPlaceholder: false,
							userId: member.userId,
							placeholderName: null,
							inGameName: requireInGameNames
								? (member.inGameName ?? null)
								: null,
							tournamentName: member.tournamentName ?? null,
						},
			),
			mapPool: team.mapPool ?? [],
		};
	};

	return (
		<div class="stack md">
			<LinkButton
				to={tournamentAdminPage(tournament().ctx.id)}
				variant="outlined"
				size="small"
				icon={<ArrowLeft />}
				class="mr-auto"
			>
				{t("common:actions.back")}
			</LinkButton>
			<SendouForm
				schema={adminRegistrationFormSchema}
				mutation={mutations.upsertRegistration}
				title={data().team ? "Edit registration" : "Add new team"}
				defaultValues={defaultValues()}
			>
				<RegistrationFields team={data().team} />
			</SendouForm>
		</div>
	);
}

function RegistrationFields(props: { team: TournamentTeamFull | null }) {
	const { t } = useTranslation(["forms"]);
	const tournament = useTournament();
	const user = useUser();
	const form = useFormFieldContext();

	const [usernames, setUsernames] = createSeededSignal<Record<number, string>>(
		() => {
			const initial: Record<number, string> = {};
			for (const member of props.team?.members ?? []) {
				initial[member.userId] = member.username;
			}
			return initial;
		},
	);
	const [importedLinkedTeam, setImportedLinkedTeam] =
		createSignal<LinkedTeamPrefill | null>(null);

	const linkedTeamValue = useFormValue("linkedTeam");
	const linkedTeam = () => Boolean(linkedTeamValue());
	const membersValue = useFormValue("members");
	const members = () =>
		(membersValue() as RosterMemberValue[] | undefined) ?? [];
	const requireInGameNames = () => tournament().ctx.settings.requireInGameNames;
	const canEditTournamentNames = () =>
		tournament().canEditTournamentNames(user());

	const handleImport = (importedTeam: ImportableTeam) => {
		setUsernames((prev) => {
			const next = { ...prev };
			for (const member of importedTeam.members) {
				next[member.userId] = member.username;
			}
			return next;
		});

		const owner =
			importedTeam.members.find((member) => member.isOwner) ??
			importedTeam.members[0];

		const importedValues: Record<string, unknown> = importedTeam.linkedTeam
			? { linkedTeam: true, teamId: importedTeam.linkedTeam.id }
			: {
					linkedTeam: false,
					pickUpName: importedTeam.name,
					logo:
						typeof importedTeam.avatarImgId === "number" &&
						importedTeam.pickupAvatarUrl
							? {
									type: "EXISTING",
									imgId: importedTeam.avatarImgId,
									url: importedTeam.pickupAvatarUrl,
								}
							: null,
				};
		// a player without an account belongs to their own tournament, so a new one is created in their place
		const importedMembers = importedTeam.members.filter(
			(member) => !member.isPlaceholder || tournament().isLan,
		);
		importedValues.members = importedMembers.map((member) => ({
			...(member.isPlaceholder
				? { isPlaceholder: true, placeholderName: member.username }
				: { userId: member.userId, tournamentName: member.tournamentName }),
			inGameName: member.inGameName,
			// fresh key so member rows remount and re-resolve their user search when importing over a previous import
			_key: crypto.randomUUID(),
		}));
		importedValues.ownerId = !owner
			? ""
			: owner.isPlaceholder
				? newPlaceholderOwnerId(owner.username)
				: String(owner.userId);
		importedValues.mapPool = importedTeam.mapPool ?? [];

		setImportedLinkedTeam(
			importedTeam.linkedTeam
				? {
						id: importedTeam.linkedTeam.id,
						name: importedTeam.name,
						avatarUrl: importedTeam.linkedTeam.logoUrl,
					}
				: null,
		);

		const valuesBeforeImport = form.values();
		for (const [name, value] of Object.entries(importedValues)) {
			form.setValue(name, value);
		}

		// after a submit, recompute against the imported values so stale "required" errors don't linger
		if (form.hasSubmitted()) {
			form.revalidateAll({ ...valuesBeforeImport, ...importedValues });
		}
	};

	const ownerOptions = createMemo((): OwnerOption[] =>
		members().flatMap((member, i): OwnerOption | OwnerOption[] => {
			if (typeof member.userId === "number") {
				return {
					rowKey: member._key,
					isPlaceholder: Boolean(member.isPlaceholder),
					value: String(member.userId),
					label:
						(member.isPlaceholder && member.placeholderName) ||
						usernames()[member.userId] ||
						`${t("forms:labels.player")} ${i + 1}`,
				};
			}

			const placeholderName = member.placeholderName?.trim();
			if (!member.isPlaceholder || !placeholderName) return [];

			return {
				rowKey: member._key,
				isPlaceholder: true,
				value: newPlaceholderOwnerId(placeholderName),
				label: placeholderName,
			};
		}),
	);

	const addPlaceholder = () => {
		const placeholderRow = {
			isPlaceholder: true,
			placeholderName: "",
			_key: crypto.randomUUID(),
		};
		form.setValue("members", [...members(), placeholderRow]);
	};

	// the non-clearable Captain <select> always shows a member as selected, so keep ownerId in sync:
	// default to the first member with an account (a player without one can't use captain actions),
	// follow a new placeholder captain's row when their name is edited, reset when the current captain
	// left the roster. A captain picked by default gives way to a member with an account added later.
	let previousOwnerRowKeys = new Map<string, string>();
	let defaultedOwnerRowKey: string | null = null;
	let syncedOwnerOptionsKey: string | undefined;
	createEffect(
		() => ({
			options: ownerOptions(),
			values: form.values(),
			hasSubmitted: form.hasSubmitted(),
		}),
		({ options, values, hasSubmitted }) => {
			const ownerId = values.ownerId;
			const optionsKey = options.map((option) => option.value).join(",");
			if (optionsKey === syncedOwnerOptionsKey) return;
			syncedOwnerOptionsKey = optionsKey;

			const previousRowKeys = previousOwnerRowKeys;
			previousOwnerRowKeys = new Map(
				options.flatMap((option) =>
					option.rowKey ? [[option.value, option.rowKey]] : [],
				),
			);

			if (options.length === 0) return;

			const setOwner = (value: string) => {
				form.setValue("ownerId", value);
				if (hasSubmitted) form.revalidateAll({ ...values, ownerId: value });
			};
			const defaultOption =
				options.find((option) => !option.isPlaceholder) ?? options[0];
			const setDefaultOwner = () => {
				defaultedOwnerRowKey = defaultOption.rowKey ?? null;
				setOwner(defaultOption.value);
			};

			const currentOption = options.find((option) => option.value === ownerId);
			if (currentOption) {
				const isDefaultedPlaceholder =
					currentOption.isPlaceholder &&
					currentOption.rowKey === defaultedOwnerRowKey;
				if (isDefaultedPlaceholder && !defaultOption.isPlaceholder) {
					setDefaultOwner();
				}
				return;
			}

			const ownerRowKey =
				typeof ownerId === "string" ? previousRowKeys.get(ownerId) : undefined;
			const sameRowOption = ownerRowKey
				? options.find((option) => option.rowKey === ownerRowKey)
				: undefined;
			if (sameRowOption) {
				setOwner(sameRowOption.value);
				return;
			}

			setDefaultOwner();
		},
	);

	// in the same update as the name: renamed only by the effect, the captain's option would be gone from the
	// select in between and the browser would pick another one
	const followRenamedCaptain = (rowKey: unknown, newName: unknown) => {
		const ownerId = form.values().ownerId;
		const placeholderName = typeof newName === "string" ? newName.trim() : "";
		if (
			typeof ownerId !== "string" ||
			!placeholderName ||
			typeof rowKey !== "string" ||
			previousOwnerRowKeys.get(ownerId) !== rowKey
		) {
			return;
		}
		form.setValue("ownerId", newPlaceholderOwnerId(placeholderName));
	};

	// remount on import so the search picks up the new initialTeam instead of clearing
	const teamFieldKey = () =>
		String(props.team?.team?.id ?? importedLinkedTeam()?.id ?? "new");

	return (
		<>
			{!props.team ? (
				<ImportTeamSection
					currentTournamentId={tournament().ctx.id}
					onImport={handleImport}
				/>
			) : null}
			<FormField name="linkedTeam" />
			<Show
				when={linkedTeam()}
				fallback={
					<>
						<FormField name="pickUpName" />
						<FormField name="logo" />
					</>
				}
			>
				<Show when={teamFieldKey()} keyed>
					{(_key) => (
						<FormField
							name="teamId"
							options={
								{
									initialTeam: props.team?.team
										? {
												id: props.team.team.id,
												name: props.team.name,
												avatarUrl: props.team.team.logoUrl,
											}
										: (importedLinkedTeam() ?? undefined),
									onTeamSelected: (selected) => {
										if (!selected) return;
										setUsernames((prev) => {
											const next = { ...prev };
											for (const member of selected.members) {
												next[member.id] = member.username;
											}
											return next;
										});
										form.setValue(
											"members",
											selected.members.map((member) => ({
												userId: member.id,
												inGameName: null,
												tournamentName: member.tournamentName,
											})),
										);
										form.setValue(
											"ownerId",
											String(selected.members[0]?.id ?? ""),
										);
									},
								} satisfies TeamSearchFieldOptions
							}
						/>
					)}
				</Show>
			</Show>
			<FormField name="members">
				{(item: ArrayItemRenderContext) => (
					<Show
						when={item.values.isPlaceholder}
						fallback={
							<div class="stack sm">
								<FormField
									name={`${item.itemName}.userId`}
									options={
										{
											// the Captain dropdown labels by name instead of "Player N"
											onUserSelected: (selectedUser) => {
												if (!selectedUser) return;
												setUsernames((prev) => ({
													...prev,
													[selectedUser.id]: selectedUser.name,
												}));
												if (requireInGameNames() && selectedUser.inGameName) {
													form.setValue(
														`${item.itemName}.inGameName`,
														selectedUser.inGameName,
													);
												}
												// saved as is, so it must show the user's current name or saving would clear it
												if (canEditTournamentNames()) {
													form.setValue(
														`${item.itemName}.tournamentName`,
														selectedUser.tournamentName,
													);
												}
											},
										} satisfies UserSearchFieldOptions
									}
								/>
								{requireInGameNames() ? (
									<FormField name={`${item.itemName}.inGameName`} />
								) : null}
								{canEditTournamentNames() ? (
									<FormField name={`${item.itemName}.tournamentName`} />
								) : null}
							</div>
						}
					>
						<div class="stack sm">
							<FormField
								name={`${item.itemName}.placeholderName`}
								onValueChange={(newName) =>
									followRenamedCaptain(item.values._key, newName)
								}
							/>
							{requireInGameNames() ? (
								<FormField name={`${item.itemName}.inGameName`} />
							) : null}
						</div>
					</Show>
				)}
			</FormField>
			{tournament().isLan ? (
				<SendouButton
					size="small"
					variant="outlined"
					icon={<UserPlus />}
					onClick={addPlaceholder}
					isDisabled={members().length >= OrganizerRoster.MAX_MEMBERS}
					class="m-0-auto"
				>
					{t("forms:regAddPlaceholder")}
				</SendouButton>
			) : null}
			<FormField
				name="ownerId"
				options={ownerOptions()}
				// picked by hand, so no longer a default to replace
				onValueChange={() => {
					defaultedOwnerRowKey = null;
				}}
			/>
			{tournament().teamsPrePickMaps && !tournament().hasStarted ? (
				<FormField name="mapPool">
					{(field: CustomFieldRenderProps) => (
						<MapPoolField
							name={field.name}
							value={field.value as CounterPickMapPool}
							error={field.error}
							onChange={field.onChange}
							disabled={field.disabled}
						/>
					)}
				</FormField>
			) : null}
		</>
	);
}

function MapPoolField(props: CustomFieldRenderProps<CounterPickMapPool>) {
	const { t } = useTranslation(["common"]);
	const validationStatus = useCounterPickMapPoolValidationStatus(
		() => props.value,
	);

	// the pickers are a group of buttons, so there is no input for the label to point at
	return (
		<div class="stack sm">
			<Label spaced={false}>{t("common:maps.mapPool")}</Label>
			<div class="stack lg">
				<CounterPickMapPoolPicker
					mapPool={props.value}
					onChange={props.onChange}
					disabled={props.disabled}
				/>
				<MapPoolValidationStatusMessage status={validationStatus()} />
			</div>
			<FormFieldMessages name={props.name} error={props.error} />
		</div>
	);
}

function ImportTeamSection(props: {
	currentTournamentId: number;
	onImport: (team: ImportableTeam) => void;
}) {
	const { t } = useTranslation(["forms"]);
	const [isOpen, setIsOpen] = createSignal(false);
	const teamsRef: { current: ImportableTeam[] } = { current: [] };

	const handleApply = (values: ImportTeamFormValues) => {
		const importedTeam = teamsRef.current.find(
			(team) => String(team.id) === values.sourceTournamentTeamId,
		);
		if (importedTeam) {
			props.onImport(importedTeam);
		}
		setIsOpen(false);
	};

	return (
		<div class="mr-auto">
			<SendouButton
				variant="outlined"
				size="small"
				icon={<Import />}
				onClick={() => setIsOpen(true)}
			>
				{t("forms:regImportTeam")}
			</SendouButton>
			<Show when={isOpen()}>
				<SendouDialog
					heading={t("forms:regImportTeam")}
					onClose={() => setIsOpen(false)}
				>
					<SendouForm
						schema={importTeamFormSchema}
						onApply={handleApply}
						submitButtonText={t("forms:regImportTeam")}
					>
						<ImportTeamFields
							currentTournamentId={props.currentTournamentId}
							teamsRef={teamsRef}
						/>
					</SendouForm>
				</SendouDialog>
			</Show>
		</div>
	);
}

function ImportTeamFields(props: {
	currentTournamentId: number;
	teamsRef: { current: ImportableTeam[] };
}) {
	const form = useFormFieldContext();
	const sourceTournamentTeamId = useFormValue("sourceTournamentTeamId");
	const [teams, setTeams] = createSignal<ImportableTeam[]>([]);
	let pickedTournamentId: number | undefined;

	// the non-clearable native select shows the first option, so keep the form value in sync:
	// default to the first team, reset when the loaded teams change
	let syncedTeamIdsKey: string | undefined;
	createEffect(
		() => ({
			teams: teams(),
			current: sourceTournamentTeamId(),
		}),
		({ teams: loadedTeams, current }) => {
			props.teamsRef.current = loadedTeams;

			const teamIdsKey = loadedTeams.map((team) => team.id).join(",");
			if (teamIdsKey === syncedTeamIdsKey) return;
			syncedTeamIdsKey = teamIdsKey;

			if (loadedTeams.length === 0) return;
			if (
				typeof current === "string" &&
				loadedTeams.some((team) => String(team.id) === current)
			) {
				return;
			}
			form.setValue("sourceTournamentTeamId", String(loadedTeams[0].id));
		},
	);

	const teamOptions = (): SelectOption[] =>
		teams().map((team) => ({
			value: String(team.id),
			label: team.name,
		}));

	return (
		<>
			<FormField
				name="sourceTournamentId"
				options={
					{
						pastOnly: true,
						onTournamentSelected: (tournament) => {
							if (!tournament) return;

							pickedTournamentId = tournament.id;
							void queries
								.tournamentImportableTeams(
									String(props.currentTournamentId),
									tournament.id,
								)
								.then(
									(data) => {
										if (pickedTournamentId === tournament.id) {
											setTeams(data.teams);
										}
									},
									() =>
										toastQueue.add({
											message: "Couldn't load the teams. Try again in a moment",
											variant: "error",
										}),
								);
						},
					} satisfies TournamentSearchFieldOptions
				}
			/>
			<FormField name="sourceTournamentTeamId" options={teamOptions()} />
		</>
	);
}
