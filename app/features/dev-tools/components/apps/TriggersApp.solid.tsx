// twin-of: TriggersApp.tsx@44779c74eca9
import { useLocation } from "@solidjs/router";
import { createSignal, For, onSettled, Show } from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouSection } from "~/components/elements/Section";
import { SendouSwitch } from "~/components/elements/Switch";
import { toastQueue } from "~/components/elements/Toast";
import { Bell, Clapperboard, Zap } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { scannerSearchParams } from "~/features/scanner/scanner-search-params";
import { useFetcher } from "~/glue/fetcher";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import { SCANNER_PAGE } from "~/utils/urls";
import { postDev } from "../../core/dev-api";
import type { DEV_ERROR_KINDS } from "../../dev-tools-constants";
import { simulateAdsPersisted } from "../../dev-tools-persisted";
import type { DevApp } from "../../dev-tools-types";
import { DEV_NOTIFICATIONS_URL, devErrorUrl } from "../../dev-tools-urls";
import type { DevNotificationsLoaderData } from "../../routes/dev.notifications";

export const triggersDevApp: DevApp = {
	id: "triggers",
	title: "Triggers",
	description:
		"Toasts, error pages, notifications, ads and scanner clips on demand",
	icon: () => <Zap />,
	size: "md",
	Component: TriggersApp,
};

const ERROR_PAGES: Array<{
	kind: (typeof DEV_ERROR_KINDS)[number];
	label: string;
}> = [
	{ kind: "404", label: "404 Not found" },
	{ kind: "401", label: "401 Unauthorized" },
	{ kind: "403", label: "403 Forbidden" },
	{ kind: "500", label: "500 Loader threw" },
	{ kind: "render", label: "Render crashed" },
];

function TriggersApp() {
	return (
		<div class="stack md">
			<ToastsSection />
			<ErrorPagesSection />
			<NotificationsSection />
			<AdsSection />
			<ScannerClipsSection />
		</div>
	);
}

function ToastsSection() {
	const location = useLocation();

	// the redirect toast params belong to no search params definition, root.tsx reads them by hand too
	const redirectToastHref = () => {
		const search = new URLSearchParams(location.search);
		search.set("__success", "Toast set by a server redirect");
		return `${location.pathname}?${search}`;
	};

	return (
		<SendouSection title="Toasts">
			<p class="text-xs text-lighter">
				The client queue directly, or the way an action's redirect asks for one
			</p>
			<div class="stack horizontal sm flex-wrap">
				<SendouButton
					variant="outlined-success"
					size="small"
					onClick={() =>
						toastQueue.add(
							{ message: "Saved, looking good", variant: "success" },
							{ timeout: 5000 },
						)
					}
				>
					Success
				</SendouButton>
				<SendouButton
					variant="outlined-destructive"
					size="small"
					onClick={() =>
						toastQueue.add({
							message: "Something went wrong while saving",
							variant: "error",
						})
					}
				>
					Error
				</SendouButton>
				<SendouButton
					variant="outlined"
					size="small"
					onClick={() =>
						toastQueue.add(
							{ message: "Heads up, this is information", variant: "info" },
							{ timeout: 5000 },
						)
					}
				>
					Info
				</SendouButton>
				<LinkButton to={redirectToastHref()} variant="outlined" size="small">
					Via redirect params
				</LinkButton>
			</div>
		</SendouSection>
	);
}

function ErrorPagesSection() {
	return (
		<SendouSection title="Error pages">
			<p class="text-xs text-lighter">
				Opens a page whose loader throws, or whose component throws while
				rendering
			</p>
			<div class="stack horizontal sm flex-wrap">
				{ERROR_PAGES.map((errorPage) => (
					<LinkButton
						to={devErrorUrl(errorPage.kind)}
						variant="outlined"
						size="small"
					>
						{errorPage.label}
					</LinkButton>
				))}
			</div>
		</SendouSection>
	);
}

function NotificationsSection() {
	const user = useUser();
	const fetcher = useFetcher<DevNotificationsLoaderData>();
	const [type, setType] = createSignal("SQ_NEW_MATCH");
	const [pending, setPending] = createSignal<"one" | "all" | null>(null);
	const [result, setResult] = createSignal<string | null>(null);

	onSettled(() => {
		void fetcher.load(DEV_NOTIFICATIONS_URL);
	});

	const send = async (sentType: string, which: "one" | "all") => {
		setPending(which);
		const response = await postDev<{ sentCount: number }>(
			DEV_NOTIFICATIONS_URL,
			{ type: sentType },
		);
		setPending(null);
		setResult(
			response.ok
				? `Sent ${response.data.sentCount}, check the bell`
				: response.error,
		);
	};

	return (
		<SendouSection title="Notifications">
			<p class="text-xs text-lighter">
				Sample data of each type to you, in-app only. Never a web push.
			</p>
			<Show
				when={user()}
				fallback={
					<p class="text-xs text-lighter">
						Log in first, notifications go to you
					</p>
				}
			>
				<div class="stack horizontal sm flex-wrap items-center">
					<select
						class="w-max"
						value={type()}
						onChange={(event) => setType(event.currentTarget.value)}
						aria-label="Notification type"
					>
						<For each={fetcher.data()?.types ?? []}>
							{(notificationType) => (
								<option
									value={notificationType}
									selected={notificationType === type()}
								>
									{notificationType}
								</option>
							)}
						</For>
					</select>
					<SendouButton
						size="small"
						icon={<Bell />}
						isPending={pending() === "one"}
						onClick={() => send(type(), "one")}
					>
						Send to me
					</SendouButton>
					<SendouButton
						variant="outlined"
						size="small"
						isPending={pending() === "all"}
						onClick={() => send("ALL", "all")}
					>
						Send every type
					</SendouButton>
					{result() ? (
						<span class="text-xs text-lighter">{result()}</span>
					) : null}
				</div>
			</Show>
		</SendouSection>
	);
}

function AdsSection() {
	const [simulateAds, setSimulateAds] = usePersistedState(simulateAdsPersisted);

	return (
		<SendouSection title="Ads">
			<p class="text-xs text-lighter">
				Grey boxes in the header and sticky footer ad slots, reserving the same
				space real ads do. Hidden for supporters, like real ads.
			</p>
			<SendouSwitch
				isSelected={simulateAds()}
				onChange={setSimulateAds}
				size="small"
			>
				Simulate ads
			</SendouSwitch>
		</SendouSection>
	);
}

const SCANNER_CLIP_COUNTS = [1, 5, 20];

function ScannerClipsSection() {
	const [pendingCount, setPendingCount] = createSignal<number | null>(null);
	const [result, setResult] = createSignal<string | null>(null);

	const add = async (count: number) => {
		setPendingCount(count);
		setResult(null);
		try {
			const { addRandomHistoryClips } = await import(
				"~/features/scanner/capture/dev-clips"
			);
			const saved = await addRandomHistoryClips(count);
			setResult(`Saved ${saved}`);
		} catch (error) {
			setResult(error instanceof Error ? error.message : String(error));
		} finally {
			setPendingCount(null);
		}
	};

	return (
		<SendouSection title="Scanner clips">
			<p class="text-xs text-lighter">
				Playable random clips into this browser's clip history, the lowest
				scoring evicted past the cap like ending a live session does (a running
				session's clips roll in too)
			</p>
			<div class="stack horizontal sm flex-wrap items-center">
				{SCANNER_CLIP_COUNTS.map((count) => (
					<SendouButton
						variant="outlined"
						size="small"
						icon={<Clapperboard />}
						isPending={pendingCount() === count}
						isDisabled={pendingCount() !== null && pendingCount() !== count}
						onClick={() => void add(count)}
					>
						Add {count}
					</SendouButton>
				))}
				<LinkButton
					to={scannerSearchParams.href(SCANNER_PAGE, { view: "clips" })}
					variant="minimal"
					size="small"
				>
					Clip history
				</LinkButton>
				{result() ? <span class="text-xs text-lighter">{result()}</span> : null}
			</div>
		</SendouSection>
	);
}
