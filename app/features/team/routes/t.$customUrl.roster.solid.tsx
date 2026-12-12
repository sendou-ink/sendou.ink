// twin-of: t.$customUrl.roster.tsx@b5ca89972314

import { Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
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
import { useLoaderData } from "~/glue/matches";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { loader } from "../loaders/t.$customUrl.roster.server";
import {
	CUSTOM_ROLE_VALUE,
	resetInviteLinkSchema,
	updateRosterSchema,
} from "../team-schemas";
import { isTeamFull } from "../team-utils";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Managing team roster",
		location: args.location,
	});
};

export default function ManageTeamRosterPage() {
	const { t } = useTranslation(["team"]);

	return (
		<Main halfWidth class="stack lg">
			<TeamGoBackButton />
			<InviteCodeSection />
			<MemberActions />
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

function InviteCodeSection() {
	const { t } = useTranslation(["common", "team"]);
	const data = useLoaderData<typeof loader>();
	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	const inviteLink = () =>
		`${Config.siteDomain}${joinTeamPage({
			customUrl: data.team.customUrl,
			inviteCode: data.team.inviteCode!,
		})}`;

	return (
		<Show
			when={!isTeamFull(data.team)}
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
						<ActionButton
							schema={resetInviteLinkSchema}
							action="RESET_INVITE_LINK"
							variant="minimal-destructive"
							size="small"
							testId="reset-invite-link-button"
						>
							{t("common:actions.reset")}
						</ActionButton>
					</div>
				</div>
			</div>
		</Show>
	);
}

function MemberActions() {
	const { t } = useTranslation(["common", "team"]);
	const data = useLoaderData<typeof loader>();
	const user = useUser();

	const isProtectedMember = (member: { id: number; isOwner: number }) =>
		Boolean(member.isOwner) || member.id === user()!.id;
	const memberById = (userId: number) =>
		data.team.members.find((m) => m.id === userId);

	return (
		<div class="stack md">
			<h2 class="text-lg">{t("team:roster.members.header")}</h2>

			<SendouForm
				fullWidth
				schema={updateRosterSchema}
				submitButtonText={t("common:actions.save")}
				defaultValues={{
					loadedMemberIds: data.team.members.map((member) => member.id),
					members: data.team.members.map((member) => ({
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
