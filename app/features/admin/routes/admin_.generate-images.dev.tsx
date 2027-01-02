/** biome-ignore-all lint/plugin: English images for social media, not pages for users */
import type { JSX } from "@solidjs/web";
import { Divider } from "~/components/Divider";
import { Image } from "~/components/Image";
import { Main } from "~/components/Main";
import { Config } from "~/config";
import { list } from "~/features/mmr/core/Seasons";
import { navIconUrl, tierImageUrl } from "~/utils/urls";

// this page is not accessible in production, just used to generate images for social media

export default function GenerateImages() {
	return (
		<Main class="stack lg">
			<h1>Generate Images</h1>
			<Divider />
			<SendouQSeason />
		</Main>
	);
}

const season = list.at(-1)!;

function SendouQSeason() {
	return (
		<div class="text-center stack lg">
			<div>
				<h2 style={{ "font-size": "2rem" }}>Season {season.nth}</h2>
				<div class="font-semi-bold text-md italic">
					{season.starts.toLocaleString("en-US", {
						month: "long",
						day: "numeric",
						year: "numeric",
					})}{" "}
					-{" "}
					{season.ends.toLocaleString("en-US", {
						month: "long",
						day: "numeric",
						year: "numeric",
					})}
				</div>
			</div>

			<div
				style={{
					display: "grid",
					"grid-template-columns": "repeat(3, 1fr)",
					gap: "1rem",
					"place-items": "center",
				}}
			>
				<InfoSquare title="Gain Plus Server access">
					<Image width={124} height={124} path={navIconUrl("plus")} alt="" />
				</InfoSquare>
				<InfoSquare title="Compete in Season Finale">
					<Image width={124} height={124} path={navIconUrl("sendouq")} alt="" />
				</InfoSquare>
				<InfoSquare title="Rank Up to Leviathan">
					<Image
						width={124}
						height={124}
						path={tierImageUrl("LEVIATHAN")}
						alt=""
					/>
				</InfoSquare>
			</div>

			<Divider smallText class="font-bold text-xs">
				EVENTS
			</Divider>

			<EventSchedule
				name="In The Zone 44"
				imgId="itz"
				date={Temporal.PlainDate.from("2025-07-05")}
			/>

			<EventSchedule
				name="In The Zone 45"
				imgId="itz"
				date={Temporal.PlainDate.from("2025-08-16")}
			/>

			<EventSchedule
				name="Season Finale"
				imgId="sf"
				date={Temporal.PlainDate.from("2025-08-30")}
			/>

			<div class="text-xs font-semi-bold mt-6">
				Check all ranked tournaments on the calendar!
			</div>
		</div>
	);
}

function InfoSquare(props: { title: string; children: JSX.Element }) {
	return (
		<div class="font-semi-bold">
			{props.title}
			<div
				class="bg-lighter"
				style={{
					width: "12rem",
					height: "12rem",
					"border-radius": "var(--radius-box)",
					"margin-top": "1rem",
					display: "grid",
					"place-items": "center",
					"border-color": "var(--color-border)",
					"border-width": "2px",
					"border-style": "solid",
				}}
			>
				{props.children}
			</div>
		</div>
	);
}

function EventSchedule(props: {
	name: string;
	date: Temporal.PlainDate;
	imgId: string;
}) {
	return (
		<div class="stack md horizontal items-center mx-auto">
			<img
				alt=""
				src={`${Config.staticAssetsUrl}/img/tournament-logos/${props.imgId}.avif`}
				style={{
					width: "4rem",
					height: "4rem",
					"border-radius": "100%",
				}}
			/>
			<div class="stack items-start">
				<div class="font-semi-bold text-lg">{props.name}</div>
				<div class="text-sm">
					{props.date.toLocaleString("en-US", {
						month: "long",
						day: "numeric",
						year: "numeric",
					})}
				</div>
			</div>
		</div>
	);
}
