import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { type Accessor, createMemo, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { Check, Clipboard } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { Config } from "~/config";
import { useUser } from "~/features/auth/core/user";
import { TeamGoBackButton } from "~/features/team/components/TeamGoBackButton";
import { joinTeamPage } from "~/features/team/team-urls";
import { SendouForm } from "~/form/SendouForm";
import type { ArrayItemRenderContext } from "~/form/types";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/team-mutations";
import * as queries from "../api/team-queries";
import { CUSTOM_ROLE_VALUE, updateRosterSchema } from "../team-schemas";
import { isTeamFull } from "../team-utils";

export const route = defineFileRoute("/t/:customUrl/roster", {
	preload: ({ params }) => void queries.teamRoster(params.customUrl),
});

type RosterData = Awaited<ReturnType<typeof queries.teamRoster>>;

export default function ManageTeamRosterPage(
	props: RouteProps<"/t/:customUrl/roster">,
) {
	const { t } = useTranslation(["team"]);
	const data = createMemo(() => queries.teamRoster(props.params.customUrl));

	useMetaTags(() => ({ title: "Managing team roster" }));

	return (
		<Main halfWidth class="stack lg">
			<TeamGoBackButton />
			<InviteCodeSection data={data} />
			<MemberActions data={data} />
			<SendouPopover
				trigger={
					<SendouButton
						class="self-start italic"
						size="small"
						variant="minimal"
					>
						{t("team:editorsInfo.button")}
					</SendouButton>
				}
			>
				{t("team:editorsInfo.popover")}
			</SendouPopover>
		</Main>
	);
}

function InviteCodeSection(props: { data: Accessor<RosterData> }) {
	const { t } = useTranslation(["common", "team"]);
	const data = () => props.data();
	const resetInviteCode = useMutation(mutations.resetInviteCode);
	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	const inviteLink = () =>
		`${Config.siteDomain}${joinTeamPage({
			customUrl: data().team.customUrl,
			inviteCode: data().team.inviteCode!,
		})}`;

	return (
		<Show
			when={!isTeamFull(data().team)}
			fallback={
				<Alert variation="INFO" alertClassName="mx-auto w-max">
					{t("team:roster.teamFull")}
				</Alert>
			}
		>
			<div>
				<h2 class="text-lg">{t("team:roster.inviteLink.header")}</h2>
				<div class="stack md">
					<div class="text-sm" data-testid="invite-link">
						{inviteLink()}
					</div>
					<div class="stack horizontal md">
						<SendouButton
							size="small"
							icon={copySuccess() ? <Check /> : <Clipboard />}
							onClick={() => copyToClipboard(inviteLink())}
						>
							{t("common:actions.copyToClipboard")}
						</SendouButton>
						<SendouButton
							variant="minimal-destructive"
							size="small"
							onClick={() =>
								void resetInviteCode({ customUrl: data().team.customUrl })
							}
							isPending={resetInviteCode.pending()}
							testId="reset-invite-link-button"
						>
							{t("common:actions.reset")}
						</SendouButton>
					</div>
				</div>
			</div>
		</Show>
	);
}

function MemberActions(props: { data: Accessor<RosterData> }) {
	const { t } = useTranslation(["common", "team"]);
	const data = () => props.data();
	const user = useUser();

	const isProtectedMember = (member: { id: number; isOwner: number }) =>
		Boolean(member.isOwner) || member.id === user()!.id;
	const memberById = (userId: number) =>
		data().team.members.find((m) => m.id === userId);

	return (
		<div class="stack md">
			<h2 class="text-lg">{t("team:roster.members.header")}</h2>

			<SendouForm
				fullWidth
				schema={updateRosterSchema}
				mutation={mutations.updateRoster}
				submitButtonText={t("common:actions.save")}
				defaultValues={{
					customUrl: data().team.customUrl,
					loadedMemberIds: data().team.members.map((member) => member.id),
					members: data().team.members.map((member) => ({
						userId: member.id,
						role: member.customRole ? CUSTOM_ROLE_VALUE : (member.role ?? null),
						customRole: member.customRole ?? null,
						roleType: member.roleType ?? "PLAYER",
						isManager: Boolean(member.isManager),
					})),
				}}
			>
				{({ FormField }) => (
					<FormField
						name="members"
						canRemoveItem={(item) => {
							const member = memberById((item as { userId: number }).userId);
							return Boolean(member) && !isProtectedMember(member!);
						}}
					>
						{(item: ArrayItemRenderContext) => {
							const member = () =>
								memberById((item.values as { userId: number }).userId);

							return (
								<div
									class="stack md-plus"
									data-testid={`member-row-${item.index}`}
								>
									<div
										class="stack horizontal sm items-center text-sm font-bold mb-2"
										data-testid={`member-row-username-${item.index}`}
									>
										{member() ? <Avatar size="xs" user={member()!} /> : null}
										<span class="truncate">{member()?.username}</span>
									</div>
									<FormField name={`${item.itemName}.role`} />
									{(item.values as { role: string | null }).role ===
									CUSTOM_ROLE_VALUE ? (
										<>
											<FormField name={`${item.itemName}.customRole`} />
											<FormField name={`${item.itemName}.roleType`} />
										</>
									) : null}
									{member() && !isProtectedMember(member()!) ? (
										<FormField name={`${item.itemName}.isManager`} />
									) : null}
								</div>
							);
						}}
					</FormField>
				)}
			</SendouForm>
		</div>
	);
}
