import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import {
	type Accessor,
	createContext,
	createMemo,
	For,
	Show,
	useContext,
} from "solid-js";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Plus } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { useUser } from "~/features/auth/core/user";
import * as BanStatus from "~/features/ban/core/BanStatus";
import { addModNoteSchema } from "~/features/user-page/user-page-schemas";
import { ReportsBarChart } from "~/features/user-report/components/ReportsBarChart";
import { USER_REPORT_CATEGORY_LABELS } from "~/features/user-report/user-report-constants";
import { SendouForm } from "~/form";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useMutation } from "~/hooks/useMutation";
import { invariant } from "~/utils/invariant";
import { sendouQMatchPage, userPage } from "~/utils/urls";
import * as mutations from "../api/user-page-mutations";
import * as queries from "../api/user-page-queries";
import { SubPageHeader } from "../components/SubPageHeader";
import { useUserPageLayoutData } from "../user-page-hooks";

export const route = defineFileRoute("/u/:identifier/admin", {
	preload: ({ params }) => {
		void queries.userAdminInfo(params.identifier);
	},
});

type UserAdminInfo = Awaited<ReturnType<typeof queries.userAdminInfo>>;

const UserAdminInfoContext = createContext<Accessor<UserAdminInfo>>();

export default function UserAdminPage(
	props: RouteProps<"/u/:identifier/admin">,
) {
	const layoutData = useUserPageLayoutData();
	const data = createMemo(() => queries.userAdminInfo(props.params.identifier));

	return (
		<UserAdminInfoContext value={data}>
			<div class="stack xl">
				<SubPageHeader user={layoutData().user} title={"Admin"} />
				<AccountInfos />

				<div class="stack sm">
					<Divider smallText class="font-bold">
						Friend codes
					</Divider>
					<FriendCodes />
				</div>

				<div class="stack sm">
					<Divider smallText class="font-bold">
						Mod notes
					</Divider>
					<ModNotes />
				</div>

				<div class="stack sm">
					<Divider smallText class="font-bold">
						Reports
					</Divider>
					<Reports />
				</div>

				<div class="stack sm">
					<Divider smallText class="font-bold">
						Ban log
					</Divider>
					<BanLog />
				</div>
			</div>
		</UserAdminInfoContext>
	);
}

function useUserAdminInfo() {
	const data = useContext(UserAdminInfoContext);
	invariant(data, "useUserAdminInfo used outside of the admin tab");

	return data;
}

const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
	year: "numeric",
	month: "numeric",
	day: "numeric",
	hour: "numeric",
	minute: "numeric",
};

function AccountInfos() {
	const data = useUserAdminInfo();

	return (
		<dl>
			<dt>User account created at</dt>
			<dd>
				{data().createdAt ? (
					<LocaleTime
						date={data().createdAt!}
						options={{
							year: "numeric",
							month: "numeric",
							day: "numeric",
							hour: "2-digit",
							minute: "2-digit",
						}}
					/>
				) : (
					"―"
				)}
			</dd>

			<dt>Discord account created at</dt>
			<dd>
				{data().discordAccountCreatedAt ? (
					<LocaleTime
						date={data().discordAccountCreatedAt!}
						options={{
							year: "numeric",
							month: "numeric",
							day: "numeric",
							hour: "2-digit",
							minute: "2-digit",
						}}
					/>
				) : (
					"―"
				)}
			</dd>

			<dt>Discord ID</dt>
			<dd>{data().discordId ?? "―"}</dd>

			<dt>Discord name</dt>
			<dd>{data().discordUniqueName}</dd>

			<dt>Artist role</dt>
			<dd>{data().isArtist ? "Yes" : "No"}</dd>

			<dt>Video adder role</dt>
			<dd>{data().isVideoAdder ? "Yes" : "No"}</dd>

			<dt>Tournament adder role</dt>
			<dd>{data().isTournamentOrganizer ? "Yes" : "No"}</dd>

			<dt>SQ leaderboard Plus Server admission skipped</dt>
			<dd>
				{data().plusSkippedForSeasonNth
					? `For season ${data().plusSkippedForSeasonNth}`
					: "No"}
			</dd>
		</dl>
	);
}

function ModNotes() {
	const user = useUser();
	const layoutData = useUserPageLayoutData();
	// here as a deleted note's row unmounts once the call lands
	const deleteModNote = useMutation(mutations.deleteModNote);
	const data = useUserAdminInfo();

	return (
		<Show
			when={data().modNotes && data().modNotes.length > 0}
			fallback={
				<div>
					<p class="text-center text-lighter italic">No mod notes</p>
					<NewModNoteDialog userId={layoutData().user.id} />
				</div>
			}
		>
			<div class="stack lg">
				<For each={data().modNotes} keyed={(note) => note.noteId}>
					{(note) => (
						<div>
							<LocaleTime
								date={note().createdAt}
								options={DATE_TIME_OPTIONS}
								class="font-bold"
							/>
							<p class="ml-2">By: {note().username}</p>
							<p class="ml-2 whitespace-pre-wrap">Note: {note().text}</p>
							{note().id === user()?.id ? (
								<FormWithConfirm
									dialogHeading="Delete mod note?"
									onConfirm={() => void deleteModNote(note().noteId)}
								>
									<SendouButton
										variant="minimal-destructive"
										type="submit"
										size="small"
										class="ml-2"
									>
										Delete
									</SendouButton>
								</FormWithConfirm>
							) : null}
						</div>
					)}
				</For>
				{/* remounted (closing it) when a note is added */}
				<Show when={String(data().modNotes?.length)} keyed>
					{(_notesCount) => <NewModNoteDialog userId={layoutData().user.id} />}
				</Show>
			</div>
		</Show>
	);
}

function NewModNoteDialog(props: { userId: number }) {
	return (
		<SendouDialog
			heading="Adding a new mod note"
			showCloseButton
			trigger={
				<SendouButton icon={<Plus />} class="ml-auto mt-6">
					New note
				</SendouButton>
			}
		>
			<SendouForm
				schema={addModNoteSchema}
				mutation={mutations.addModNote}
				defaultValues={{ userId: props.userId }}
			>
				{({ FormField }) => <FormField name="value" />}
			</SendouForm>
		</SendouDialog>
	);
}

function Reports() {
	const data = useUserAdminInfo();
	const formatDistanceToNow = useFormatDistanceToNow();

	return (
		<Show
			when={data().reports.length > 0}
			fallback={<p class="text-center text-lighter italic">No reports</p>}
		>
			<div class="stack md">
				<p class="font-bold">{data().reports.length} total</p>
				<ReportsBarChart monthlyCounts={data().reportsMonthlyCounts} />
				<div class="stack sm" data-testid="user-reports-list">
					<For each={data().reports} keyed={(report) => report.id}>
						{(report) => (
							<details>
								<summary>
									<span class="font-bold">
										{USER_REPORT_CATEGORY_LABELS[report().category]}
									</span>{" "}
									- By:{" "}
									<a
										href={userPage({
											id: report().reporterUserId,
											customUrl: report().reporterCustomUrl,
										})}
									>
										{report().reporterUsername}
									</a>{" "}
									- {formatDistanceToNow(report().createdAt)}
								</summary>
								<p class="ml-2 whitespace-pre-wrap">{report().description}</p>
								{report().matchId !== null ? (
									<a
										class="ml-2 text-xs"
										href={sendouQMatchPage(report().matchId!)}
									>
										SendouQ match #{report().matchId}
									</a>
								) : null}
							</details>
						)}
					</For>
				</div>
			</div>
		</Show>
	);
}

function BanLog() {
	const data = useUserAdminInfo();

	return (
		<Show
			when={data().banLogs && data().banLogs.length > 0}
			fallback={<p class="text-center text-lighter italic">No bans</p>}
		>
			<div class="stack lg" data-testid="ban-log">
				<For
					each={data().banLogs}
					keyed={(ban) => ban.createdAt.epochMilliseconds}
				>
					{(ban) => (
						<div>
							<LocaleTime
								date={ban().createdAt}
								options={DATE_TIME_OPTIONS}
								class="font-bold"
							/>
							{BanStatus.isUnban(ban()) ? (
								<p class="text-success ml-2">Unbanned</p>
							) : (
								<p class="text-warning ml-2">Banned</p>
							)}
							<p class="ml-2">By: {ban().username}</p>
							{!BanStatus.isUnban(ban()) ? (
								<p class="ml-2">
									Banned till:{" "}
									{ban().bannedUntil ? (
										<LocaleTime
											date={ban().bannedUntil!}
											options={DATE_TIME_OPTIONS}
											inline
										/>
									) : (
										"No end date set"
									)}
								</p>
							) : null}
							{!BanStatus.isUnban(ban()) ? (
								<p class="ml-2">
									Reason:{" "}
									{ban().bannedReason || (
										<span class="italic">No reason set</span>
									)}
								</p>
							) : null}
						</div>
					)}
				</For>
			</div>
		</Show>
	);
}

function FriendCodes() {
	const data = useUserAdminInfo();

	return (
		<Show
			when={data().friendCodes && data().friendCodes.length > 0}
			fallback={<p class="text-center text-lighter italic">No friend codes</p>}
		>
			<div class="stack lg">
				<For
					each={data().friendCodes}
					keyed={(fc) => fc.createdAt.epochMilliseconds}
				>
					{(fc, index) => (
						<div>
							<p class="font-bold">{fc().friendCode}</p>
							<p class="ml-2">
								{index() === 0 ? "Current" : "Past"} - Added on{" "}
								<LocaleTime
									date={fc().createdAt}
									options={DATE_TIME_OPTIONS}
									inline
								/>
							</p>
							<p class="ml-2">Submitted by: {fc().submitterUsername}</p>
						</div>
					)}
				</For>
			</div>
		</Show>
	);
}
