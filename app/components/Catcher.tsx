import { revalidate, useLocation, useNavigate } from "@solidjs/router";
import { isServer, type JSX } from "@solidjs/web";
import {
	createEffect,
	createMemo,
	createSignal,
	isHydrating,
	Match,
	onSettled,
	Show,
	Switch,
} from "solid-js";
import * as v from "valibot";
import { RefreshCcw } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import * as rootQueries from "~/features/layout/api/root-queries";
import { useLayoutData } from "~/features/layout/LayoutDataProvider";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import * as Redirect from "~/modules/redirects/core/Redirect";
import { timeAgo } from "~/utils/dates";
import { getSessionId } from "~/utils/session-id";
import { ERROR_GIRL_IMAGE_PATH, SENDOU_INK_DISCORD_URL } from "~/utils/urls";
import { SendouButton } from "./elements/Button";
import { Image } from "./Image";
import { LogInButtonContainer } from "./layout/LogInButtonContainer";
import { Main } from "./Main";

const maintenanceReloadedAtPersisted = PersistedState.define({
	key: "maintenanceReloadedAt",
	storage: "session",
	schema: v.instance(Temporal.Instant),
	default: Temporal.Instant.fromEpochMilliseconds(0),
});

/** The error page, the fallback of an `<Errored>` boundary: `error` is what the boundary caught. */
export function Catcher(props: { error: unknown }) {
	const user = useUser();
	const location = useLocation();
	const layoutData = useLayoutData();
	const isOfDocumentLoad = isHydrating();

	onSettled(() => {
		window.scrollTo(0, 0);
		// a tab open since before a deploy may have failed on the new build's answer: its commit reloads the page
		if (!isOfDocumentLoad) layoutData.refresh();
	});

	const errorStatus = createMemo(() => errorStatusOf(props.error));

	// refresh what the layout shows of the user so e.g. a removed cookie shows the prompt to log back in
	let hasRevalidated = false;
	createEffect(errorStatus, (status) => {
		if (status !== 401) return;
		if (hasRevalidated) return;

		hasRevalidated = true;
		revalidate([
			rootQueries.viewer.key,
			rootQueries.layoutData.key,
			rootQueries.chatRoomList.key,
		]);
	});

	const isNetworkError = () =>
		props.error instanceof Error &&
		(props.error.message.includes("Failed to fetch") ||
			props.error.message.includes("NetworkError") ||
			props.error.message.includes("Load failed"));

	const errorText = () => {
		const error = props.error;
		if (!(error instanceof Error)) return;

		// on the server it is Solid's generic stand-in for the logged error, whose stack only names the server's files
		const report = isServer ? error.message : (error.stack ?? error.message);

		return `Session ID: ${getSessionId()}\nTime: ${Temporal.Now.instant().toString()}\nURL: ${location.pathname}\nUser ID: ${user()?.id ?? "Not logged in"}\n${report}`;
	};

	return (
		<Switch>
			<Match when={isNetworkError()}>
				<ErrorMain>
					<ErrorGirlImage />
					<h2 class="text-center">Connection error</h2>
					<p class="text-center">
						The server was temporarily unavailable. This is usually a brief
						network issue.
					</p>
					<div class="mt-4 stack sm items-center">
						<RefreshPageButton />
					</div>
				</ErrorMain>
			</Match>
			<Match when={errorStatus() === null}>
				<ErrorMain>
					<ErrorGirlImage />
					<h2 class="text-center">Error happened</h2>
					<p class="text-center">
						There was an unexpected error. If this keeps happening, please
						report it on <a href={SENDOU_INK_DISCORD_URL}>our Discord</a> so it
						can be fixed. Include the error message below.
					</p>
					<Show when={errorText()}>
						{(text) => (
							<div class="mt-4 stack sm items-center">
								<textarea readonly defaultValue={text()} />
								<div class="mt-2">
									<RefreshPageButton />
								</div>
							</div>
						)}
					</Show>
				</ErrorMain>
			</Match>
			<Match when={errorStatus() === 503}>
				<ServiceUnavailable />
			</Match>
			<Match when={errorStatus() === 401 && !user()}>
				<ErrorMain>
					<h2>Authentication required</h2>
					<p>This page requires you to be logged in.</p>
					<LogInButtonContainer class="mt-2">
						<SendouButton type="submit" variant="minimal">
							Log in via Discord
						</SendouButton>
					</LogInButtonContainer>
				</ErrorMain>
			</Match>
			<Match when={errorStatus() === 401}>
				<ErrorMain>
					<h2>Error 401 Unauthorized</h2>
					<GetHelp />
				</ErrorMain>
			</Match>
			<Match when={errorStatus() === 403}>
				<ErrorMain>
					<h2>Error 403 Forbidden</h2>
					<p class="text-sm text-lighter font-semi-bold">
						Your account doesn't have the required permissions to perform this
						action.
					</p>
					<GetHelp />
				</ErrorMain>
			</Match>
			<Match when={errorStatus() === 404}>
				<PageNotFound />
			</Match>
			<Match when={errorStatus()}>
				{(status) => <ErrorStatus status={status()} />}
			</Match>
		</Switch>
	);
}

/** Client side navigation to an unmatched URL never reaches the server, so `redirectsMiddleware`'s redirects are checked here too. */
function PageNotFound() {
	const location = useLocation();
	const navigate = useNavigate();
	const redirectTo = () =>
		Redirect.resolve({ pathname: location.pathname, search: location.search });

	createEffect(redirectTo, (to) => {
		if (to) {
			navigate(to, { replace: true });
		}
	});

	return (
		<Show when={!redirectTo()}>
			<ErrorMain>
				<h2>Error 404 - Page not found</h2>
				<GetHelp />
			</ErrorMain>
		</Show>
	);
}

/** Render answers with 503 during maintenance, a full reload lets it serve its static "updating" page instead. */
function ServiceUnavailable() {
	// the server has no session storage, so it (and the hydration render) always takes the reload branch
	const [shouldReload, setShouldReload] = createSignal(
		isServer || isHydrating() ? true : isReloadDue(),
	);

	onSettled(() => {
		const reload = isReloadDue();
		setShouldReload(reload);
		if (!reload) return;

		PersistedState.write(
			maintenanceReloadedAtPersisted,
			Temporal.Now.instant(),
		);
		window.location.reload();
	});

	return (
		<Show when={!shouldReload()}>
			<ErrorStatus status={503} />
		</Show>
	);
}

function isReloadDue() {
	return (
		Temporal.Instant.compare(
			PersistedState.read(maintenanceReloadedAtPersisted),
			timeAgo({ minutes: 1 }),
		) < 0
	);
}

function ErrorStatus(props: { status: number }) {
	return (
		<ErrorMain>
			<h2>Error {props.status}</h2>
			<GetHelp />
			<div class="text-sm text-lighter font-semi-bold">
				Please include the session ID and message below if any and an
				explanation on what you were doing:
			</div>
			<pre>Session ID: {getSessionId()}</pre>
		</ErrorMain>
	);
}

/** Every branch of the error page, marked so tests can assert one is not shown. */
function ErrorMain(props: { children: JSX.Element }) {
	return <Main testId="error-page">{props.children}</Main>;
}

function GetHelp() {
	return (
		<p class="mt-2">
			If you need assistance you can ask for help on{" "}
			<a href={SENDOU_INK_DISCORD_URL}>our Discord</a>
		</p>
	);
}

function ErrorGirlImage() {
	return (
		<Image
			class="m-0-auto"
			path={ERROR_GIRL_IMAGE_PATH}
			width={292}
			height={243.5}
			alt=""
		/>
	);
}

function RefreshPageButton() {
	return (
		<SendouButton
			onClick={() => window.location.reload()}
			icon={<RefreshCcw />}
		>
			Refresh page
		</SendouButton>
	);
}

/** The status of an error response: a thrown `Response` or, on the client, a server function's failure carrying its status. `null` for any other error. */
function errorStatusOf(error: unknown) {
	return error instanceof Response || isServerFunctionFailure(error)
		? error.status
		: null;
}

/** What a server function call that answered with an error status throws on the client; a call the deployment doesn't know (version skew) is not a status of the page. */
function isServerFunctionFailure(
	error: unknown,
): error is Error & { status: number } {
	return (
		error instanceof Error &&
		"status" in error &&
		typeof error.status === "number" &&
		!("unknownFunction" in error)
	);
}
