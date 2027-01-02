import type { JSX } from "@solidjs/web";
import { unsubscribeFromPush } from "~/features/notifications/core/pushSubscription";
import { LOG_OUT_URL } from "~/utils/urls";

/** Logs the user out when submitted, first unsubscribing this browser from their push notifications. */
export function LogOutForm(props: { class?: string; children: JSX.Element }) {
	const handleSubmit = async (
		event: SubmitEvent & { currentTarget: HTMLFormElement },
	) => {
		event.preventDefault();
		const form = event.currentTarget;
		await unsubscribeFromPush();
		form.submit();
	};

	return (
		<form
			method="post"
			action={LOG_OUT_URL}
			class={props.class}
			onSubmit={handleSubmit}
		>
			{props.children}
		</form>
	);
}
