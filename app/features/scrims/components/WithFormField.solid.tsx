// twin-of: WithFormField.tsx@c07a1d683d11

import * as R from "remeda";
import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js";
import type * as v from "valibot";
import {
	type SelectKey,
	SendouSelect,
	SendouSelectItem,
} from "~/components/elements/Select";
import { UserSearch } from "~/components/elements/UserSearch";
import { FormMessage } from "~/components/FormMessage";
import { useUser } from "~/features/auth/core/user";
import { SCRIM } from "~/features/scrims/scrims-constants";
import {
	FormFieldWrapper,
	useTranslatedTexts,
} from "~/form/fields/FormFieldWrapper";
import { ariaAttributes, errorMessageId } from "~/form/utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { CommonUser } from "~/utils/kysely.server";
import type { fromSchema } from "../scrims-schemas";
import styles from "./WithFormField.module.css";

type FromValue = v.InferOutput<typeof fromSchema>;

const NEW_PICKUP_KEY = "PICKUP";
/** Keeps one long username from crowding out the rest of the pick-up */
const MAX_PICKUP_USERNAME_LENGTH = 12;
/** Fits an option showing a pick-up and its members on two lines */

interface PickupRoster {
	id: number;
	users: Array<CommonUser>;
}

/** One entry of the select, carrying the form value selecting it results in. */
interface WithOption {
	key: string;
	label: string;
	/** Members of the pick-up, shown under the label */
	users?: string;
	textValue: string;
	value: FromValue;
}

interface WithFormFieldProps {
	usersTeams: Array<{
		id: number;
		name: string;
		members: Array<CommonUser>;
	}>;
	/** Pick-up rosters the user recently posted with, offered as ready made options */
	recentPickupRosters?: Array<PickupRoster>;
	name: string;
	value: unknown;
	onChange: (value: unknown) => void;
	error: string | undefined;
}

export function WithFormField(props: WithFormFieldProps) {
	const { t } = useTranslation(["scrims"]);
	const user = useUser();
	const id = createUniqueId();
	const { translatedError } = useTranslatedTexts({ error: () => props.error });
	/** Remounts the pick-up fields so they reload their initial users */
	const [pickupFieldsKey, setPickupFieldsKey] = createSignal(NEW_PICKUP_KEY);

	const fromValue = () => props.value as FromValue | null;
	const recentPickupRosters = () => props.recentPickupRosters ?? [];
	const pickupUsers = () => {
		const from = fromValue();
		return from?.mode === "PICKUP" ? from.users : [];
	};
	const teamError = () =>
		fromValue()?.mode === "TEAM" ? props.error : undefined;

	const options = createMemo((): Array<WithOption> => {
		const newPickupLabel =
			recentPickupRosters().length > 0
				? t("scrims:forms.with.pick-up-new")
				: t("scrims:forms.with.pick-up");

		return [
			...props.usersTeams.map((team) => ({
				key: `TEAM_${team.id}`,
				label: team.name,
				textValue: team.name,
				value: { mode: "TEAM" as const, teamId: team.id },
			})),
			{
				key: NEW_PICKUP_KEY,
				label: newPickupLabel,
				textValue: newPickupLabel,
				value: {
					mode: "PICKUP" as const,
					users: R.times(
						SCRIM.MAX_PICKUP_SIZE_EXCLUDING_OWNER,
						() => null,
					) as unknown as number[],
				},
			},
			...recentPickupRosters().map((roster) => {
				const usernames = roster.users.map((rosterUser) => rosterUser.username);

				return {
					key: `PICKUP_${roster.id}`,
					label: t("scrims:forms.with.pick-up"),
					users: usernames.map(truncateUsername).join(", "),
					textValue: t("scrims:forms.with.pick-up-recent", {
						users: usernames.join(", "),
					}),
					value: { mode: "PICKUP" as const, users: rosterUsers(roster) },
				};
			}),
		];
	});

	const handleSelectionChange = (key: SelectKey | null) => {
		const option = options().find((candidate) => candidate.key === key);
		if (!option) return;

		setPickupFieldsKey(option.key);
		props.onChange(option.value);
	};

	const handleUserChange = (
		selectedUser: { id: number } | null,
		index: number,
	) => {
		const from = fromValue();
		if (from?.mode !== "PICKUP") return;

		props.onChange({
			mode: "PICKUP",
			users: from.users.map((u, j) => (j === index ? selectedUser?.id : u)),
		});
	};

	const selectedKey = () => {
		const from = fromValue();
		if (from?.mode === "TEAM") return `TEAM_${from.teamId}`;

		const matchingRoster =
			from?.mode === "PICKUP"
				? recentPickupRosters().find((roster) =>
						hasSameUsers(roster, from.users),
					)
				: undefined;

		return matchingRoster ? `PICKUP_${matchingRoster.id}` : NEW_PICKUP_KEY;
	};

	return (
		<FormFieldWrapper id={id} name={props.name} error={teamError()}>
			<SendouSelect
				label={t("scrims:forms.with.title")}
				{...ariaAttributes({
					name: props.name,
					error: teamError(),
				})}
				items={options()}
				selectedKey={selectedKey()}
				onSelectionChange={handleSelectionChange}
			>
				{(option: WithOption) => (
					<SendouSelectItem id={option.key} textValue={option.textValue}>
						<div class={styles.option}>
							{option.label}
							{option.users ? (
								<span class={[styles.optionUsers, "truncate"]}>
									{option.users}
								</span>
							) : null}
						</div>
					</SendouSelectItem>
				)}
			</SendouSelect>
			{fromValue()?.mode === "PICKUP" ? (
				<div class="stack md mt-4">
					<UserSearch
						initialUserId={user()!.id}
						isDisabled
						label={t("scrims:forms.with.user", { nth: 1 })}
					/>
					<Show when={pickupFieldsKey()} keyed>
						{(_pickupFieldsKey) => (
							<For each={pickupUsers()} keyed={false}>
								{(userId, i) => (
									<UserSearch
										initialUserId={userId() ?? undefined}
										onChange={(selectedUser) =>
											handleUserChange(selectedUser, i)
										}
										isRequired={i < 3}
										label={t("scrims:forms.with.user", { nth: i + 2 })}
									/>
								)}
							</For>
						)}
					</Show>
					<Show
						when={translatedError()}
						fallback={
							<FormMessage type="info">
								{t("scrims:forms.with.explanation")}
							</FormMessage>
						}
					>
						{(error) => (
							<FormMessage type="error" id={errorMessageId(props.name)}>
								{error()}
							</FormMessage>
						)}
					</Show>
				</div>
			) : null}
		</FormFieldWrapper>
	);
}

/** Whether the pick-up as it stands still matches the roster it was filled from */
function hasSameUsers(roster: PickupRoster, userIds: Array<number | null>) {
	const selectedUserIds = userIds.filter(
		(userId) => typeof userId === "number",
	);

	return (
		R.unique(selectedUserIds).length ===
			R.unique(roster.users.map((user) => user.id)).length &&
		selectedUserIds.every((userId) =>
			roster.users.some((rosterUser) => rosterUser.id === userId),
		)
	);
}

function truncateUsername(username: string) {
	return username.length > MAX_PICKUP_USERNAME_LENGTH
		? `${username.slice(0, MAX_PICKUP_USERNAME_LENGTH).trimEnd()}…`
		: username;
}

function rosterUsers(roster: PickupRoster) {
	return [
		...roster.users.map((user) => user.id),
		...R.times(
			SCRIM.MAX_PICKUP_SIZE_EXCLUDING_OWNER - roster.users.length,
			() => null,
		),
	] as unknown as number[];
}
