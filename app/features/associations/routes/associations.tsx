import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import { createMemo, createUniqueId, For, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Check, Clipboard, Star, Trash } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import { UserLink } from "~/components/UserLink";
import { associationsPage } from "~/features/associations/associations-urls";
import * as Association from "~/features/associations/core/Association";
import { useUser } from "~/features/auth/core/user";
import { scrimsByAssociationPage } from "~/features/scrims/scrims-urls";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { SENDOU_INK_BASE_URL } from "~/utils/urls";
import * as mutations from "../api/association-mutations";
import * as queries from "../api/association-queries";
import { associationsSearchParams } from "../associations-search-params";

export const route = defineFileRoute("/associations", {
	preload: ({ location }) => {
		const { inviteCode } = associationsSearchParams.parse(
			new URLSearchParams(location.search),
		);
		void queries.ownAssociations();
		void queries.associationInvite(inviteCode);
	},
	info: { standalone: true },
});

export const handle: SendouRouteHandle = {
	i18n: "scrims",
};

export default function AssociationsPage(props: { children?: JSX.Element }) {
	const associations = createMemo(() => queries.ownAssociations());
	// created here, as the association's section unmounts once the call lands
	const deleteAssociation = useMutation(mutations.deleteAssociation);
	const leaveAssociation = useMutation(mutations.leaveAssociation);

	useMetaTags(() => ({ title: "Associations" }));

	return (
		<Main class="stack lg">
			{props.children}
			<div class="stack sm">
				<Header />
			</div>
			<JoinForm />
			<For each={associations()} keyed={(association) => association.id}>
				{(association) => (
					<AssociationSection
						association={association()}
						onDelete={() => void deleteAssociation(association().id)}
						onLeave={() => void leaveAssociation(association().id)}
					/>
				)}
			</For>
		</Main>
	);
}

function Header() {
	const { t } = useTranslation(["scrims"]);

	return (
		<div>
			<h1 class="text-xl">{t("scrims:associations.title")}</h1>
			<div class="text-sm text-lighter">
				{t("scrims:associations.explanation")}
			</div>
		</div>
	);
}

function JoinForm() {
	const { t } = useTranslation(["common", "scrims"]);
	const searchParams = useLocationSearchParams(associationsSearchParams);
	const invite = createMemo(() =>
		queries.associationInvite(searchParams().inviteCode),
	);
	const joinAssociation = useMutation(mutations.joinAssociation);

	return (
		<Show
			when={!invite().isInvalid}
			fallback={
				<Alert variation="WARNING">
					{t("scrims:associations.join.invalidInvite")}
				</Alert>
			}
		>
			<Show when={invite().toJoin}>
				{(toJoin) => (
					<div class="stack horizontal md items-center">
						<Label spaced={false}>
							{t("scrims:associations.join.title", { name: toJoin().name })}
						</Label>
						<SendouButton
							size="small"
							isPending={joinAssociation.pending()}
							onClick={() => void joinAssociation(toJoin().inviteCode)}
						>
							{t("common:actions.join")}
						</SendouButton>
					</div>
				)}
			</Show>
		</Show>
	);
}

function AssociationSection(props: {
	association: queries.OwnAssociation;
	onDelete: () => void;
	onLeave: () => void;
}) {
	const { t } = useTranslation(["common", "scrims"]);
	const user = useUser();
	const canManage = useHasPermission(() => props.association, "MANAGE");
	// created here, as a removed member's row unmounts once the call lands
	const removeMember = useMutation(mutations.removeMember);
	const newAdmin = () =>
		canManage() ? Association.resolveNewAdmin(props.association.members) : null;

	return (
		<section>
			<div class="stack horizontal sm items-center justify-between">
				<h2 class="text-lg"> {props.association.name}</h2>
				{canManage() ? (
					<FormWithConfirm
						dialogHeading={t("scrims:associations.delete.title", {
							name: props.association.name,
						})}
						description={
							props.association.upcomingLimitedContentCount
								? t("scrims:associations.delete.blocked", {
										count: props.association.upcomingLimitedContentCount,
									})
								: undefined
						}
						isSubmitDisabled={Boolean(
							props.association.upcomingLimitedContentCount,
						)}
						onConfirm={() => props.onDelete()}
					>
						<SendouButton
							shape="square"
							icon={<Trash class="small-icon" />}
							class="small-text"
							variant="minimal-destructive"
							type="submit"
							data-testid="delete-association"
						/>
					</FormWithConfirm>
				) : null}
			</div>
			<div class="text-sm text-lighter">
				{t("scrims:associations.admin", {
					username: props.association.members.find((m) => m.role === "ADMIN")
						?.username,
				})}
			</div>
			<div class="stack horizontal sm items-center my-2">
				<LinkButton
					to={scrimsByAssociationPage(props.association.id)}
					variant="outlined"
					size="small"
				>
					{t("scrims:associations.viewScrims")}
				</LinkButton>
				{!canManage() || newAdmin() ? (
					<FormWithConfirm
						dialogHeading={
							newAdmin()
								? t("scrims:associations.leave.titleWithNewAdmin", {
										name: props.association.name,
										username: newAdmin()!.username,
									})
								: t("scrims:associations.leave.title", {
										name: props.association.name,
									})
						}
						onConfirm={() => props.onLeave()}
						submitButtonText={t("scrims:associations.leave.action")}
					>
						<SendouButton
							variant="minimal-destructive"
							type="submit"
							size="small"
							data-testid="leave-team-button"
						>
							{t("scrims:associations.leave.action")}
						</SendouButton>
					</FormWithConfirm>
				) : null}
			</div>
			<div class="stack sm mt-4">
				<For each={props.association.members} keyed={(member) => member.id}>
					{(member) => (
						<AssociationMember
							member={member()}
							associationId={props.association.id}
							canStar={canManage() && member().id !== user()?.id}
							onRemove={() =>
								void removeMember({
									associationId: props.association.id,
									userId: member().id,
								})
							}
						/>
					)}
				</For>
			</div>
			{canManage() ? (
				<div class="text-xs text-lighter mt-2">
					{t("scrims:associations.manager.explanation")}
				</div>
			) : null}
			{props.association.inviteCode ? (
				<AssociationInviteCodeActions
					associationId={props.association.id}
					inviteCode={props.association.inviteCode}
				/>
			) : null}
		</section>
	);
}

function AssociationInviteCodeActions(props: {
	associationId: number;
	inviteCode: string;
}) {
	const { t } = useTranslation(["common", "scrims"]);
	const { copyToClipboard, copySuccess } = useCopyToClipboard();
	const refreshInviteCode = useMutation(mutations.refreshInviteCode);
	const id = createUniqueId();

	const inviteLink = () =>
		`${SENDOU_INK_BASE_URL}${associationsPage(props.inviteCode)}`;

	return (
		<div class="mt-6">
			<label for={id}>{t("scrims:associations.shareLink.title")}</label>
			<div class="stack horizontal sm items-center">
				<input type="text" value={inviteLink()} readonly id={id} />
				<SendouButton
					shape="square"
					variant={copySuccess() ? "outlined-success" : "outlined"}
					onClick={() => copyToClipboard(inviteLink())}
					icon={copySuccess() ? <Check /> : <Clipboard />}
					aria-label="Copy to clipboard"
				/>
			</div>
			<SendouButton
				variant="minimal-destructive"
				size="small"
				isPending={refreshInviteCode.pending()}
				onClick={() => void refreshInviteCode(props.associationId)}
			>
				{t("scrims:associations.shareLink.reset")}
			</SendouButton>
		</div>
	);
}

function AssociationMember(props: {
	member: queries.OwnAssociation["members"][number];
	associationId: number;
	canStar: boolean;
	onRemove: () => void;
}) {
	const { t } = useTranslation(["common", "scrims"]);
	const canRemove = useHasPermission(() => props.member, "REMOVE");
	const setIsManager = useMutation(mutations.setIsManager);
	const isManager = () => props.member.role === "MANAGER";

	return (
		<div class="stack horizontal sm items-center justify-between">
			<div class="stack horizontal sm items-center min-w-0">
				<UserLink user={props.member} />
				{!props.canStar && isManager() ? (
					<Star
						class="small-icon"
						fill="currentColor"
						role="img"
						aria-label={t("scrims:associations.manager.label")}
					/>
				) : null}
			</div>
			{props.canStar || canRemove() ? (
				<div class="stack horizontal sm items-center">
					{props.canStar ? (
						<SendouButton
							isPending={setIsManager.pending()}
							onClick={() =>
								void setIsManager({
									userId: props.member.id,
									associationId: props.associationId,
									isManager: !isManager(),
								})
							}
							shape="square"
							variant="minimal"
							size="small"
							class="small-text"
							icon={
								<Star
									class="small-icon"
									fill={isManager() ? "currentColor" : "none"}
								/>
							}
							aria-label={t(
								isManager()
									? "scrims:associations.manager.remove"
									: "scrims:associations.manager.add",
								{ username: props.member.username },
							)}
						/>
					) : null}
					{canRemove() ? (
						<FormWithConfirm
							dialogHeading={t("scrims:associations.removeMember.title", {
								username: props.member.username,
							})}
							submitButtonText={t("common:actions.remove")}
							onConfirm={() => props.onRemove()}
						>
							<SendouButton
								shape="square"
								icon={<Trash class="small-icon" />}
								class="small-text"
								variant="minimal-destructive"
								size="small"
								type="submit"
								aria-label={t("scrims:associations.removeMember.label", {
									username: props.member.username,
								})}
							/>
						</FormWithConfirm>
					) : null}
				</div>
			) : null}
		</div>
	);
}
