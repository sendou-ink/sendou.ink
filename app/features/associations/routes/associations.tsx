import type { JSX } from "@solidjs/web";
import { createUniqueId, For } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { Alert } from "~/components/Alert";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Check, Clipboard, Star, Trash } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import { UserLink } from "~/components/UserLink";
import { associationsPage } from "~/features/associations/associations-urls";
import * as Association from "~/features/associations/core/Association";
import type {
	AssociationsLoaderData,
	loader,
} from "~/features/associations/loaders/associations.server";
import { useUser } from "~/features/auth/core/user";
import { scrimsByAssociationPage } from "~/features/scrims/scrims-urls";
import { useLoaderData } from "~/glue/matches";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { SENDOU_INK_BASE_URL } from "~/utils/urls";
import { associationsPageActionSchema } from "../associations-schemas";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Associations",
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: "scrims",
};

type LoaderAssociation = AssociationsLoaderData["associations"][number];

export default function AssociationsPage(props: { children?: JSX.Element }) {
	const data = useLoaderData<typeof loader>();

	return (
		<Main class="stack lg">
			{props.children}
			<div class="stack sm">
				<Header />
			</div>
			<JoinForm />
			<For each={data.associations} keyed={(association) => association.id}>
				{(association) => <AssociationSection association={association()} />}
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
	const data = useLoaderData<typeof loader>();
	const { t } = useTranslation(["common", "scrims"]);

	return (
		<>
			{data.isInviteCodeInvalid ? (
				<Alert variation="WARNING">
					{t("scrims:associations.join.invalidInvite")}
				</Alert>
			) : data.toJoin ? (
				<div class="stack horizontal md items-center">
					<Label spaced={false}>
						{t("scrims:associations.join.title", {
							name: data.toJoin.association.name,
						})}
					</Label>
					<ActionButton
						schema={associationsPageActionSchema}
						action="JOIN_ASSOCIATION"
						fields={{ inviteCode: data.toJoin.inviteCode }}
						size="small"
					>
						{t("common:actions.join")}
					</ActionButton>
				</div>
			) : null}
		</>
	);
}

function AssociationSection(props: { association: LoaderAssociation }) {
	const { t } = useTranslation(["common", "scrims"]);
	const user = useUser();
	const canManage = useHasPermission(() => props.association, "MANAGE");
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
						fields={[
							["associationId", props.association.id],
							["_action", "DELETE_ASSOCIATION"],
						]}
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
						fields={[
							["_action", "LEAVE_ASSOCIATION"],
							["associationId", props.association.id],
						]}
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
			<ActionButton
				schema={associationsPageActionSchema}
				action="REFRESH_INVITE_CODE"
				fields={{ associationId: props.associationId }}
				variant="minimal-destructive"
				size="small"
			>
				{t("scrims:associations.shareLink.reset")}
			</ActionButton>
		</div>
	);
}

function AssociationMember(props: {
	member: LoaderAssociation["members"][number];
	associationId: number;
	canStar: boolean;
}) {
	const { t } = useTranslation(["common", "scrims"]);
	const canRemove = useHasPermission(() => props.member, "REMOVE");

	return (
		<div class="stack horizontal sm items-center justify-between">
			<div class="stack horizontal sm items-center min-w-0">
				<UserLink user={props.member} />
				{!props.canStar && props.member.role === "MANAGER" ? (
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
						<ActionButton
							schema={associationsPageActionSchema}
							action={
								props.member.role === "MANAGER"
									? "REMOVE_MANAGER"
									: "ADD_MANAGER"
							}
							fields={{
								userId: props.member.id,
								associationId: props.associationId,
							}}
							shape="square"
							variant="minimal"
							size="small"
							class="small-text"
							icon={
								<Star
									class="small-icon"
									fill={
										props.member.role === "MANAGER" ? "currentColor" : "none"
									}
								/>
							}
							aria-label={t(
								props.member.role === "MANAGER"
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
							fields={[
								["userId", props.member.id],
								["associationId", props.associationId],
								["_action", "REMOVE_MEMBER"],
							]}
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
