import { useLocation } from "@solidjs/router";
import {
	type ComponentProps,
	createSignal,
	For,
	onSettled,
	Show,
} from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { SendouSection } from "~/components/elements/Section";
import { Input } from "~/components/Input";
import { Search, UserRound } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import * as searchQueries from "~/features/search/api/search-queries";
import { useFetcher } from "~/glue/fetcher";
import { useDebounce } from "~/hooks/useDebounce";
import { logger } from "~/utils/logger";
import type { DevApp } from "../../dev-tools-types";
import { DEV_IDENTITY_URL, logInAsUrl } from "../../dev-tools-urls";
import type { DevIdentityLoaderData } from "../../routes/dev.identity";
import { DevChip } from "../DevUi";
import styles from "./IdentityApp.module.css";

export const identityDevApp: DevApp = {
	id: "identity",
	title: "Identity",
	description: "Who you are and who else you could be",
	icon: () => <IdentityIcon />,
	size: "md",
	Component: IdentityApp,
};

const SEARCH_DEBOUNCE_MS = 200;

function IdentityApp() {
	const user = useUser();
	const fetcher = useFetcher<DevIdentityLoaderData>();
	const location = useLocation();
	const returnTo = () => `${location.pathname}${location.search}`;

	onSettled(() => {
		void fetcher.load(DEV_IDENTITY_URL);
	});

	return (
		<div class="stack md">
			<SendouSection title="You">
				<Show when={user()} fallback={<p class="text-lighter">Logged out</p>}>
					{(loggedInUser) => (
						<div class="stack horizontal sm items-center">
							<Avatar user={loggedInUser()} size="xs" />
							<div class="stack xs">
								<span class="font-semi-bold">
									{loggedInUser().username}{" "}
									<span class="text-xs text-lighter">#{loggedInUser().id}</span>
								</span>
								<span class={styles.roles}>
									{loggedInUser().plusTier ? (
										<DevChip tone="accent">+{loggedInUser().plusTier}</DevChip>
									) : null}
									<For each={loggedInUser().roles}>
										{(role) => <DevChip tone="info">{role}</DevChip>}
									</For>
									{loggedInUser().roles.length === 0 &&
									!loggedInUser().plusTier ? (
										<DevChip>No roles</DevChip>
									) : null}
								</span>
							</div>
						</div>
					)}
				</Show>
				<Show when={fetcher.data()?.isImpersonating ? fetcher.data() : null}>
					{(data) => (
						<Alert variation="WARNING" tiny>
							{data().realUser
								? `Impersonating. Really ${data().realUser?.username} (#${data().realUser?.id}). `
								: "Impersonating without a session of your own. "}
							{/* a resource route: the router would render it as a page instead of loading it */}
							<a
								href={logInAsUrl({ userId: null, returnTo: returnTo() })}
								rel="external"
							>
								{data().realUser ? "Back to own account" : "Log out"}
							</a>
						</Alert>
					)}
				</Show>
			</SendouSection>

			<SendouSection title="Seeded users">
				<p class="text-xs text-lighter">
					Their ids grant them roles, see QUICK_LOG_IN_USERS
				</p>
				<div class={styles.userGrid}>
					<For each={fetcher.data()?.quickUsers ?? []}>
						{(quickUser) => (
							<UserLink
								user={quickUser}
								caption={quickUser.label}
								href={logInAsUrl({
									userId: quickUser.id,
									returnTo: returnTo(),
								})}
								isCurrent={quickUser.id === user()?.id}
							/>
						)}
					</For>
				</div>
				{fetcher.data() && fetcher.data()?.quickUsers.length === 0 ? (
					<p class="no-results">
						None of them exist, reseed from the Server app
					</p>
				) : null}
			</SendouSection>

			<Show
				when={
					fetcher.data() && (fetcher.data()?.scenarioRuns.length ?? 0) > 0
						? fetcher.data()
						: null
				}
			>
				{(data) => (
					<SendouSection title="From scenarios">
						<p class="text-xs text-lighter">
							Opens the page the scenario landed on
						</p>
						<div class={styles.userGrid}>
							<For each={data().scenarioRuns}>
								{(run) => (
									<UserLink
										user={run.user}
										caption={run.title}
										href={logInAsUrl({
											userId: run.userId,
											returnTo: run.path,
										})}
										isCurrent={run.userId === user()?.id}
									/>
								)}
							</For>
						</div>
					</SendouSection>
				)}
			</Show>

			<SendouSection title="Anyone else">
				<UserSearch returnTo={returnTo()} />
			</SendouSection>
		</div>
	);
}

function UserLink(props: {
	user: ComponentProps<typeof Avatar>["user"] & {
		id: number;
		username: string;
	};
	caption: string;
	href: string;
	isCurrent: boolean;
}) {
	return (
		<a
			class={styles.userLink}
			href={props.href}
			// a resource route: the router would render it as a page instead of loading it
			rel="external"
			aria-current={props.isCurrent ? "true" : undefined}
		>
			<Avatar user={props.user} size="xxs" />
			<span class={styles.userLinkText}>
				<span class="truncate font-semi-bold">
					{props.user.username}{" "}
					<span class="text-xs text-lighter">#{props.user.id}</span>
				</span>
				<span class="truncate text-xs text-lighter">{props.caption}</span>
			</span>
		</a>
	);
}

function UserSearch(props: { returnTo: string }) {
	const [query, setQuery] = createSignal("");
	const [searchData, setSearchData] = createSignal<searchQueries.SearchData>();
	let latestSearch = 0;

	useDebounce(
		() => {
			if (!query().trim()) return;

			const searchId = ++latestSearch;
			void searchQueries
				.search({ query: query().trim(), type: "users", limit: 8 })
				.then(
					(data) => {
						if (searchId === latestSearch) setSearchData(() => data);
					},
					(error) => logger.warn("Search failed", error),
				);
		},
		SEARCH_DEBOUNCE_MS,
		() => query(),
	);

	const users = () => {
		const data = searchData();

		return query().trim() && data
			? data.results.flatMap((result) =>
					result.type === "user" ? [result] : [],
				)
			: [];
	};

	return (
		<div class="stack sm">
			<Input
				placeholder="Username, Discord id or profile URL"
				aria-label="Search users"
				value={query()}
				onChange={(event) => setQuery(event.currentTarget.value)}
				icon={<Search />}
			/>
			{users().length > 0 ? (
				<div class={styles.userGrid}>
					<For each={users()} keyed={(result) => result.id}>
						{(result) => (
							<UserLink
								user={{ ...result(), username: result().name }}
								caption={result().inGameName ?? `#${result().id}`}
								href={logInAsUrl({
									userId: result().id,
									returnTo: props.returnTo,
								})}
								isCurrent={false}
							/>
						)}
					</For>
				</div>
			) : null}
			{query().trim() && searchData() && users().length === 0 ? (
				<p class="no-results">No users found</p>
			) : null}
		</div>
	);
}

function IdentityIcon() {
	const user = useUser();

	return (
		<Show when={user()} fallback={<UserRound />}>
			{(loggedInUser) => (
				<Avatar
					user={loggedInUser()}
					size="xxxsm"
					class={styles.toolbarAvatar}
				/>
			)}
		</Show>
	);
}
