// twin-of: AuthErrorDialog.tsx@eece0b61232f
import { Portal } from "@solidjs/web";
import { Match, Show, Switch } from "solid-js";
import { SendouDialog } from "~/components/elements/Dialog";
import { useUser } from "~/features/auth/core/user";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import { SENDOU_INK_DISCORD_URL } from "~/utils/urls";
import { authErrorSearchParams } from "./layout-search-params";
import styles from "./UserItem.module.css";

export function AuthErrorDialog() {
	const { t } = useTranslation();
	const isHydrated = useHydrated();
	const user = useUser();
	const [authError] = useSearchParam(authErrorSearchParams, "authError");

	return (
		<Show when={authError() !== null && isHydrated() && !user()}>
			<Portal mount={document.body}>
				<SendouDialog
					isDismissable
					onCloseTo="/"
					heading={
						authError() === "aborted"
							? t("auth.errors.aborted")
							: t("auth.errors.failed")
					}
				>
					<div class={["stack md", styles.userItem]}>
						<AuthErrorContent authError={authError() ?? ""} />
					</div>
				</SendouDialog>
			</Portal>
		</Show>
	);
}

function AuthErrorContent(props: { authError: string }) {
	const { t } = useTranslation();

	return (
		<Switch
			fallback={
				<>
					{t("auth.errors.unknown")}{" "}
					<a href={SENDOU_INK_DISCORD_URL} target="_blank" rel="noreferrer">
						{SENDOU_INK_DISCORD_URL}
					</a>
				</>
			}
		>
			<Match when={props.authError === "aborted"}>
				{t("auth.errors.discordPermissions")}
			</Match>
			<Match when={props.authError === "discordOverloaded"}>
				{t("auth.errors.discordOverloaded")}{" "}
				<a href={SENDOU_INK_DISCORD_URL} target="_blank" rel="noreferrer">
					{SENDOU_INK_DISCORD_URL}
				</a>
			</Match>
			<Match when={props.authError === "unverifiedEmail"}>
				{t("auth.errors.unverifiedEmail")}
			</Match>
			<Match when={props.authError === "browserPrivacy"}>
				{t("auth.errors.browserPrivacy")}
			</Match>
		</Switch>
	);
}
