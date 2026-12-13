import { type Accessor, Show } from "solid-js";
import * as v from "valibot";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { Download } from "~/components/icons/lucide";
import { useExternalStore } from "~/hooks/useExternalStore";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { APP_ICON_URL } from "~/utils/urls";
import styles from "./PWAInstallBanner.module.css";

interface BeforeInstallPromptEvent extends Event {
	prompt: () => Promise<{ outcome: "accepted" | "dismissed" }>;
}

type InstallState = "hidden" | "native" | "ios" | "safari";

const SAFARI_MIN_INSTALL_VERSION = 17;

const bannerDismissedPersisted = PersistedState.define({
	key: "pwa-install-banner-dismissed",
	storage: "local",
	schema: v.boolean(),
	default: false,
});

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
const installStateListeners = new Set<() => void>();

if (typeof window !== "undefined") {
	window.addEventListener("beforeinstallprompt", (event) => {
		event.preventDefault();
		deferredInstallPrompt = event as BeforeInstallPromptEvent;
		notifyInstallStateChanged();
	});
	window.addEventListener("appinstalled", () => {
		deferredInstallPrompt = null;
		notifyInstallStateChanged();
	});
}

export function PWAInstallBanner() {
	const { t } = useTranslation(["front", "common"]);
	const installState = useInstallState();

	return (
		<Show when={installState() !== "hidden"}>
			<div class={styles.banner}>
				<div class={styles.bannerContent}>
					<h2 class={styles.bannerTitle}>{t("front:install.banner.title")}</h2>
					<p class="text-xs text-lighter">
						{t("front:install.banner.description")}
					</p>
					<div class="stack horizontal md items-center mt-4">
						<InstallAction
							installState={installState() as Exclude<InstallState, "hidden">}
						/>
						<SendouButton
							variant="minimal-destructive"
							size="small"
							onClick={dismissBanner}
						>
							{t("common:actions.dismiss")}
						</SendouButton>
					</div>
				</div>
				<div class={styles.homeScreenIcon}>
					<img
						src={APP_ICON_URL}
						alt=""
						class={styles.homeScreenIconImg}
						draggable="false"
					/>
					<span class={styles.homeScreenIconLabel}>sendou.ink</span>
				</div>
			</div>
		</Show>
	);
}

export function InstallAction(props: {
	installState: Exclude<InstallState, "hidden">;
}) {
	const { t } = useTranslation(["front"]);

	const installButton = () => (
		<SendouButton
			size="small"
			icon={<Download />}
			onClick={() => {
				if (props.installState === "native") promptNativeInstall();
			}}
		>
			{t("front:install.button")}
		</SendouButton>
	);

	const instructionsState = () =>
		props.installState as Exclude<InstallState, "hidden" | "native">;

	return (
		<Show when={props.installState !== "native"} fallback={installButton()}>
			<SendouDialog
				heading={t("front:install.header")}
				trigger={installButton()}
				isDismissable
				showCloseButton
			>
				<ol class={styles.instructionsList}>
					<li>{t(`front:install.${instructionsState()}.step1`)}</li>
					<li>{t(`front:install.${instructionsState()}.step2`)}</li>
					<li>{t(`front:install.${instructionsState()}.step3`)}</li>
				</ol>
			</SendouDialog>
		</Show>
	);
}

function useInstallState(): Accessor<InstallState> {
	const [bannerDismissed] = usePersistedState(bannerDismissedPersisted);
	const promptInstallState = usePromptInstallState();

	return () => (bannerDismissed() ? "hidden" : promptInstallState());
}

/** How the site can be installed on this device, "hidden" when it can't be or already is. */
export function usePromptInstallState(): Accessor<InstallState> {
	return useExternalStore(
		subscribeToInstallState,
		getInstallStateSnapshot,
		getServerInstallStateSnapshot,
	);
}

/** Whether the site is open as an installed app. */
export function useIsStandalone(): Accessor<boolean> {
	return useExternalStore(subscribeToInstallState, isStandalone, () => false);
}

function subscribeToInstallState(callback: () => void) {
	installStateListeners.add(callback);
	return () => {
		installStateListeners.delete(callback);
	};
}

// an install prompt event can be shown only once, the browser fires a new one when it can be shown again
function promptNativeInstall() {
	const installPrompt = deferredInstallPrompt;
	deferredInstallPrompt = null;
	notifyInstallStateChanged();

	void installPrompt?.prompt();
}

function dismissBanner() {
	PersistedState.write(bannerDismissedPersisted, true);
}

function getInstallStateSnapshot(): InstallState {
	if (isStandalone()) return "hidden";
	if (deferredInstallPrompt) return "native";
	if (isIos()) return "ios";
	if (isInstallCapableSafariDesktop()) return "safari";
	return "hidden";
}

function getServerInstallStateSnapshot(): InstallState {
	return "hidden";
}

function notifyInstallStateChanged() {
	for (const listener of installStateListeners) {
		listener();
	}
}

function isStandalone() {
	return (
		window.matchMedia("(display-mode: standalone)").matches ||
		window.matchMedia("(display-mode: tabbed)").matches ||
		(navigator as { standalone?: boolean }).standalone === true
	);
}

function isIos() {
	return (
		/iPad|iPhone|iPod/.test(navigator.userAgent) ||
		(navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1)
	);
}

function isInstallCapableSafariDesktop() {
	const userAgent = navigator.userAgent;
	const isSafari =
		userAgent.includes("Safari") &&
		!userAgent.includes("Chrome") &&
		!userAgent.includes("Chromium");
	if (!isSafari || !userAgent.includes("Mac")) return false;

	const versionMatch = userAgent.match(/Version\/(\d+)/);
	if (!versionMatch) return false;

	return Number(versionMatch[1]) >= SAFARI_MIN_INSTALL_VERSION;
}
