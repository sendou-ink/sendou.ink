/**
 * Romanized reading (romaji, Hepburn) of names written in Japanese kana (usernames, in-game names),
 * for viewers who can't read kana. Only given where the reading is reliable: kana converts to
 * romaji exactly, kanji (and Chinese names written in Han characters) don't, and a lone kana is
 * usually decoration (a ツ smiley) rather than a word.
 */

const HAN_CHARACTER = /\p{Script=Han}/u;
const ANY_KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const KANA_LETTER = "ぁ-ゖァ-ヺｦ-ｯｱ-ﾝ";
const KANA_CONTINUATION = `${KANA_LETTER}ーｰﾞﾟゝゞヽヾ`;
const KANA_WORD = new RegExp(`[${KANA_LETTER}][${KANA_CONTINUATION}]`);
const HALFWIDTH_KATAKANA_RUN = /[｡-ﾟ]+/g;
const KATAKANA_TO_HIRAGANA_SHIFTABLE = /[ァ-ヶ]/g;
const KATAKANA_TO_HIRAGANA_OFFSET = 0x60;
const ITERATION_MARK = /[ゝゞヽヾ]/;
const VOICED_ITERATION_MARKS = new Set(["ゞ", "ヾ"]);
const COMBINING_DAKUTEN = "゙";
const SOKUON = "っ";
const MORAIC_N = "ん";
const LONG_VOWEL_MARK = "ー";
const VOWELS = new Set(["a", "i", "u", "e", "o"]);
/** Consonants that っ doubles, `c` as in `tch`. */
const GEMINATED = new Set([..."bcdfghjkmpqrstvwxz"]);

// biome-ignore format: kana table
const SYLLABLES: Record<string, string> = {
	あ: "a", い: "i", う: "u", え: "e", お: "o",
	か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
	さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
	た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
	な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
	は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
	ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
	や: "ya", ゆ: "yu", よ: "yo",
	ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
	わ: "wa", ゐ: "wi", ゑ: "we", を: "wo",
	が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
	ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
	だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
	ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
	ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
	ゔ: "vu",
	ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o",
	ゃ: "ya", ゅ: "yu", ょ: "yo", ゎ: "wa", ゕ: "ka", ゖ: "ke",
	ヷ: "va", ヸ: "vi", ヹ: "ve", ヺ: "vo",
};

// biome-ignore format: kana table
const DIGRAPHS: Record<string, string> = {
	...yoon({ き: "k", ぎ: "g", に: "n", ひ: "h", び: "b", ぴ: "p", み: "m", り: "r", ふ: "f", ゔ: "v" }),
	...palatal({ し: "sh", ち: "ch", じ: "j", ぢ: "j" }),
	ふぁ: "fa", ふぃ: "fi", ふぇ: "fe", ふぉ: "fo",
	ゔぁ: "va", ゔぃ: "vi", ゔぇ: "ve", ゔぉ: "vo",
	うぃ: "wi", うぇ: "we", うぉ: "wo",
	つぁ: "tsa", つぃ: "tsi", つぇ: "tse", つぉ: "tso",
	くぁ: "kwa", くぃ: "kwi", くぇ: "kwe", くぉ: "kwo", ぐぁ: "gwa",
	てぃ: "ti", でぃ: "di", すぃ: "si", ずぃ: "zi",
	とぅ: "tu", どぅ: "du",
	てゅ: "tyu", でゅ: "dyu",
	いぇ: "ye",
};

// biome-ignore format: kana table
const PUNCTUATION: Record<string, string> = {
	"。": ".", "、": ",", "・": "·", "：": ":", "！": "!", "？": "?",
	"〜": "~", "～": "~", "「": "‘", "」": "’", "『": "“", "』": "”",
	"（": "(", "）": ")", "［": "[", "］": "]", "｛": "{", "｝": "}",
	"　": " ",
};

/**
 * The romaji reading of a name with only its kana converted (`エビ☆hitsu` → `ebi☆hitsu`), or
 * null when it has none worth showing: names with any Han character, names without a run of at
 * least two kana and names with kana that don't convert.
 */
export function romanizedName(name: string): string | null {
	const composed = name.normalize("NFC");
	if (HAN_CHARACTER.test(composed) || !KANA_WORD.test(composed)) return null;

	const romaji = toRomaji(composed).trim();

	if (!romaji || romaji === name || ANY_KANA.test(romaji)) return null;

	return romaji;
}

function toRomaji(text: string) {
	const chars = [...toHiragana(text)];

	let romaji = "";
	let previousSyllable: string | null = null;
	let i = 0;
	while (i < chars.length) {
		const char = chars[i];

		if (char === SOKUON) {
			const next = syllableAt(chars, i + 1)?.romaji[0];
			romaji += next && GEMINATED.has(next) ? (next === "c" ? "t" : next) : "";
			previousSyllable = null;
			i++;
			continue;
		}

		if (char === LONG_VOWEL_MARK) {
			const vowel = previousSyllable?.at(-1);
			romaji += vowel && VOWELS.has(vowel) ? vowel : "-";
			i++;
			continue;
		}

		const syllable = syllableAt(chars, i);
		if (syllable) {
			romaji += syllable.romaji;
			previousSyllable = syllable.romaji;
			i += syllable.length;
			continue;
		}

		romaji += PUNCTUATION[char] ?? char;
		previousSyllable = null;
		i++;
	}

	return romaji;
}

function syllableAt(
	chars: string[],
	index: number,
): { romaji: string; length: number } | null {
	const char = chars[index];
	if (char === undefined) return null;

	const digraph = DIGRAPHS[char + (chars[index + 1] ?? "")];
	if (digraph) return { romaji: digraph, length: 2 };

	if (char === MORAIC_N) {
		const next = syllableAt(chars, index + 1)?.romaji[0];
		return {
			romaji: next && (VOWELS.has(next) || next === "y") ? "n'" : "n",
			length: 1,
		};
	}

	const romaji = SYLLABLES[char];
	return romaji ? { romaji, length: 1 } : null;
}

/** Halfwidth katakana to fullwidth, katakana to hiragana and iteration marks (ゝ, ゞ) to the kana they repeat. */
function toHiragana(text: string) {
	const hiragana = text
		.replace(HALFWIDTH_KATAKANA_RUN, (run) => run.normalize("NFKC"))
		.replace(KATAKANA_TO_HIRAGANA_SHIFTABLE, (char) =>
			String.fromCharCode(char.charCodeAt(0) - KATAKANA_TO_HIRAGANA_OFFSET),
		);

	const chars = [...hiragana];
	for (const [i, char] of chars.entries()) {
		if (!ITERATION_MARK.test(char) || i === 0) continue;

		const repeated = chars[i - 1];
		const voiced = `${repeated}${COMBINING_DAKUTEN}`.normalize("NFC");
		chars[i] =
			VOICED_ITERATION_MARKS.has(char) && voiced.length === 1
				? voiced
				: repeated;
	}

	return chars.join("");
}

function yoon(consonants: Record<string, string>) {
	return Object.fromEntries(
		Object.entries(consonants).flatMap(([kana, consonant]) => [
			[`${kana}ゃ`, `${consonant}ya`],
			[`${kana}ゅ`, `${consonant}yu`],
			[`${kana}ょ`, `${consonant}yo`],
		]),
	);
}

function palatal(consonants: Record<string, string>) {
	return Object.fromEntries(
		Object.entries(consonants).flatMap(([kana, consonant]) => [
			[`${kana}ゃ`, `${consonant}a`],
			[`${kana}ゅ`, `${consonant}u`],
			[`${kana}ょ`, `${consonant}o`],
			[`${kana}ぇ`, `${consonant}e`],
		]),
	);
}
