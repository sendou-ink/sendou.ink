import type { JSX } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Divider } from "~/components/Divider";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SquarePen } from "~/components/icons/lucide";
import type { Tables } from "~/db/tables";
import { useTournament } from "~/features/tournament/tournament-context";
import { TOURNAMENT_ORGANIZATION_ROLES } from "~/features/tournament-organization/tournament-organization-constants";
import { tournamentOrganizationEditPage } from "~/features/tournament-organization/tournament-organization-urls";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { CommonUser } from "~/utils/kysely.server";
import * as mutations from "../api/tournament-admin-mutations";
import { adminStaffFormSchema } from "../tournament-admin-staff-schemas";

export default function TournamentAdminStaffPage() {
	const [isEditing, setIsEditing] = createSignal(false);
	const tournament = useTournament();

	const staff = () =>
		tournament().ctx.staff.filter(
			(staffer) => staffer.id !== tournament().ctx.author.id,
		);

	return (
		<div class="stack lg">
			<ImplicitStaffRows />
			{isEditing() ? (
				<AddedForEventForm
					staff={staff()}
					onSuccess={() => setIsEditing(false)}
					onCancel={() => setIsEditing(false)}
				/>
			) : (
				<AddedForEventRows staff={staff()} onEdit={() => setIsEditing(true)} />
			)}
		</div>
	);
}

type EventStaff = Array<
	Pick<CommonUser, "id" | "username" | "avatar"> & {
		role: Tables["TournamentStaff"]["role"];
	}
>;

function AddedForEventForm(props: {
	staff: EventStaff;
	onSuccess: () => void;
	onCancel: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const tournament = useTournament();

	return (
		<SendouForm
			schema={adminStaffFormSchema({ isLan: tournament().isLan })}
			mutation={mutations.saveStaff}
			fullWidth
			submitButtonText={t("common:actions.save")}
			onSuccess={() => props.onSuccess()}
			secondarySubmit={
				<SendouButton variant="destructive" onClick={() => props.onCancel()}>
					{t("common:actions.cancel")}
				</SendouButton>
			}
			defaultValues={{
				tournamentId: tournament().ctx.id,
				staff: props.staff.map((staffer) => ({
					userId: staffer.id,
					role: staffer.role,
				})),
			}}
		>
			{({ FormField }) => (
				<AddedForEventSection>
					<FormField name="staff" />
				</AddedForEventSection>
			)}
		</SendouForm>
	);
}

function AddedForEventRows(props: { staff: EventStaff; onEdit: () => void }) {
	const { t } = useTranslation(["common", "tournament"]);

	return (
		<AddedForEventSection>
			{props.staff.length > 0 ? (
				<div class="stack sm">
					<For each={props.staff} keyed={(staffer) => staffer.id}>
						{(staffer) => (
							<StaffInfoRow
								user={staffer()}
								testId={`staff-row-${staffer().username}`}
								roleText={t(`tournament:staff.role.${staffer().role}`)}
							/>
						)}
					</For>
				</div>
			) : null}
			<SendouButton
				icon={<SquarePen />}
				variant="outlined"
				size="small"
				onClick={() => props.onEdit()}
				class="m-0-auto"
				data-testid="edit-staff-button"
			>
				{t("common:actions.edit")}
			</SendouButton>
		</AddedForEventSection>
	);
}

function AddedForEventSection(props: { children: JSX.Element }) {
	const { t } = useTranslation(["tournament"]);

	return (
		<div class="stack md">
			<Divider smallText>{t("tournament:staff.divider.addedForEvent")}</Divider>
			{props.children}
		</div>
	);
}

const ORGANIZATION_STAFF_ROLES: ReadonlyArray<
	Tables["TournamentOrganizationMember"]["role"]
> = TOURNAMENT_ORGANIZATION_ROLES.filter((role) => role !== "MEMBER");

/** The author and organization staff, info only as their permissions are implicit. */
function ImplicitStaffRows() {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const author = () => tournament().ctx.author;
	const organization = () => tournament().ctx.organization;

	const organizationStaff = () =>
		(organization()?.members ?? []).filter(
			(member) =>
				member.userId !== author().id &&
				ORGANIZATION_STAFF_ROLES.includes(member.role),
		);

	return (
		<div class="stack md">
			<Divider smallText>
				{t("tournament:staff.divider.fromOrganization")}
			</Divider>
			<div class="stack sm">
				<StaffInfoRow
					user={author()}
					testId="staff-author"
					roleText={`${t("tournament:staff.role.ORGANIZER")} (${t(
						"tournament:staff.author",
					)})`}
				/>
				<For each={organizationStaff()} keyed={(member) => member.userId}>
					{(member) => (
						<StaffInfoRow
							user={member()}
							roleText={`${t(
								`tournament:staff.role.${member().role === "STREAMER" ? "STREAMER" : "ORGANIZER"}`,
							)} (${t("tournament:staff.organization")})`}
						/>
					)}
				</For>
			</div>
			<Show when={organization()}>
				{(org) => (
					<LinkButton
						to={tournamentOrganizationEditPage(org().slug)}
						icon={<SquarePen />}
						variant="outlined"
						size="small"
						class="m-0-auto"
						testId="edit-org-button"
					>
						{t("tournament:staff.editOrganization")}
					</LinkButton>
				)}
			</Show>
		</div>
	);
}

function StaffInfoRow(props: {
	user: Pick<CommonUser, "id" | "username" | "avatar">;
	roleText: string;
	testId?: string;
}) {
	return (
		<div
			class="stack horizontal sm items-center text-lighter"
			data-testid={props.testId}
		>
			<Avatar size="xs" user={props.user} />
			<div>
				<div>{props.user.username}</div>
				<div class="text-xs text-capitalize">{props.roleText}</div>
			</div>
		</div>
	);
}
