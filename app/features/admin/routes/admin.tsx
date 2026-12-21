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
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import type { MetaFunction, ShouldRevalidateFunction } from "react-router";
import { Form, useLoaderData } from "react-router";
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
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { UserLink } from "~/components/UserLink";
import { CustomImageTile } from "~/features/chat/components/CustomImageTile";
import { HelpdeskInbox } from "~/features/helpdesk/components/HelpdeskInbox";
import {
	SITE_HELPDESK_CATEGORIES,
	SITE_HELPDESK_INBOX_CHANNEL,
} from "~/features/helpdesk/helpdesk-constants";
import { helpdeskInboxSearchParams } from "~/features/helpdesk/helpdesk-search-params";
import { ImageValidationQueue } from "~/features/img-upload/components/ImageValidationQueue";
import { SendouForm } from "~/form/SendouForm";
import { useHasRole } from "~/modules/permissions/hooks";
import { useSearchParam } from "~/modules/search-params/hooks";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { normalizeFriendCode } from "~/utils/schema";
import { impersonateUrl, STOP_IMPERSONATING_URL } from "~/utils/urls";
import { action } from "../actions/admin.server";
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
import { loader } from "../loaders/admin.server";
import styles from "./admin.module.css";

export { action, loader };

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

// a tab switch navigates so forms post to a URL keeping the tab, but it changes no loader data
export const shouldRevalidate: ShouldRevalidateFunction = (args) =>
	adminSearchParams.shouldRevalidate(args) ||
	helpdeskInboxSearchParams.shouldRevalidate(args) ||
	opensHelpdeskWithoutPost(args);

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Admin Panel",
		location: args.location,
	});
};

export default function AdminPage() {
	const isStaff = useHasRole("STAFF");

	// is dev user or is someone impersonating another user (allow them to stop)
	if (!isStaff && !DANGEROUS_CAN_ACCESS_DEV_CONTROLS) {
		return (
			<Main>
				<Impersonate />
			</Main>
		);
	}

	return (
		<Main bigger>
			<AdminTabs />
		</Main>
	);
}

function AdminTabs() {
	const { t } = useTranslation(["helpdesk"]);
	const data = useLoaderData<typeof loader>();
	const [tab, setTab] = useSearchParam(adminSearchParams, "tab");

	return (
		<SendouTabs
			selectedKey={tab}
			onSelectionChange={(key) =>
				setTab(
					ADMIN_TABS.find((candidate) => candidate === key) ?? "HELPDESK",
					{ loader: true },
				)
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
				{data.inbox ? (
					<HelpdeskInbox
						inbox={data.inbox}
						categories={SITE_HELPDESK_CATEGORIES}
						channel={SITE_HELPDESK_INBOX_CHANNEL}
					/>
				) : null}
			</SendouTabPanel>
			<SendouTabPanel id="IMAGES">
				{data.images ? (
					<ImageValidationQueue
						images={data.images.unvalidated}
						unvalidatedCount={data.images.unvalidatedCount}
					/>
				) : null}
			</SendouTabPanel>
			<SendouTabPanel id="CANCELS">
				{data.cancels ? <AdminCancels cancels={data.cancels} /> : null}
			</SendouTabPanel>
			<SendouTabPanel id="REPORTS">
				{data.reports ? <AdminReports reports={data.reports} /> : null}
			</SendouTabPanel>
			<SendouTabPanel id="MOD_LOG">
				{data.modLog ? <ModLog modLog={data.modLog} /> : null}
			</SendouTabPanel>
			<SendouTabPanel id="ACTIONS" className={styles.tools}>
				<AdminActions />
			</SendouTabPanel>
			<SendouTabPanel id="FRIEND_CODE" className={styles.tools}>
				<FriendCodeLookUp />
			</SendouTabPanel>
			<SendouTabPanel id="CHAT_CUSTOM_IMAGES" className={styles.tools}>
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
		<div className="stack lg">
			<SendouForm
				schema={friendCodeSearchSchema}
				defaultValues={{ friendCode: friendCode ?? "" }}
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
				<div className="stack lg">
					{data.friendCodeSearch?.users.map((user) => (
						<UserLink key={user.id} user={user} size="sm" />
					))}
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
	const { chatCustomImage } = useLoaderData<typeof loader>();
	const [customImageId, setCustomImageId] = useSearchParam(
		adminSearchParams,
		"chatCustomImage",
	);

	return (
		<div className="stack lg">
			<SendouForm
				schema={chatCustomImageSearchSchema}
				title="Custom chat sticker or emote"
				defaultValues={customImageId ? { customImageId } : undefined}
				submitButtonText="Look up"
				onApply={({ customImageId: newId }) => setCustomImageId(newId)}
			>
				{({ FormField }) => <FormField name="customImageId" />}
			</SendouForm>
			<p className="text-sm text-lighter">
				Copy a sticker or emote ID by clicking it in chat.
			</p>
			{customImageId === null ? null : chatCustomImage ? (
				<ChatCustomImageDetails image={chatCustomImage} />
			) : (
				<p>No sticker or emote with id {customImageId}</p>
			)}
		</div>
	);
}

function ChatCustomImageDetails({
	image,
}: {
	image: NonNullable<Awaited<ReturnType<typeof loader>>["chatCustomImage"]>;
}) {
	const isRemoved = image.moderatorRemovedAt !== null;
	const kindName = image.kind === "EMOTE" ? "emote" : "sticker";

	return (
		<div className="stack md items-start" data-testid="admin-chat-custom-image">
			{isRemoved ? null : (
				<div className={styles.customImageTile}>
					<CustomImageTile
						kind={image.kind}
						name={image.name}
						fileName={image.fileName}
					>
						<FormWithConfirm
							dialogHeading={`Remove ${kindName} "${image.name}"?`}
							description="Its file is deleted and old messages show a placeholder instead. This can't be undone."
							submitButtonText="Remove"
							fields={[
								["_action", "REMOVE_CHAT_CUSTOM_IMAGE"],
								["customImageId", image.id],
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
			<dl className={styles.customImageFacts}>
				<dt>Id</dt>
				<dd>{image.id}</dd>
				<dt>Kind</dt>
				<dd>{image.kind === "EMOTE" ? "Emote" : "Sticker"}</dd>
				<dt>Name</dt>
				<dd>{image.name}</dd>
				<dt>Owner</dt>
				<dd>
					<UserLink user={image.owner} size="xxs" />
				</dd>
				<dt>Uploaded</dt>
				<dd>
					<LocaleTime
						date={image.createdAt}
						options={CUSTOM_IMAGE_DATE_OPTIONS}
					/>
				</dd>
				{isRemoved ? (
					<>
						<dt>Removed by a moderator</dt>
						<dd>
							<LocaleTime
								date={image.moderatorRemovedAt!}
								options={CUSTOM_IMAGE_DATE_OPTIONS}
							/>
						</dd>
					</>
				) : image.deletedAt !== null ? (
					<>
						<dt>Deleted by owner</dt>
						<dd>
							<LocaleTime
								date={image.deletedAt}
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
		<div className="stack lg">
			{isAdmin || isDev ? <Impersonate /> : null}

			{isStaff ? <LinkPlayer /> : null}
			{isStaff ? <GiveArtist /> : null}
			{isStaff ? <GiveVideoAdder /> : null}
			{isStaff ? <GivePublicMapNoteAdder /> : null}
			{isAdmin ? <GiveTournamentOrganizer /> : null}
			{isAdmin ? <GiveApiAccess /> : null}
			{isStaff ? <UpdateFriendCode /> : null}
			{isStaff ? <TurnOffNoScreen /> : null}
			{isStaff ? <MigrateUser /> : null}
			{isStaff ? <ClaimPlaceholder /> : null}
			{isAdmin ? <ForcePatron /> : null}
			{isStaff ? <BanUser /> : null}
			{isStaff ? <UnbanUser /> : null}
			{isAdmin ? <RefreshPlusTiers /> : null}
		</div>
	);
}

function Impersonate() {
	const [userId, setUserId] = React.useState<number>();
	const { isImpersonating } = useLoaderData<typeof loader>();

	return (
		<Form
			method="post"
			action={impersonateUrl(userId ?? 0)}
			className="stack md"
			reloadDocument
		>
			<h2>Impersonate user</h2>
			<UserSearch
				label="User to log in as"
				onChange={(newUser) => setUserId(newUser?.id)}
			/>
			<div className="stack horizontal md">
				<SendouButton type="submit" isDisabled={!userId}>
					Go
				</SendouButton>
				{isImpersonating ? (
					<SendouButton type="submit" formAction={STOP_IMPERSONATING_URL}>
						Stop impersonating
					</SendouButton>
				) : null}
			</div>
		</Form>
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
	const [claim, setClaim] = React.useState<v.InferOutput<
		typeof claimPlaceholderSchema
	> | null>(null);

	return (
		<>
			<SendouForm
				schema={claimPlaceholderSchema}
				title="Claim placeholder"
				submitButtonText="Claim"
				onApply={setClaim}
			>
				{({ FormField }) => (
					<>
						<FormField name="placeholderUserId" />
						<FormField name="user" />
					</>
				)}
			</SendouForm>
			<FormWithConfirm
				isOpen={claim !== null}
				onOpenChange={(isOpen) => {
					if (!isOpen) setClaim(null);
				}}
				dialogHeading={`Claim placeholder player ${claim?.placeholderUserId}?`}
				description="Its tournament results, skill and stats move to the chosen user and the placeholder is deleted. This can't be undone."
				submitButtonText="Claim"
				fields={
					claim
						? [
								["_action", "CLAIM_PLACEHOLDER"],
								["placeholderUserId", claim.placeholderUserId],
								["user", claim.user],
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
			title={<span className="text-warning">Ban user</span>}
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
			title={<span className="text-warning">Unban user</span>}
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

// the loader names the inbox's shown post in the URL only while its tab is open
function opensHelpdeskWithoutPost({
	currentUrl,
	nextUrl,
	formMethod,
}: Parameters<ShouldRevalidateFunction>[0]) {
	if (formMethod && formMethod !== "GET") return false;

	return (
		adminSearchParams.parse(currentUrl).tab !== "HELPDESK" &&
		adminSearchParams.parse(nextUrl).tab === "HELPDESK" &&
		helpdeskInboxSearchParams.parse(nextUrl).post === null
	);
}
