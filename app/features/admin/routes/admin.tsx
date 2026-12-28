import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, createSignal, For, Show } from "solid-js";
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
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { CustomImageTile } from "~/features/chat/components/CustomImageTile";
import { useEventsTopic } from "~/features/events/events-hooks";
import { HelpdeskInbox } from "~/features/helpdesk/components/HelpdeskInbox";
import {
	SITE_HELPDESK_CATEGORIES,
	SITE_HELPDESK_INBOX_CHANNEL,
} from "~/features/helpdesk/helpdesk-constants";
import { helpdeskInboxSearchParams } from "~/features/helpdesk/helpdesk-search-params";
import * as imageValidationQueries from "~/features/img-upload/api/image-validation-queries";
import { ImageValidationQueue } from "~/features/img-upload/components/ImageValidationQueue";
import { SendouForm } from "~/form/SendouForm";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import {
	useLocationSearchParams,
	useSearchParam,
} from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { normalizeFriendCode } from "~/utils/schema";
import type { NoArgsQueryData } from "~/utils/types";
import { impersonateUrl, STOP_IMPERSONATING_URL } from "~/utils/urls";
import { ADMIN_TABS } from "../admin-constants";
import {
	banUserSchema,
	chatCustomImageSearchSchema,
	claimPlaceholderSchema,
	forcePatronSchema,
	friendCodeSearchSchema,
	linkPlayerSchema,
	migrateUserSchema,
	refreshPlusTiersSchema,
	updateFriendCodeSchema,
	userActionSchema,
} from "../admin-schemas";
import { adminSearchParams } from "../admin-search-params";
import * as mutations from "../api/admin-mutations";
import * as queries from "../api/admin-queries";
import { AdminCancels, AdminReports } from "../components/AdminModeration";
import { ModLog } from "../components/ModLog";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "../core/dev-controls";
import styles from "./admin.module.css";

export const route = defineFileRoute("/admin", {
	preload: ({ location }) => {
		void queries.adminPage();
		preloadAdminTab(new URLSearchParams(location.search));
	},
	info: {
		chatRooms: async (_params, location) => {
			const searchParams = new URLSearchParams(location.search);
			if (adminSearchParams.parse(searchParams).tab !== "HELPDESK") return [];

			return queries.siteHelpdeskChatRooms(
				helpdeskInboxSearchParams.parse(searchParams).post,
			);
		},
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

type AdminPageData = NoArgsQueryData<typeof queries.adminPage>;

export default function AdminPage() {
	useMetaTags(() => ({ title: "Admin Panel" }));
	const isStaff = useHasRole("STAFF");
	const data = createLiveData(queries.adminPage);

	// is dev user or is someone impersonating another user (allow them to stop)
	return (
		<Show
			when={isStaff() || DANGEROUS_CAN_ACCESS_DEV_CONTROLS}
			fallback={
				<Main>
					<Impersonate isImpersonating={data().isImpersonating} />
				</Main>
			}
		>
			<Main bigger>
				<AdminTabs data={data()} />
			</Main>
		</Show>
	);
}

function AdminTabs(props: { data: AdminPageData }) {
	const { t } = useTranslation(["helpdesk"]);
	const params = useLocationSearchParams(adminSearchParams);
	const [, setTab] = useSearchParam(adminSearchParams, "tab");

	return (
		<SendouTabs
			// not shown ahead of the navigation: the panels read their queries' arguments from the location
			selectedKey={params().tab}
			onSelectionChange={(key) =>
				setTab(ADMIN_TABS.find((candidate) => candidate === key) ?? "HELPDESK")
			}
		>
			<SendouTabList>
				<SendouTab
					id="HELPDESK"
					icon={<LifeBuoy />}
					number={props.data.counts?.openHelpdeskPosts}
					data-testid="admin-helpdesk-tab"
				>
					{t("helpdesk:title")}
				</SendouTab>
				<SendouTab
					id="IMAGES"
					icon={<Images />}
					number={props.data.counts?.unvalidatedImages}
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
				<Helpdesk />
			</SendouTabPanel>
			<SendouTabPanel id="IMAGES">
				<ImageValidation />
			</SendouTabPanel>
			<SendouTabPanel id="CANCELS">
				<Cancels />
			</SendouTabPanel>
			<SendouTabPanel id="REPORTS">
				<Reports />
			</SendouTabPanel>
			<SendouTabPanel id="MOD_LOG">
				<ModActionLog />
			</SendouTabPanel>
			<SendouTabPanel id="ACTIONS" class={styles.tools}>
				<AdminActions isImpersonating={props.data.isImpersonating} />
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

function Helpdesk() {
	const inboxParams = useLocationSearchParams(helpdeskInboxSearchParams);
	const adminParams = useLocationSearchParams(adminSearchParams);
	const inbox = createLiveData(queries.siteHelpdeskInbox, () => [
		inboxParams(),
		{ ...adminParams(), tab: "HELPDESK" },
	]);

	useEventsTopic(() => SITE_HELPDESK_INBOX_CHANNEL);
	useLiveQueries([
		queries.siteHelpdeskInbox.key,
		queries.siteHelpdeskChatRooms.key,
		queries.adminPage.key,
	]);

	return (
		<Show when={inbox()}>
			{(shownInbox) => (
				<HelpdeskInbox
					inbox={shownInbox()}
					categories={SITE_HELPDESK_CATEGORIES}
				/>
			)}
		</Show>
	);
}

function ImageValidation() {
	const queue = createMemo(() => imageValidationQueries.imageValidationQueue());

	return (
		<Show when={queue()}>
			{(images) => (
				<ImageValidationQueue
					images={images().unvalidated}
					unvalidatedCount={images().unvalidatedCount}
				/>
			)}
		</Show>
	);
}

function Cancels() {
	const cancels = createMemo(() => queries.seasonCancels());

	return (
		<Show when={cancels()}>
			{(shownCancels) => <AdminCancels cancels={shownCancels()} />}
		</Show>
	);
}

function Reports() {
	const reports = createMemo(() => queries.seasonReports());

	return (
		<Show when={reports()}>
			{(shownReports) => <AdminReports reports={shownReports()} />}
		</Show>
	);
}

function ModActionLog() {
	const params = useLocationSearchParams(adminSearchParams);
	const modLog = createMemo(() =>
		queries.modLog({ month: params().modLogMonth, page: params().modLogPage }),
	);

	return (
		<Show when={modLog()}>
			{(shownModLog) => <ModLog modLog={shownModLog()} />}
		</Show>
	);
}

function FriendCodeLookUp() {
	const params = useLocationSearchParams(adminSearchParams);
	const found = createMemo(() => {
		const searched = params().friendCode;

		return searched ? queries.usersByFriendCode(searched) : null;
	});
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
			{found()?.users.length === 0 ? (
				<p>No users with friend code SW-{found()?.friendCode}</p>
			) : (
				<div class="stack lg">
					<For each={found()?.users ?? []} keyed={(user) => user.id}>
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
	const params = useLocationSearchParams(adminSearchParams);
	const lookedUpId = () => params().chatCustomImage;
	const customImage = createMemo(() => {
		const id = lookedUpId();

		return id === null ? null : queries.chatCustomImage(id);
	});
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
			{lookedUpId() === null ? null : (
				<Show
					when={customImage()}
					fallback={<p>No sticker or emote with id {lookedUpId()}</p>}
				>
					{(image) => <ChatCustomImageDetails image={image()} />}
				</Show>
			)}
		</div>
	);
}

function ChatCustomImageDetails(props: { image: queries.ChatCustomImageData }) {
	const removeChatCustomImage = useMutation(mutations.removeChatCustomImage);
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
							onConfirm={() => void removeChatCustomImage(props.image.id)}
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

function AdminActions(props: { isImpersonating: boolean }) {
	const isStaff = useHasRole("STAFF");
	const isAdmin = useHasRole("ADMIN");
	const isDev = useHasRole("DEV");

	return (
		<div class="stack lg">
			{isAdmin() || isDev() ? (
				<Impersonate isImpersonating={props.isImpersonating} />
			) : null}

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

function Impersonate(props: { isImpersonating: boolean }) {
	const [userId, setUserId] = createSignal<number>();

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
				{props.isImpersonating ? (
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
			mutation={mutations.migrateUser}
			resetOnSuccess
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
	const claimPlaceholder = useMutation(mutations.claimPlaceholder);
	const [claim, setClaim] = createSignal<v.InferOutput<
		typeof claimPlaceholderSchema
	> | null>(null);
	const [formKey, setFormKey] = createSignal(1);

	const confirmClaim = async () => {
		const claimed = await claimPlaceholder(claim()!);
		if (claimed) setFormKey((key) => key + 1);
	};

	return (
		<>
			<Show when={formKey()} keyed>
				{(_formKey) => (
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
				)}
			</Show>
			<FormWithConfirm
				isOpen={claim() !== null}
				onOpenChange={(isOpen) => {
					if (!isOpen) setClaim(null);
				}}
				dialogHeading={`Claim placeholder player ${claim()?.placeholderUserId}?`}
				description="Its tournament results, skill and stats move to the chosen user and the placeholder is deleted. This can't be undone."
				submitButtonText="Claim"
				onConfirm={() => void confirmClaim()}
			/>
		</>
	);
}

function LinkPlayer() {
	return (
		<SendouForm
			schema={linkPlayerSchema}
			mutation={mutations.linkPlayer}
			resetOnSuccess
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
			schema={userActionSchema}
			mutation={mutations.giveArtist}
			resetOnSuccess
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
			schema={userActionSchema}
			mutation={mutations.giveVideoAdder}
			resetOnSuccess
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
			schema={userActionSchema}
			mutation={mutations.givePublicMapNoteAdder}
			resetOnSuccess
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
			schema={userActionSchema}
			mutation={mutations.giveTournamentOrganizer}
			resetOnSuccess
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
			schema={userActionSchema}
			mutation={mutations.giveApiAccess}
			resetOnSuccess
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
			schema={userActionSchema}
			mutation={mutations.turnOffNoScreen}
			resetOnSuccess
			title="Turn off avoiding Splattercolor Screen"
			submitButtonText="Turn off"
		>
			{({ FormField }) => <FormField name="user" />}
		</SendouForm>
	);
}

function UpdateFriendCode() {
	return (
		<SendouForm
			schema={updateFriendCodeSchema}
			mutation={mutations.updateFriendCode}
			resetOnSuccess
			title="Update friend code"
		>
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
			mutation={mutations.forcePatron}
			resetOnSuccess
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
			mutation={mutations.banUser}
			resetOnSuccess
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
			schema={userActionSchema}
			mutation={mutations.unbanUser}
			resetOnSuccess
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
			mutation={mutations.refreshPlusTiers}
			resetOnSuccess
			title="Refresh Plus Tiers"
			submitButtonText="Refresh"
		>
			{null}
		</SendouForm>
	);
}

export const ErrorBoundary = Catcher;

function preloadAdminTab(searchParams: URLSearchParams) {
	const adminParams = adminSearchParams.parse(searchParams);

	switch (adminParams.tab) {
		case "HELPDESK":
			void queries.siteHelpdeskInbox(
				helpdeskInboxSearchParams.parse(searchParams),
				adminParams,
			);
			break;
		case "IMAGES":
			void imageValidationQueries.imageValidationQueue();
			break;
		case "CANCELS":
			void queries.seasonCancels();
			break;
		case "REPORTS":
			void queries.seasonReports();
			break;
		case "MOD_LOG":
			void queries.modLog({
				month: adminParams.modLogMonth,
				page: adminParams.modLogPage,
			});
			break;
		case "FRIEND_CODE":
			if (adminParams.friendCode) {
				void queries.usersByFriendCode(adminParams.friendCode);
			}
			break;
		case "CHAT_CUSTOM_IMAGES":
			if (adminParams.chatCustomImage) {
				void queries.chatCustomImage(adminParams.chatCustomImage);
			}
			break;
	}
}
