import { SendouDialog } from "~/components/elements/Dialog";
import { useUser } from "~/features/auth/core/user";
import { FormField } from "~/form/FormField";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/schedule-mutations";
import { SCHEDULE_VISIBILITY_FRIENDS_VALUE } from "../availability-constants";
import { saveScheduleVisibilitySchema } from "../availability-schemas";
import type { ScheduleAudienceTeam } from "../availability-types";

/** Picks the friends and teams the user's schedule is shared with. Nothing saved yet means everyone. */
export function ScheduleVisibilityDialog(props: {
	teams: Array<ScheduleAudienceTeam>;
	close: () => void;
}) {
	const { t } = useTranslation(["schedule"]);
	const user = useUser();

	const defaultSharedWith = () => {
		const saved = user()?.preferences.scheduleVisibility;

		return saved
			? [
					...(saved.friends ? [SCHEDULE_VISIBILITY_FRIENDS_VALUE] : []),
					...props.teams
						.filter((team) => saved.teamIds.includes(team.id))
						.map((team) => String(team.id)),
				]
			: [
					SCHEDULE_VISIBILITY_FRIENDS_VALUE,
					...props.teams.map((team) => String(team.id)),
				];
	};

	return (
		<SendouDialog
			heading={t("schedule:visibility.dialogTitle")}
			onClose={props.close}
		>
			<SendouForm
				schema={saveScheduleVisibilitySchema}
				mutation={mutations.saveScheduleVisibility}
				onSuccess={props.close}
				defaultValues={{ sharedWith: defaultSharedWith() }}
			>
				<FormField
					name="sharedWith"
					options={[
						{
							value: SCHEDULE_VISIBILITY_FRIENDS_VALUE,
							label: () => t("schedule:visibility.allFriends"),
						},
						...props.teams.map((team) => ({
							value: String(team.id),
							label: () => team.name,
						})),
					]}
				/>
			</SendouForm>
		</SendouDialog>
	);
}
