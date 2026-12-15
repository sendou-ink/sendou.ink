import * as R from "remeda";
import { Show } from "solid-js";
import { Divider } from "~/components/Divider";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormMessage } from "~/components/FormMessage";
import { AvailabilityWindowText } from "~/features/availability/components/RegistrationAvailabilityPanel";
import type { CustomFieldRenderProps } from "~/form/FormField";
import { SendouForm, useFormValue } from "~/form/SendouForm";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import * as mutations from "../api/scrim-post-mutations";
import * as Scrim from "../core/Scrim";
import { SCRIM } from "../scrims-constants";
import { useScrimPosts } from "../scrims-hooks";
import { scrimRequestFormSchema } from "../scrims-schemas";
import type { ScrimPost } from "../scrims-types";
import { requestStarts } from "../scrims-utils";
import { ScrimAvailabilityRows, useRosterFit } from "./ScrimAvailability";
import { WithFormField } from "./WithFormField";

export function ScrimRequestModal(props: {
	post: ScrimPost;
	close: () => void;
}) {
	const { t, i18n } = useTranslation(["scrims"]);
	const data = useScrimPosts();
	const teams = () => data().teams.filter(Scrim.hasEnoughMembersToScrim);
	const { formatter: timeFormatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "numeric",
	});

	// only the starts still on offer: the server clips the roster schedules to
	// them, and defaulting to a time already past would show the whole roster
	// as unavailable. Once every start has passed the full list stays on offer.
	const timeOptions = () =>
		props.post.rangeEndsAt
			? requestStarts({ post: props.post, now: data().availability.now }).map(
					(startsAt) => {
						const date = databaseTimestampToDate(startsAt);

						return {
							value: String(date.getTime()),
							label: timeFormatter().format(date) ?? "",
						};
					},
				)
			: [];

	return (
		<SendouDialog
			heading={t("scrims:requestModal.title")}
			onClose={props.close}
		>
			<SendouForm
				schema={scrimRequestFormSchema}
				mutation={mutations.requestScrim}
				defaultValues={{
					scrimPostId: props.post.id,
					from:
						teams().length > 0
							? { mode: "TEAM", teamId: teams()[0].id }
							: {
									mode: "PICKUP",
									users: R.times(
										SCRIM.MAX_PICKUP_SIZE_EXCLUDING_OWNER,
										() => null,
									) as unknown as number[],
								},
					message: "",
					at:
						props.post.rangeEndsAt && timeOptions()[0]
							? timeOptions()[0].value
							: null,
				}}
			>
				{({ FormField }) => (
					<>
						<div class="font-semi-bold text-lighter italic">
							{new Intl.ListFormat(i18n.language).format(
								props.post.users.map((u) => u.username),
							)}
						</div>
						{props.post.text ? (
							<div class="text-sm text-lighter italic">{props.post.text}</div>
						) : null}
						<Divider />
						<FormField name="from">
							{(fieldProps: CustomFieldRenderProps) => (
								<WithFormField usersTeams={teams()} {...fieldProps} />
							)}
						</FormField>
						{props.post.rangeEndsAt ? (
							<FormField name="at" options={timeOptions()} />
						) : null}
						<ScrimRequestAvailability post={props.post} />
						<FormField name="message" />
						<FormMessage type="info">{t("scrims:autoCancelInfo")}</FormMessage>
					</>
				)}
			</SendouForm>
		</SendouDialog>
	);
}

/** How the roster the request is made with fits the exact slot being asked for. */
function ScrimRequestAvailability(props: { post: ScrimPost }) {
	const { t } = useTranslation(["schedule"]);
	const from = useFormValue("from") as () =>
		| { mode: "TEAM"; teamId: number }
		| { mode: "PICKUP" }
		| null;
	const at = useFormValue("at") as () => string | null;

	const teamId = () => {
		const value = from();
		return value?.mode === "TEAM" ? value.teamId : undefined;
	};
	const fit = useRosterFit({
		post: () => props.post,
		teamId,
		at: () => {
			const value = at();
			return value ? dateToDatabaseTimestamp(new Date(Number(value))) : null;
		},
	});

	return (
		<Show when={teamId() !== undefined ? fit() : null}>
			{(shownFit) => (
				<div class="stack sm">
					<div class="text-sm font-semi-bold">
						{t("schedule:registration.title")}
					</div>
					<AvailabilityWindowText window={shownFit().fit.window} />
					<ScrimAvailabilityRows fit={shownFit()} />
				</div>
			)}
		</Show>
	);
}
