import * as T from "three";

// Generate the two small, shared surface maps once per solid visit.
function paint(
	width: number,
	height: number,
	draw: (ctx: CanvasRenderingContext2D) => void,
): T.CanvasTexture | null {
	if (typeof document === "undefined") return null;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	draw(ctx);
	const texture = new T.CanvasTexture(canvas);
	texture.colorSpace = T.SRGBColorSpace;
	texture.anisotropy = 4;
	return texture;
}

export function forestHorizon(): T.CanvasTexture | null {
	return paint(2048, 1024, (ctx) => {
		const sky = ctx.createLinearGradient(0, 338, 0, 555);
		sky.addColorStop(0, "#78adc8");
		sky.addColorStop(0.68, "#d8e9e7");
		sky.addColorStop(0.82, "#fff4d8");
		sky.addColorStop(1, "#c8cdb0");
		ctx.fillStyle = sky;
		ctx.fillRect(0, 0, 2048, 1024);
		let seed = 311;
		const random = () => {
			seed = (seed * 16807) % 2147483647;
			return seed / 2147483647;
		};
		for (const [layer, color] of [
			"#adbfc2",
			"#8fa9a5",
			"#678579",
			"#3b5b51",
		].entries()) {
			ctx.fillStyle = color;
			for (let x = 0; x <= 2048; x += 2) {
				const y =
					477 +
					layer * 19 +
					Math.sin(x * 0.018 + layer * 3) * 13 +
					Math.sin(x * 0.044 + layer) * 4 +
					Math.sin(x * 0.083) * 2;
				ctx.fillRect(x, y, 3, 1024 - y);
				if (layer === 0 || random() > 0.34) continue;
				const h = (7 + layer ** 3 * 3.1) * (0.28 + random() * 0.72);
				ctx.fillRect(x, y - h, 1.5, h + 2);
				for (let i = 0; i < 16; i++) {
					const tip = y - h + i * h * 0.05;
					const spread = (0.04 + i * 0.009) * h;
					ctx.beginPath();
					ctx.moveTo(x, tip);
					ctx.lineTo(x - spread * (0.75 + random()), tip + h * 0.16);
					ctx.lineTo(x, tip + h * 0.1);
					ctx.lineTo(x + spread * (0.75 + random()), tip + h * 0.16);
					ctx.fill();
				}
			}
		}
	});
}

export function wovenRunner(): T.CanvasTexture | null {
	const texture = paint(512, 512, (ctx) => {
		ctx.fillStyle = "#753b32";
		ctx.fillRect(0, 0, 512, 512);
		const diamond = (x: number, y: number, radius: number, color: string) => {
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(Math.PI / 4);
			ctx.fillStyle = color;
			ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
			ctx.restore();
		};
		for (let i = 0; i < 2; i++) {
			ctx.fillStyle = "#403d2f";
			ctx.fillRect(9, 0, 50, 512);
			ctx.fillStyle = "#c3985c";
			for (const x of [8, 15, 52, 60, 74]) ctx.fillRect(x, 0, 3, 512);
			for (let y = 16; y < 512; y += 32) {
				diamond(35, y, 10, "#bb955d");
				diamond(35, y, 5, "#7d4134");
			}
			ctx.translate(512, 512);
			ctx.rotate(Math.PI);
		}
		for (let y = 0; y <= 512; y += 128) {
			for (const x of y % 256 ? [156, 356] : [256]) {
				diamond(x, y, 57, "#90523a");
				diamond(x, y, 52, "#603329");
				diamond(x, y, 39, "#a27348");
				diamond(x, y, 34, "#474a37");
				diamond(x, y, 17, "#c19761");
				diamond(x, y, 9, "#843e30");
			}
		}
		ctx.fillStyle = "rgba(28, 16, 14, .16)";
		for (let i = 0; i < 512; i += 3) ctx.fillRect(0, i, 512, 1);
	});
	if (texture) {
		texture.wrapT = T.RepeatWrapping;
		texture.repeat.y = 12;
	}
	return texture;
}
