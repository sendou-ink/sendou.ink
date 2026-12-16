import { createSignal, For, Show } from "solid-js";
import type * as v from "valibot";
import { Catcher } from "~/components/Catcher";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { UserSearch } from "~/components/elements/UserSearch";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	CircleSlash,
	Flag,
	Images,
	LifeBuoy,
	ScrollText,
	Search,
	Sticker,
	Trash,
	Wrench,
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { UserLink } from "~/components/UserLink";
import { CustomImageTile } from "~/features/chat/components/CustomImageTile";
import { HelpdeskInbox } from "~/features/helpdesk/components/HelpdeskInbox";
import {
	SITE_HELPDESK_CATEGORIES,
	SITE_HELPDESK_INBOX_CHANNEL,
} from "~/features/helpdesk/helpdesk-constants";
import { ImageValidationQueue } from "~/features/img-upload/components/ImageValidationQueue";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { normalizeFriendCode } from "~/utils/schema";
import { impersonateUrl, STOP_IMPERSONATING_URL } from "~/utils/urls";
import { ADMIN_TABS } from "../admin-constants";
import {
	banUserSchema,
	chatCustomImageSearchSchema,
	claimPlaceholderSchema,
	forcePatronSchema,
	friendCodeSearchSchema,
	giveApiAccessSchema,
	giveArtistSchema,
	givePublicMapNoteAdderSchema,
	giveTournamentOrganizerSchema,
	giveVideoAdderSchema,
	linkPlayerSchema,
	migrateUserSchema,
	refreshPlusTiersSchema,
	turnOffNoScreenSchema,
	unbanUserSchema,
	updateFriendCodeSchema,
} from "../admin-schemas";
import { adminSearchParams } from "../admin-search-params";
import { AdminCancels, AdminReports } from "../components/AdminModeration";
import { ModLog } from "../components/ModLog";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "../core/dev-controls";
import type { loader } from "../loaders/admin.server";
import styles from "./admin.module.css";

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Admin Panel",
		location: args.location,
	});
};

export default function AdminPage() {
	const isStaff = useHasRole("STAFF");

	// is dev user or is someone impersonating another user (allow them to stop)
	return (
		<Show
			when={isStaff() || DANGEROUS_CAN_ACCESS_DEV_CONTROLS}
			fallback={
				<Main>
					<Impersonate />
				</Main>
			}
		>
			<Main bigger>
				<AdminTabs />
			</Main>
		</Show>
	);
}

function AdminTabs() {
	const { t } = useTranslation(["helpdesk"]);
	const data = useLoaderData<typeof loader>();
	const [tab, setTab] = useSearchParam(adminSearchParams, "tab");

	return (
		<SendouTabs
			selectedKey={tab()}
			onSelectionChange={(key) =>
				setTab(ADMIN_TABS.find((candidate) => candidate === key) ?? "HELPDESK")
			}
		>
			<SendouTabList>
				<SendouTab
					id="HELPDESK"
					icon={<LifeBuoy />}
					number={data.inbox?.openCount}
					data-testid="admin-helpdesk-tab"
				>
					{t("helpdesk:title")}
				</SendouTab>
				<SendouTab
					id="IMAGES"
					icon={<Images />}
					number={data.images?.unvalidatedCount}
				>
					Images
				</SendouTab>
				<SendouTab id="CANCELS" icon={<CircleSlash />}>
					SendouQ cancels
				</SendouTab>
				<SendouTab id="REPORTS" icon={<Flag />}>
					Reports
				</SendouTab>
				<SendouTab id="MOD_LOG" icon={<ScrollText />}>
					Mod log
				</SendouTab>
				<SendouTab id="ACTIONS" icon={<Wrench />}>
					Actions
				</SendouTab>
				<SendouTab id="FRIEND_CODE" icon={<Search />}>
					Friend code look-up
				</SendouTab>
				<SendouTab id="CHAT_CUSTOM_IMAGES" icon={<Sticker />}>
					Stickers & emotes
				</SendouTab>
			</SendouTabList>
			<SendouTabPanel id="HELPDESK">
				<Show when={data.inbox}>
					{(inbox) => (
						<HelpdeskInbox
							inbox={inbox()}
							categories={SITE_HELPDESK_CATEGORIES}
							channel={SITE_HELPDESK_INBOX_CHANNEL}
						/>
					)}
				</Show>
			</SendouTabPanel>
			<SendouTabPanel id="IMAGES">
				<Show when={data.images}>
					{(images) => (
						<ImageValidationQueue
							images={images().unvalidated}
							unvalidatedCount={images().unvalidatedCount}
						/>
					)}
				</Show>
			</SendouTabPanel>
			<SendouTabPanel id="CANCELS">
				<Show when={data.cancels}>
					{(cancels) => <AdminCancels cancels={cancels()} />}
				</Show>
			</SendouTabPanel>
			<SendouTabPanel id="REPORTS">
				<Show when={data.reports}>
					{(reports) => <AdminReports reports={reports()} />}
				</Show>
			</SendouTabPanel>
			<SendouTabPanel id="MOD_LOG">
				<Show when={data.modLog}>
					{(modLog) => <ModLog modLog={modLog()} />}
				</Show>
			</SendouTabPanel>
			<SendouTabPanel id="ACTIONS" class={styles.tools}>
				<AdminActions />
			</SendouTabPanel>
			<SendouTabPanel id="FRIEND_CODE" class={styles.tools}>
				<FriendCodeLookUp />
			</SendouTabPanel>
			<SendouTabPanel id="CHAT_CUSTOM_IMAGES" class={styles.tools}>
				<ChatCustomImageLookUp />
			</SendouTabPanel>
		</SendouTabs>
	);
}

function FriendCodeLookUp() {
	const data = useLoaderData<typeof loader>();
	const [friendCode, setFriendCode] = useSearchParam(
		adminSearchParams,
		"friendCode",
	);

	return (
		<div class="stack lg">
			<SendouForm
				schema={friendCodeSearchSchema}
				defaultValues={{ friendCode: friendCode() ?? "" }}
				submitButtonText="Search"
				onApply={({ friendCode: newFriendCode }) =>
					setFriendCode(normalizeFriendCode(newFriendCode))
				}
			>
				{({ FormField }) => <FormField name="friendCode" />}
			</SendouForm>
			{data.friendCodeSearch?.users.length === 0 ? (
				<p>No users with friend code SW-{data.friendCodeSearch.friendCode}</p>
			) : (
				<div class="stack lg">
					<For
						each={data.friendCodeSearch?.users ?? []}
						keyed={(user) => user.id}
					>
						{(user) => <UserLink user={user()} size="sm" />}
					</For>
				</div>
			)}
		</div>
	);
}

const CUSTOM_IMAGE_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
	dateStyle: "medium",
	timeStyle: "short",
};

function ChatCustomImageLookUp() {
	const data = useLoaderData<typeof loader>();
	const [customImageId, setCustomImageId] = useSearchParam(
		adminSearchParams,
		"chatCustomImage",
	);

	return (
		<div class="stack lg">
			<SendouForm
				schema={chatCustomImageSearchSchema}
				title="Custom chat sticker or emote"
				defaultValues={
					customImageId() ? { customImageId: customImageId()! } : undefined
				}
				submitButtonText="Look up"
				onApply={({ customImageId: newId }) => setCustomImageId(newId)}
			>
				{({ FormField }) => <FormField name="customImageId" />}
			</SendouForm>
			<p class="text-sm text-lighter">
				Copy a sticker or emote ID by clicking it in chat.
			</p>
			{customImageId() === null ? null : (
				<Show
					when={data.chatCustomImage}
					fallback={<p>No sticker or emote with id {customImageId()}</p>}
				>
					{(image) => <ChatCustomImageDetails image={image()} />}
				</Show>
			)}
		</div>
	);
}

function ChatCustomImageDetails(props: {
	image: NonNullable<Awaited<ReturnType<typeof loader>>["chatCustomImage"]>;
}) {
	const isRemoved = () => props.image.moderatorRemovedAt !== null;
	const kindName = () => (props.image.kind === "EMOTE" ? "emote" : "sticker");

	return (
		<div class="stack md items-start" data-testid="admin-chat-custom-image">
			{isRemoved() ? null : (
				<div class={styles.customImageTile}>
					<CustomImageTile
						kind={props.image.kind}
						name={props.image.name}
						fileName={props.image.fileName}
					>
						<FormWithConfirm
							dialogHeading={`Remove ${kindName()} "${props.image.name}"?`}
							description="Its file is deleted and old messages show a placeholder instead. This can't be undone."
							submitButtonText="Remove"
							fields={[
								["_action", "REMOVE_CHAT_CUSTOM_IMAGE"],
								["customImageId", props.image.id],
							]}
						>
							<SendouButton
								icon={<Trash />}
								variant="minimal-destructive"
								size="small"
							>
								Remove
							</SendouButton>
						</FormWithConfirm>
					</CustomImageTile>
				</div>
			)}
			<dl class={styles.customImageFacts}>
				<dt>Id</dt>
				<dd>{props.image.id}</dd>
				<dt>Kind</dt>
				<dd>{props.image.kind === "EMOTE" ? "Emote" : "Sticker"}</dd>
				<dt>Name</dt>
				<dd>{props.image.name}</dd>
				<dt>Owner</dt>
				<dd>
					<UserLink user={props.image.owner} size="xxs" />
				</dd>
				<dt>Uploaded</dt>
				<dd>
					<LocaleTime
						date={props.image.createdAt}
						options={CUSTOM_IMAGE_DATE_OPTIONS}
					/>
				</dd>
				{isRemoved() ? (
					<>
						<dt>Removed by a moderator</dt>
						<dd>
							<LocaleTime
								date={props.image.moderatorRemovedAt!}
								options={CUSTOM_IMAGE_DATE_OPTIONS}
							/>
						</dd>
					</>
				) : props.image.deletedAt !== null ? (
					<>
						<dt>Deleted by owner</dt>
						<dd>
							<LocaleTime
								date={props.image.deletedAt!}
								options={CUSTOM_IMAGE_DATE_OPTIONS}
							/>
						</dd>
					</>
				) : null}
			</dl>
		</div>
	);
}

function AdminActions() {
	const isStaff = useHasRole("STAFF");
	const isAdmin = useHasRole("ADMIN");
	const isDev = useHasRole("DEV");

	return (
		<div class="stack lg">
			{isAdmin() || isDev() ? <Impersonate /> : null}

			{isStaff() ? <LinkPlayer /> : null}
			{isStaff() ? <GiveArtist /> : null}
			{isStaff() ? <GiveVideoAdder /> : null}
			{isStaff() ? <GivePublicMapNoteAdder /> : null}
			{isAdmin() ? <GiveTournamentOrganizer /> : null}
			{isAdmin() ? <GiveApiAccess /> : null}
			{isStaff() ? <UpdateFriendCode /> : null}
			{isStaff() ? <TurnOffNoScreen /> : null}
			{isStaff() ? <MigrateUser /> : null}
			{isStaff() ? <ClaimPlaceholder /> : null}
			{isAdmin() ? <ForcePatron /> : null}
			{isStaff() ? <BanUser /> : null}
			{isStaff() ? <UnbanUser /> : null}
			{isAdmin() ? <RefreshPlusTiers /> : null}
		</div>
	);
}

function Impersonate() {
	const [userId, setUserId] = createSignal<number>();
	const data = useLoaderData<typeof loader>();

	return (
		<form method="post" action={impersonateUrl(userId() ?? 0)} class="stack md">
			<h2>Impersonate user</h2>
			<UserSearch
				label="User to log in as"
				onChange={(newUser) => setUserId(newUser?.id)}
			/>
			<div class="stack horizontal md">
				<SendouButton type="submit" isDisabled={!userId()}>
					Go
				</SendouButton>
				{data.isImpersonating ? (
					<SendouButton type="submit" formaction={STOP_IMPERSONATING_URL}>
						Stop impersonating
					</SendouButton>
				) : null}
			</div>
		</form>
	);
}

function MigrateUser() {
	return (
		<SendouForm
			schema={migrateUserSchema}
			title="Migrate user data"
			submitButtonText="Migrate"
		>
			{({ FormField }) => (
				<>
					<FormField name="oldUser" />
					<FormField name="newUser" />
				</>
			)}
		</SendouForm>
	);
}

function ClaimPlaceholder() {
	const [claim, setClaim] = createSignal<v.InferOutput<
		typeof claimPlaceholderSchema
	> | null>(null);

	return (
		<>
			<SendouForm
				schema={claimPlaceholderSchema}
				title="Claim placeholder"
				submitButtonText="Claim"
				onApply={(values) => setClaim(values)}
			>
				{({ FormField }) => (
					<>
						<FormField name="placeholderUserId" />
						<FormField name="user" />
					</>
				)}
			</SendouForm>
			<FormWithConfirm
				isOpen={claim() !== null}
				onOpenChange={(isOpen) => {
					if (!isOpen) setClaim(null);
				}}
				dialogHeading={`Claim placeholder player ${claim()?.placeholderUserId}?`}
				description="Its tournament results, skill and stats move to the chosen user and the placeholder is deleted. This can't be undone."
				submitButtonText="Claim"
				fields={
					claim()
						? [
								["_action", "CLAIM_PLACEHOLDER"],
								["placeholderUserId", claim()!.placeholderUserId],
								["user", claim()!.user],
							]
						: []
				}
			/>
		</>
	);
}

function LinkPlayer() {
	return (
		<SendouForm
			schema={linkPlayerSchema}
			title="Link player"
			submitButtonText="Link player"
		>
			{({ FormField }) => (
				<>
					<FormField name="user" />
					<FormField name="playerId" />
				</>
			)}
		</SendouForm>
	);
}

function GiveArtist() {
	return (
		<SendouForm
			schema={giveArtistSchema}
			title="Add as artist"
			submitButtonText="Add as artist"
		>
			{({ FormField }) => <FormField name="user" />}
		</SendouForm>
	);
}

function GiveVideoAdder() {
	return (
		<SendouForm
			schema={giveVideoAdderSchema}
			title="Give video adder"
			submitButtonText="Add as video adder"
		>
			{({ FormField }) => <FormField name="user" />}
		</SendouForm>
	);
}

function GivePublicMapNoteAdder() {
	return (
		<SendouForm
			schema={givePublicMapNoteAdderSchema}
			title="Give public map note adder"
			submitButtonText="Add as public map note adder"
		>
			{({ FormField }) => <FormField name="user" />}
		</SendouForm>
	);
}

function GiveTournamentOrganizer() {
	return (
		<SendouForm
			schema={giveTournamentOrganizerSchema}
			title="Give tournament organizer"
			submitButtonText="Add as tournament organizer"
		>
			{({ FormField }) => <FormField name="user" />}
		</SendouForm>
	);
}

function GiveApiAccess() {
	return (
		<SendouForm
			schema={giveApiAccessSchema}
			title="Give API access"
			submitButtonText="Grant API access"
		>
			{({ FormField }) => <FormField name="user" />}
		</SendouForm>
	);
}

function TurnOffNoScreen() {
	return (
		<SendouForm
			schema={turnOffNoScreenSchema}
			title="Turn off avoiding Splattercolor Screen"
			submitButtonText="Turn off"
		>
			{({ FormField }) => <FormField name="user" />}
		</SendouForm>
	);
}

function UpdateFriendCode() {
	return (
		<SendouForm schema={updateFriendCodeSchema} title="Update friend code">
			{({ FormField }) => (
				<>
					<FormField name="user" />
					<FormField name="friendCode" />
				</>
			)}
		</SendouForm>
	);
}

function ForcePatron() {
	return (
		<SendouForm
			schema={forcePatronSchema}
			title="Force patron"
			submitButtonText="Save"
		>
			{({ FormField }) => (
				<>
					<FormField name="user" />
					<FormField name="patronTier" />
					<FormField name="patronExpiresAt" />
				</>
			)}
		</SendouForm>
	);
}

function BanUser() {
	return (
		<SendouForm
			schema={banUserSchema}
			title={<span class="text-warning">Ban user</span>}
			submitButtonText="Save"
		>
			{({ FormField }) => (
				<>
					<FormField name="user" />
					<FormField name="expiresAt" />
					<FormField name="reason" />
				</>
			)}
		</SendouForm>
	);
}

function UnbanUser() {
	return (
		<SendouForm
			schema={unbanUserSchema}
			title={<span class="text-warning">Unban user</span>}
			submitButtonText="Save"
		>
			{({ FormField }) => <FormField name="user" />}
		</SendouForm>
	);
}

function RefreshPlusTiers() {
	return (
		<SendouForm
			schema={refreshPlusTiersSchema}
			title="Refresh Plus Tiers"
			submitButtonText="Refresh"
		>
			{null}
		</SendouForm>
	);
}

export const ErrorBoundary = Catcher;
