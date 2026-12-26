import { useLocation } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { Catcher } from "~/components/Catcher";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	Columns3,
	Gamepad2,
	History,
	ListOrdered,
	SquarePen,
	Trophy,
	Tv,
	UserCog,
	Users,
} from "~/components/icons/lucide";
import { containerClassName } from "~/components/Main";
import { Redirect } from "~/components/Redirect";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import { useUser } from "~/features/auth/core/user";
import * as calendarMutations from "~/features/calendar/api/calendar-event-mutations";
import { tournamentEditPage } from "~/features/calendar/calendar-urls";
import { useTournament } from "~/features/tournament/tournament-context";
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { RouteErrorBoundary } from "~/modules/page-routes/matches";
import { tournamentAdminPage } from "~/utils/urls";
import styles from "./to.$id.admin.module.css";

export const route = defineFileRoute("/to/:id/admin", {
	info: { standalone: true },
});

type AdminTab =
	| "teams"
	| "seeds"
	| "staff"
	| "stream"
	| "stations"
	| "board"
	| "brackets"
	| "audit";

export default function TournamentAdminLayout(props: {
	children?: JSX.Element;
}) {
	const { t } = useTranslation(["tournament", "calendar"]);
	const tournament = useTournament();
	const user = useUser();
	const location = useLocation();
	const deleteEvent = useMutation(calendarMutations.deleteEvent);

	const isOrganizer = () => tournament().isOrganizer(user());
	const showReopen = () =>
		Boolean(
			DANGEROUS_CAN_ACCESS_DEV_CONTROLS &&
				tournament().ctx.isFinalized &&
				tournament().isAdmin(user()),
		);
	const showStaffTab = () => tournament().isAdmin(user());
	const showBracketsTab = () =>
		isOrganizer() && (tournament().ctx.isFinalized ? showReopen() : true);
	const showStreamTab = () =>
		tournament().isOrganizerOrStreamer(user()) && !tournament().ctx.isFinalized;
	const isOngoingLan = () =>
		tournament().isLan && !tournament().ctx.isFinalized;
	const showStationsTab = () => isOrganizer() && isOngoingLan();
	const showBoardTab = () =>
		isOngoingLan() && tournament().canSeeStationsBoard(user());
	const showSeedsTab = () => isOrganizer() && !tournament().hasStarted;

	const adminPage = () => tournamentAdminPage(tournament().ctx.id);
	const currentTab = (): AdminTab => {
		const subPath = location.pathname
			.slice(adminPage().length)
			.replace(/^\//, "");

		return subPath === "" || subPath.startsWith("registration")
			? "teams"
			: (subPath as AdminTab);
	};

	// streamers and pool captains only get the stations board (and streamers the stream queues)
	const redirectAway = () =>
		!isOrganizer() &&
		!(showBoardTab() && currentTab() === "board") &&
		!(showStreamTab() && currentTab() === "stream");

	return (
		<Show
			when={!redirectAway()}
			fallback={
				<Show
					when={user()}
					fallback={
						<RouteErrorBoundary
							status={401}
							error={new Response(null, { status: 401 })}
							component={Catcher}
						/>
					}
				>
					<Redirect
						to={tournamentLandingPage({
							tournamentId: tournament().ctx.id,
							status: tournament().status,
						})}
					/>
				</Show>
			}
		>
			<div class={["stack lg", containerClassName("wide")]}>
				{tournament().canEditEventInfo(user()) && !tournament().hasStarted ? (
					<div class="stack horizontal items-end">
						<LinkButton
							to={tournamentEditPage(tournament().ctx.eventId)}
							size="small"
							variant="outlined"
							icon={<SquarePen />}
							testId="edit-event-info-button"
						>
							Edit event info
						</LinkButton>
						<FormWithConfirm
							dialogHeading={t("calendar:actions.delete.confirm", {
								name: tournament().ctx.name,
							})}
							onConfirm={() => void deleteEvent(tournament().ctx.eventId)}
							submitButtonTestId="delete-submit-button"
						>
							<SendouButton
								class="ml-auto"
								size="small"
								variant="minimal-destructive"
								isPending={deleteEvent.pending()}
							>
								{t("calendar:actions.delete")}
							</SendouButton>
						</FormWithConfirm>
					</div>
				) : null}
				<SendouTabs orientation="vertical" selectedKey={currentTab()}>
					<SendouTabList>
						{isOrganizer() ? (
							<SendouTab id="teams" href={adminPage()} icon={<Users />}>
								{t("tournament:admin.tab.teams")}
							</SendouTab>
						) : null}
						{showSeedsTab() ? (
							<SendouTab
								id="seeds"
								href={`${adminPage()}/seeds`}
								icon={<ListOrdered />}
							>
								{t("tournament:admin.tab.seeds")}
							</SendouTab>
						) : null}
						{showStaffTab() ? (
							<SendouTab
								id="staff"
								href={`${adminPage()}/staff`}
								icon={<UserCog />}
							>
								{t("tournament:admin.tab.staff")}
							</SendouTab>
						) : null}
						{showStreamTab() ? (
							<SendouTab
								id="stream"
								href={`${adminPage()}/stream`}
								icon={<Tv />}
							>
								{t("tournament:admin.tab.stream")}
							</SendouTab>
						) : null}
						{showBoardTab() ? (
							<SendouTab
								id="board"
								href={`${adminPage()}/board`}
								icon={<Columns3 />}
							>
								{t("tournament:admin.tab.board")}
							</SendouTab>
						) : null}
						{showStationsTab() ? (
							<SendouTab
								id="stations"
								href={`${adminPage()}/stations`}
								icon={<Gamepad2 />}
							>
								{t("tournament:admin.tab.stations")}
							</SendouTab>
						) : null}
						{showBracketsTab() ? (
							<SendouTab
								id="brackets"
								href={`${adminPage()}/brackets`}
								icon={<Trophy />}
							>
								{t("tournament:admin.tab.brackets")}
							</SendouTab>
						) : null}
						{isOrganizer() ? (
							<SendouTab
								id="audit"
								href={`${adminPage()}/audit`}
								icon={<History />}
							>
								{t("tournament:admin.tab.audit")}
							</SendouTab>
						) : null}
					</SendouTabList>
					<SendouTabPanel id={currentTab()} class={styles.panel}>
						{props.children}
					</SendouTabPanel>
				</SendouTabs>
			</div>
		</Show>
	);
}
