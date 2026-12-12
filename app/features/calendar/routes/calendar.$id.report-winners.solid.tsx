// twin-of: calendar.$id.report-winners.tsx@87bd8e7e79ba

import { createUniqueId, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { UserSearch } from "~/components/elements/UserSearch";
import { FormMessage } from "~/components/FormMessage";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import type { CustomFieldRenderProps } from "~/form/FormField";
import { useTranslatedTexts } from "~/form/fields/FormFieldWrapper";
import { SendouForm } from "~/form/SendouForm";
import type { ArrayItemRenderContext } from "~/form/types";
import { errorMessageId } from "~/form/utils";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import type { SerializeFrom } from "~/utils/remix";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import type { Unpacked } from "~/utils/types";
import { CALENDAR_EVENT_RESULT } from "../calendar-constants";
import {
	EMPTY_REPORTED_PLAYER,
	type ReportedPlayer,
	reportWinnersFormSchema,
} from "../calendar-report-winners-schemas";
import type { loader } from "../loaders/calendar.$id.report-winners.server";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Report winners",
		image: ogPageImage("calendar"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: "calendar",
};

export default function ReportWinnersPage() {
	const { t } = useTranslation(["calendar"]);
	const data = useLoaderData<typeof loader>();

	return (
		<Main halfWidth>
			<SendouForm
				schema={reportWinnersFormSchema}
				title={t("calendar:forms.reportResultsHeader", {
					eventName: data.name,
				})}
				defaultValues={{
					participantCount: data.participantCount ?? undefined,
					teams: data.winners.map((team) => ({
						teamName: team.teamName,
						placement: team.placement,
						players: team.players.map(playerToFormValue),
					})),
				}}
			>
				{({ FormField }) => (
					<>
						<FormField name="participantCount" />
						<FormMessage type="info">
							{t("calendar:forms.reportResultsInfo")}
						</FormMessage>
						<FormField name="teams">
							{(item: ArrayItemRenderContext) => (
								<div class="stack md">
									<FormField name={`${item.itemName}.teamName`} />
									<FormField name={`${item.itemName}.placement`} />
									<FormField name={`${item.itemName}.players`}>
										{(fieldProps: CustomFieldRenderProps) => (
											<PlayersFormField {...fieldProps} />
										)}
									</FormField>
								</div>
							)}
						</FormField>
					</>
				)}
			</SendouForm>
		</Main>
	);
}

type LoadedPlayer = Unpacked<
	Unpacked<SerializeFrom<typeof loader>["winners"]>["players"]
>;

function playerToFormValue(player: LoadedPlayer): ReportedPlayer {
	return typeof player.id === "number"
		? { type: "USER", id: player.id }
		: { type: "NAME", name: player.name };
}

function PlayersFormField(props: CustomFieldRenderProps) {
	const { t } = useTranslation(["calendar"]);
	const { translatedError } = useTranslatedTexts({ error: () => props.error });
	const players = () => props.value as Array<ReportedPlayer>;

	const handlePlayerChange = (index: number, newPlayer: ReportedPlayer) => {
		props.onChange(
			players().map((player, i) => (i === index ? newPlayer : player)),
		);
	};

	return (
		<div class="stack md">
			<For each={players()} keyed={false}>
				{(player, i) => (
					<PlayerInput
						index={i}
						player={player()}
						onPlayerChange={handlePlayerChange}
					/>
				)}
			</For>
			<Show when={translatedError()}>
				{(error) => (
					<FormMessage type="error" id={errorMessageId(props.name)}>
						{error()}
					</FormMessage>
				)}
			</Show>
			<div class="stack horizontal sm mt-2">
				<SendouButton
					size="small"
					variant="outlined"
					onClick={() => props.onChange([...players(), EMPTY_REPORTED_PLAYER])}
					isDisabled={
						players().length === CALENDAR_EVENT_RESULT.MAX_PLAYERS_LENGTH
					}
				>
					{t("calendar:forms.team.player.add")}
				</SendouButton>
				<SendouButton
					size="small"
					variant="destructive"
					onClick={() => props.onChange(players().slice(0, -1))}
					isDisabled={players().length === 1}
				>
					{t("calendar:forms.team.player.remove")}
				</SendouButton>
			</div>
		</div>
	);
}

function PlayerInput(props: {
	index: number;
	player: ReportedPlayer;
	onPlayerChange: (index: number, newPlayer: ReportedPlayer) => void;
}) {
	const { t } = useTranslation(["calendar"]);
	const id = createUniqueId();

	const asPlainInput = () => props.player.type === "NAME";
	const label = () =>
		t("calendar:forms.team.player.header", { number: props.index + 1 });

	return (
		<div class="stack horizontal sm items-end">
			<div class="w-full">
				<Show
					when={asPlainInput()}
					fallback={
						<UserSearch
							label={label()}
							initialUserId={
								props.player.type === "USER"
									? (props.player.id ?? undefined)
									: undefined
							}
							onChange={(user) =>
								props.onPlayerChange(props.index, {
									type: "USER",
									id: user?.id ?? null,
								})
							}
						/>
					}
				>
					<Label for={id}>{label()}</Label>
					<input
						id={id}
						value={
							props.player.type === "NAME" ? (props.player.name ?? "") : ""
						}
						onInput={(e) =>
							props.onPlayerChange(props.index, {
								type: "NAME",
								name: e.currentTarget.value,
							})
						}
						maxlength={CALENDAR_EVENT_RESULT.MAX_PLAYER_NAME_LENGTH}
					/>
				</Show>
			</div>
			<SendouButton
				size="small"
				variant="minimal"
				onClick={() =>
					props.onPlayerChange(
						props.index,
						asPlainInput() ? EMPTY_REPORTED_PLAYER : { type: "NAME", name: "" },
					)
				}
			>
				{asPlainInput()
					? t("calendar:forms.team.player.addAsUser")
					: t("calendar:forms.team.player.addAsText")}
			</SendouButton>
		</div>
	);
}
