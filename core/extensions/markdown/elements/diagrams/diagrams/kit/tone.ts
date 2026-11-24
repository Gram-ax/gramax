import type { Tone } from "./tokens";

const HEX = /^#([\da-f]{3}|[\da-f]{6})([\da-f]{2})?$/i;
const RGB = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i;
const HSL = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/i;
const PALE = 0.25;
// Near white, saturation says little: slate-50 and slate-100 are 0.39 and 0.27 saturated and still read grey.
const FAINT = 10;

const NAMED = new Map(
	`
	aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4
	blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0
	chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c
	cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgreen:006400 darkkhaki:bdb76b
	darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a
	darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1
	darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0
	forestgreen:228b22 fuchsia:ff00ff ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 green:008000
	greenyellow:adff2f honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c
	lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080
	lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgreen:90ee90 lightpink:ffb6c1 lightsalmon:ffa07a
	lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de
	lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000
	mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371
	mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585
	midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080
	oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa
	palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f
	pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f
	royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee
	sienna:a0522d skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f
	steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee
	wheat:f5deb3 yellow:ffff00 yellowgreen:9acd32
`
		.trim()
		.split(/\s+/)
		.map((entry) => entry.split(":") as [string, string]),
);

const fromHsl = (hue: number, saturation: number, lightness: number): [number, number, number] => {
	const reach = saturation * Math.min(lightness, 1 - lightness);
	const at = (shift: number) => {
		const k = (shift + hue / 30) % 12;
		return Math.round(255 * (lightness - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
	};
	return [at(0), at(8), at(4)];
};

const channels = (color: string): [number, number, number] | null => {
	const value = color.trim();
	const named = NAMED.get(value.toLowerCase());
	if (named) return channels(`#${named}`);
	const hsl = HSL.exec(value);
	if (hsl) return fromHsl(Number(hsl[1]) % 360, Number(hsl[2]) / 100, Number(hsl[3]) / 100);
	const hex = HEX.exec(value)?.[1];
	if (hex) {
		const digits = hex.length === 3 ? [...hex].map((digit) => digit + digit) : hex.match(/../g);
		return digits.map((pair) => Number.parseInt(pair, 16)) as [number, number, number];
	}
	const rgb = RGB.exec(value);
	return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
};

const hueAndSaturation = ([red, green, blue]: [number, number, number]) => {
	const [r, g, b] = [red, green, blue].map((channel) => channel / 255);
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const delta = max - min;
	if (!delta) return { hue: 0, saturation: 0 };
	const lightness = (max + min) / 2;
	const saturation = delta / (1 - Math.abs(2 * lightness - 1));
	const sector = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
	return { hue: (sector * 60 + 360) % 360, saturation };
};

const toneOfHue = (hue: number): Tone => {
	if (hue < 15 || hue > 300) return "red";
	if (hue < 40) return "orange";
	if (hue < 65) return "yellow";
	if (hue < 170) return "green";
	if (hue < 235) return "blue";
	return "purple";
};

// An author's colour as the nearest tone of the theme: hex, rgb(), hsl() and names by hue; grey, white and pale ones have none.
const toneOf = (color: string | undefined): Tone | null => {
	const rgb = color ? channels(color) : null;
	if (!rgb) return null;
	const { hue, saturation } = hueAndSaturation(rgb);
	return saturation > PALE && Math.max(...rgb) - Math.min(...rgb) >= FAINT ? toneOfHue(hue) : null;
};

export default toneOf;
