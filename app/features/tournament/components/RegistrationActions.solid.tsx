// twin-of: RegistrationActions.tsx@3a8d6d9fd12a
import { Match, Switch } from "solid-js";
import { LinkButton } from "~/components/elements/Button";
import {
	ClipboardCheck,
	ClipboardList,
	UserPlus,
} from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { tournamentRegisterPage, tournamentSubsPage } from "~/utils/urls";

export function RegistrationActions(props: { tournament: Tournament }) {
	const { t } = useTranslation(["tournament"]);
	const user = useUser();

	return (
		<Switch>
			<Match when={props.tournament.hasStarted}>{null}</Match>
			<Match when={props.tournament.teamMemberOfByUser(user())}>
				<div class="stack horizontal sm justify-center items-center">
					<LinkButton
						to={tournamentRegisterPage(props.tournament.ctx.id)}
						size="big"
						variant="outlined"
						icon={<ClipboardList />}
					>
						{t("tournament:join.viewRegistration")}
					</LinkButton>
				</div>
			</Match>
			<Match when={props.tournament.registrationOpen}>
				<div class="stack horizontal sm justify-center items-center">
					<LinkButton
						to={tournamentRegisterPage(props.tournament.ctx.id)}
						size="big"
						icon={<ClipboardCheck />}
						testId="register-cta"
					>
						{t("tournament:registerNow")}
					</LinkButton>
					{props.tournament.lfgEnabled ? (
						<LinkButton
							to={tournamentSubsPage(props.tournament.ctx.id)}
							size="big"
							variant="outlined"
							icon={<UserPlus />}
						>
							{t("tournament:findTeam")}
						</LinkButton>
					) : null}
				</div>
			</Match>
		</Switch>
	);
}
