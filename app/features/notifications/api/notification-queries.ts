import { query } from "@solidjs/router";
import { requireUser } from "~/features/auth/core/user.server";
import * as NotificationRepository from "../NotificationRepository.server";

/** The viewer's notifications, for `/notifications`. */
export const notifications = query(async () => {
	"use server";

	const user = requireUser();

	return NotificationRepository.findByUserId(user.id);
}, "notifications");
