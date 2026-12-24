import { query } from "@solidjs/router";
import { notFoundIfNullish, parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import * as BadgeRepository from "../BadgeRepository.server";

export type BadgeData = Awaited<ReturnType<typeof badgeDetails>>;

/** Every badge, for the list of `/badges`. */
export const badges = query(async () => {
	"use server";

	return BadgeRepository.findAll();
}, "badges");

/** The badge of `/badges/:id` with its author, managers and owners. */
export const badgeDetails = query(async (badgeId: string) => {
	"use server";

	const { id } = parseParams({ params: { id: badgeId }, schema: idObject });

	return notFoundIfNullish(await BadgeRepository.findById(id));
}, "badgeDetails");
