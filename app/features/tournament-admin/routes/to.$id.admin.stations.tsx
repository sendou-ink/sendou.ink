import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { InfoPopover } from "~/components/InfoPopover";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { STREAM_PLATFORM_NAMES } from "~/features/live-streams/live-streams-constants";
import { useTournament } from "~/features/tournament/tournament-context";
import { stationsFormSchema } from "~/features/tournament-stations/tournament-stations-schemas";
import {
	SendouForm,
	useFormFieldContext,
	useFormValue,
} from "~/form/SendouForm";
import type { ArrayItemRenderContext, SelectOption } from "~/form/types";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/tournament-admin-mutations";
import * as queries from "../api/tournament-admin-queries";

export const route = defineFileRoute("/to/:id/admin/stations", {
	preload: ({ params }) => void queries.tournamentAdminStations(params.id),
});

type LoadedStation = queries.TournamentAdminStationsData["stations"][number];

export default function TournamentAdminStationsPage(
	props: RouteProps<"/to/:id/admin/stations">,
) {
	const { t } = useTranslation(["tournament"]);
	const data = createMemo(() =>
		queries.tournamentAdminStations(props.params.id),
	);
	const tournament = useTournament();

	const castAccountOptions = (): SelectOption[] =>
		(tournament().ctx.castAccounts ?? []).map((account) => ({
			value: LiveStream.key(account),
			label: `${account.name} (${STREAM_PLATFORM_NAMES[account.platform]})`,
		}));

	// new stations get their ids on save, a stale form would recreate them on the next one
	const formKey = () =>
		`stations-${data()
			.stations.map((station) => station.id)
			.join(",")}`;

	return (
		<div class="stack md">
			<p class="text-sm text-lighter">{t("tournament:stations.explanation")}</p>
			<Show when={formKey()} keyed>
				{(_formKey) => (
					<SendouForm
						schema={stationsFormSchema}
						mutation={mutations.saveStations}
						fullWidth
						submitButtonTestId="save-stations-button"
						// deleting a station with queued matches asks first, see SubmitWithDeleteConfirm
						hideSubmitButtonWhen={(values) =>
							deletedStationsWithMatches(data().stations, values.stations)
								.length > 0
						}
						defaultValues={{
							tournamentId: tournament().ctx.id,
							loadedStationIds: data().stations.map((station) => station.id),
							autoAssign: tournament().autoAssignsStations,
							stations: data().stations.map((station) => {
								const castAccountKey = station.castAccount
									? LiveStream.key(station.castAccount)
									: null;

								return {
									stationId: station.id,
									name: station.name,
									locationNote: station.locationNote,
									castAccount: castAccountOptions().some(
										(option) => option.value === castAccountKey,
									)
										? castAccountKey
										: null,
								};
							}),
						}}
					>
						{({ FormField }) => (
							<>
								<FormField
									name="autoAssign"
									labelPopover={<AutoAssignInfoPopover />}
								/>
								<FormField name="stations">
									{(ctx: ArrayItemRenderContext) => (
										<div class="stack md">
											<FormField name={`${ctx.itemName}.name`} />
											<FormField name={`${ctx.itemName}.locationNote`} />
											{castAccountOptions().length > 0 ? (
												<FormField
													name={`${ctx.itemName}.castAccount`}
													options={castAccountOptions()}
												/>
											) : null}
										</div>
									)}
								</FormField>
								<SubmitWithDeleteConfirm stations={data().stations} />
							</>
						)}
					</SendouForm>
				)}
			</Show>
		</div>
	);
}

function SubmitWithDeleteConfirm(props: { stations: LoadedStation[] }) {
	const { t } = useTranslation(["tournament", "forms"]);
	const form = useFormFieldContext();
	const stations = useFormValue("stations");

	const deleted = () =>
		deletedStationsWithMatches(
			props.stations,
			stations() as Array<{ stationId?: unknown }> | undefined,
		);

	return (
		<Show when={deleted().length > 0}>
			<div class="mt-4 stack horizontal md mx-auto justify-center items-center">
				<FormWithConfirm
					dialogHeading={t("tournament:stations.deleteConfirm.heading")}
					description={t("tournament:stations.deleteConfirm.description", {
						stations: deleted()
							.map((station) => station.name)
							.join(", "),
					})}
					submitButtonText={t("tournament:stations.deleteConfirm.submit")}
					onConfirm={() => form.submitToServer(form.values())}
				>
					<SendouButton testId="save-stations-button">
						{t("forms:submit")}
					</SendouButton>
				</FormWithConfirm>
			</div>
		</Show>
	);
}

function deletedStationsWithMatches(
	stations: LoadedStation[],
	values: Array<{ stationId?: unknown }> | undefined,
) {
	const keptIds = new Set((values ?? []).map((value) => value.stationId));

	return stations.filter(
		(station) => station.hasQueuedMatches && !keptIds.has(station.id),
	);
}

function AutoAssignInfoPopover() {
	const { t } = useTranslation(["tournament"]);

	return (
		<InfoPopover tiny>
			<div class="stack xs text-sm">
				<div>{t("tournament:stations.autoAssign.intro")}</div>
				<ul class="stack xs">
					<li>{t("tournament:stations.autoAssign.order")}</li>
					<li>{t("tournament:stations.autoAssign.stay")}</li>
					<li>{t("tournament:stations.autoAssign.lowest")}</li>
					<li>{t("tournament:stations.autoAssign.idle")}</li>
					<li>{t("tournament:stations.autoAssign.waiting")}</li>
					<li>{t("tournament:stations.autoAssign.manual")}</li>
					<li>{t("tournament:stations.autoAssign.stream")}</li>
				</ul>
			</div>
		</InfoPopover>
	);
}
