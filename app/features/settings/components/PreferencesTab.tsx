import { createEffect, createSignal, Show } from "solid-js";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { FormMessage } from "~/components/FormMessage";
import { Label } from "~/components/Label";
import { useUser } from "~/features/auth/core/user";
import {
	findPushSubscription,
	isPushSupported,
	subscribeToPush,
} from "~/features/notifications/core/pushSubscription";
import { SendouForm } from "~/form/SendouForm";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { logger } from "~/utils/logger";
import * as mutations from "../api/settings-mutations";
import {
	disableBuildAbilitySortingSchema,
	disallowScrimPickupsFromUntrustedSchema,
	newHomePageSchema,
	spoilerFreeModeSchema,
	voicePushToTalkSchema,
} from "../settings-schemas";

export function PreferencesTab() {
	const user = useUser();
	const isFeedTester = useHasRole("FEED_TESTER");

	return (
		<Show when={user()}>
			{(loggedInUser) => (
				<div class="stack md">
					<PushNotificationsEnabler />
					<Divider class="my-2" />
					<div class="stack md">
						<SendouForm
							schema={disableBuildAbilitySortingSchema}
							mutation={mutations.updateDisableBuildAbilitySorting}
							defaultValues={{
								newValue:
									loggedInUser().preferences.disableBuildAbilitySorting ??
									false,
							}}
							mode="autoSubmit"
							fullWidth
						>
							{({ FormField }) => <FormField name="newValue" />}
						</SendouForm>
						<SendouForm
							schema={disallowScrimPickupsFromUntrustedSchema}
							mutation={mutations.updateDisallowScrimPickupsFromUntrusted}
							defaultValues={{
								newValue:
									loggedInUser().preferences
										.disallowScrimPickupsFromUntrusted ?? false,
							}}
							mode="autoSubmit"
							fullWidth
						>
							{({ FormField }) => <FormField name="newValue" />}
						</SendouForm>
						<SendouForm
							schema={spoilerFreeModeSchema}
							mutation={mutations.updateSpoilerFreeMode}
							defaultValues={{
								newValue: loggedInUser().preferences.spoilerFreeMode ?? false,
							}}
							mode="autoSubmit"
							fullWidth
						>
							{({ FormField }) => <FormField name="newValue" />}
						</SendouForm>
						<SendouForm
							schema={voicePushToTalkSchema}
							mutation={mutations.updateVoicePushToTalk}
							defaultValues={{
								newValue: loggedInUser().preferences.voicePushToTalk ?? false,
							}}
							mode="autoSubmit"
							fullWidth
						>
							{({ FormField }) => <FormField name="newValue" />}
						</SendouForm>
						{isFeedTester() ? (
							<SendouForm
								schema={newHomePageSchema}
								mutation={mutations.updateNewHomePage}
								defaultValues={{
									newValue: loggedInUser().preferences.newHomePage ?? false,
								}}
								mode="autoSubmit"
								fullWidth
							>
								{({ FormField }) => <FormField name="newValue" />}
							</SendouForm>
						) : null}
					</div>
				</div>
			)}
		</Show>
	);
}

function PushNotificationsEnabler() {
	const { t } = useTranslation(["common"]);
	const isHydrated = useHydrated();
	const [requestedPermission, setRequestedPermission] =
		createSignal<NotificationPermission | null>(null);
	const [subscribeFailed, setSubscribeFailed] = createSignal(false);
	const [hasSubscription, setHasSubscription] = createSignal<boolean | null>(
		null,
	);
	let subscribeInFlight = false;

	const notificationsPermsGranted = ():
		| NotificationPermission
		| "not-supported" =>
		requestedPermission() ??
		(!isHydrated()
			? "default"
			: !isPushSupported()
				? "not-supported"
				: Notification.permission);

	createEffect(notificationsPermsGranted, (permission) => {
		if (permission !== "granted") return;

		let cancelled = false;
		findPushSubscription().then((subscription) => {
			if (!cancelled && !subscribeInFlight) {
				setHasSubscription(Boolean(subscription));
			}
		});
		return () => {
			cancelled = true;
		};
	});

	async function askPermission() {
		const permission = await Notification.requestPermission();
		setRequestedPermission(permission);
		if (permission !== "granted") return;

		subscribeInFlight = true;
		setSubscribeFailed(false);
		const subscribed = await trySubscribeToPush();
		subscribeInFlight = false;
		if (subscribed) {
			setHasSubscription(true);
		} else {
			setSubscribeFailed(true);
		}
	}

	const needsResubscribe = () =>
		notificationsPermsGranted() === "granted" && hasSubscription() === false;

	return (
		<div>
			<Label>{t("common:settings.notifications.title")}</Label>
			{subscribeFailed() || needsResubscribe() ? (
				<SendouButton size="small" variant="minimal" onClick={askPermission}>
					{t("common:actions.enable")}
				</SendouButton>
			) : notificationsPermsGranted() === "granted" ? (
				<SendouPopover
					trigger={
						<SendouButton size="small" variant="minimal">
							{t("common:actions.disable")}
						</SendouButton>
					}
				>
					{t("common:settings.notifications.disableInfo")}
				</SendouPopover>
			) : notificationsPermsGranted() === "not-supported" ||
				notificationsPermsGranted() === "denied" ? (
				<SendouPopover
					trigger={
						<SendouButton size="small" variant="minimal">
							{t("common:actions.enable")}
						</SendouButton>
					}
				>
					{notificationsPermsGranted() === "not-supported"
						? t("common:settings.notifications.browserNotSupported")
						: t("common:settings.notifications.permissionDenied")}
				</SendouPopover>
			) : (
				<SendouButton size="small" variant="minimal" onClick={askPermission}>
					{t("common:actions.enable")}
				</SendouButton>
			)}
			{subscribeFailed() ? (
				<FormMessage type="error">
					{t("common:settings.notifications.subscribeFailed")}
				</FormMessage>
			) : needsResubscribe() ? (
				<FormMessage type="info">
					{t("common:settings.notifications.resubscribeNeeded")}
				</FormMessage>
			) : null}
			<FormMessage type="info">
				{t("common:settings.notifications.description")}
			</FormMessage>
		</div>
	);
}

async function trySubscribeToPush() {
	try {
		await subscribeToPush();
		return true;
	} catch (err) {
		logger.error("Failed to enable push notifications", err);
		return false;
	}
}
