import * as T from "three";
import { forestHorizon, wovenRunner } from "./library-3d-decoration";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
	AISLE_SHELVES,
	ANNEX_WALLS,
	CHAIRS,
	FLOOR_SLABS,
	GUARDS,
	PLANTS,
	ROOM_FIXTURES,
	ROOMS,
	STAIRS,
	SURFACES,
	TABLES,
	UPPER,
	UPPER_WALLS,
	WALL_SHELVES,
	fixturePoint,
	type FloorBox,
} from "./library-3d-layout";
import type { LibraryDrawing } from "./library-3d-view";
import type {
	LibraryTextures,
	LibraryTextureSet,
} from "./library-3d-materials";

export const SOLID_WINDOWS: readonly number[] = [-10.75, -5.25, 0.25, 5.75, 11];
export interface SolidLibraryDrawing extends LibraryDrawing {
	setLighting(lighting: "day" | "night"): void;
	update(position: T.Vector3): boolean;
}

/** Independent furniture/architecture builder. All dimensions are in shared metres. */
export function createSolidLibraryModel(
	textures: LibraryTextures,
	mobile: boolean,
): SolidLibraryDrawing {
	const root = new T.Group();
	root.name = "solid-library";
	const geometry = new Set<T.BufferGeometry>();
	const materials = new Set<T.Material>();
	const cache = new Map<string, T.BufferGeometry>();
	const batches = new Map<
		string,
		{
			geometry: T.BufferGeometry;
			material: T.Material;
			matrices: T.Matrix4[];
			shadow: boolean;
			detail: boolean;
		}
	>();
	const microDetails: T.InstancedMesh[] = [];
	const bookSpineMeshes: T.InstancedMesh[] = [];
	const lampPoints: T.Vector3[] = [];

	let frame: FloorBox = { x: 0, z: 0, width: 0, depth: 0 };
	let seed = 61703;
	const random = () => {
		seed = (seed * 1664525 + 1013904223) >>> 0;
		return seed / 4294967296;
	};
	const material = (
		value: T.MeshStandardMaterialParameters,
		maps?: LibraryTextureSet,
	) => {
		const m = new T.MeshStandardMaterial({
			...value,
			map: maps?.color || null,
			normalMap: maps?.normal || null,
			roughnessMap: maps?.roughness || null,
		});
		if (maps?.normal) m.normalScale.set(0.28, 0.28);
		if (maps?.color) {
			// World-scaled triplanar colour/roughness: table tops, legs and trim share
			// real-sized grain instead of stretching one image across every part.
			m.onBeforeCompile = (shader) => {
				shader.vertexShader = shader.vertexShader.replace(
					"#include <common>",
					"#include <common>\nvarying vec3 vLibraryWorld; varying vec3 vLibraryNormal;",
				);
				shader.vertexShader = shader.vertexShader.replace(
					"#include <worldpos_vertex>",
					`#include <worldpos_vertex>
				vec4 libraryWorld = vec4(transformed, 1.0); vec3 libraryNormal = objectNormal;
				#ifdef USE_INSTANCING
				 libraryWorld = instanceMatrix * libraryWorld; libraryNormal = mat3(instanceMatrix) * libraryNormal;
				#endif
				vLibraryWorld = (modelMatrix * libraryWorld).xyz; vLibraryNormal = normalize(mat3(modelMatrix) * libraryNormal);`,
				);
				const scale =
					maps === textures.sets.wood
						? 1.25
						: maps === textures.sets.floor
							? 0.5
							: 1;
				shader.fragmentShader = shader.fragmentShader.replace(
					"#include <common>",
					`#include <common>
				varying vec3 vLibraryWorld; varying vec3 vLibraryNormal;
				vec4 librarySample(sampler2D sourceMap) { vec3 w=pow(abs(vLibraryNormal),vec3(8.0)); w/=max(w.x+w.y+w.z,0.0001); vec3 p=vLibraryWorld*${scale.toFixed(2)}; return texture2D(sourceMap,p.zy)*w.x+texture2D(sourceMap,p.xz)*w.y+texture2D(sourceMap,p.xy)*w.z; }`,
				);
				shader.fragmentShader = shader.fragmentShader.replace(
					"#include <map_fragment>",
					T.ShaderChunk.map_fragment.replace(
						"texture2D( map, vMapUv )",
						"librarySample(map)",
					),
				);
				shader.fragmentShader = shader.fragmentShader.replace(
					"#include <roughnessmap_fragment>",
					T.ShaderChunk.roughnessmap_fragment.replace(
						"texture2D( roughnessMap, vRoughnessMapUv )",
						"librarySample(roughnessMap)",
					) +
						`\nroughnessFactor = max(roughnessFactor, ${maps === textures.sets.wood ? "0.58" : maps === textures.sets.floor ? "0.65" : "0.85"});`,
				);
			};
			m.customProgramCacheKey = () =>
				`library-world-${maps === textures.sets.wood ? "wood" : maps === textures.sets.floor ? "floor" : "other"}`;
		}
		materials.add(m);
		return m;
	};
	const wood = material(
		{ color: 0x71503a, roughness: 0.72 },
		textures.sets.wood,
	);
	const trim = material(
		{ color: 0x513727, roughness: 0.66 },
		textures.sets.wood,
	);
	const floor = material(
		{ color: 0xbda47e, roughness: 0.82 },
		textures.sets.floor,
	);
	const plaster = material(
		{ color: 0xe1dbca, roughness: 0.93 },
		textures.sets.plaster,
	);
	const fabric = material(
		{ color: 0x85947b, roughness: 0.95 },
		textures.sets.fabric,
	);
	const brass = material({ color: 0xafa16b, metalness: 0.74, roughness: 0.36 });
	const darkMetal = material({
		color: 0x252b24,
		metalness: 0.65,
		roughness: 0.5,
	});

	const ivory = material({ color: 0xe7dfc8, roughness: 0.8 });
	const paper = material({ color: 0xe4d9bf, roughness: 0.97 });
	const pageEdges = material({ color: 0xc7b99c, roughness: 1 });
	const terracotta = material({ color: 0x815f47, roughness: 0.87 });
	const leafMat = material({
		color: 0x456341,
		roughness: 0.8,
		side: T.DoubleSide,
	});
	const leafVein = material({ color: 0x627254, roughness: 0.83 });
	const glass = material({
		color: 0xa8c5ba,
		transparent: true,
		opacity: 0.13,
		roughness: 0.13,
		metalness: 0.18,
		depthWrite: false,
		side: T.DoubleSide,
	});
	const windowGlass = material({
		color: 0xaacbd3,
		transparent: true,
		opacity: 0.1,
		roughness: 0.15,
		depthWrite: false,
		side: T.DoubleSide,
	});
	const horizon = forestHorizon();
	const weave = wovenRunner();
	const runner = material({
		color: weave ? 0xffffff : 0x753b32,
		roughness: 0.98,
	});
	runner.map = weave;
	const sky = material({
		color: 0x000000,
		emissive: 0xfff6e5,
		side: T.DoubleSide,
	});
	sky.emissiveMap = horizon;
	const enamel = material({
		color: 0x126342,
		roughness: 0.24,
		emissive: 0x064228,
	});
	const leather = material({ color: 0x344934, roughness: 0.83 });
	const bronze = material({
		color: 0x81502a,
		metalness: 0.62,
		roughness: 0.41,
	});
	const bulb = material({
		color: 0xffecc0,
		emissive: 0xffd795,
		emissiveIntensity: 1.4,
		roughness: 0.45,
	});

	const bookColors = [
		0x556350, 0x674847, 0x3f535b, 0x8f775c, 0x6c6453, 0x484548, 0x76806b,
		0x8d694c,
	].map((color) => material({ color, roughness: 0.87 }));

	function shape(key: string, make: () => T.BufferGeometry): T.BufferGeometry {
		let result = cache.get(key);
		if (!result) {
			result = make();
			geometry.add(result);
			cache.set(key, result);
		}
		return result;
	}
	const cube = shape("cube", () => new T.BoxGeometry(1, 1, 1));
	// Only the fore-edge of the spine is curved. Share a six-sided profile across the stacks.
	const bookSpineGeometry = shape("book-spine", () => {
		const section = new T.Shape();
		section.moveTo(-0.5, 0.5);
		section.lineTo(-0.5, -0.15);
		section.lineTo(-0.42, -0.5);
		section.lineTo(0.42, -0.5);
		section.lineTo(0.5, -0.15);
		section.lineTo(0.5, 0.5);
		section.closePath();
		return new T.ExtrudeGeometry(section, { depth: 1, bevelEnabled: false })
			.translate(0, 0, -0.5)
			.rotateX(Math.PI / 2);
	});
	const rounded = shape(
		"rounded",
		() => new RoundedBoxGeometry(1, 1, 1, 1, 0.035),
	);
	const sphere = shape(
		"sphere",
		() => new T.SphereGeometry(1, mobile ? 10 : 16, 8),
	);
	const cylinder = shape(
		"cylinder",
		() => new T.CylinderGeometry(1, 1, 1, mobile ? 10 : 16),
	);
	const matrix = new T.Matrix4(),
		orientation = new T.Quaternion();
	function instance(
		g: T.BufferGeometry,
		m: T.Material,
		x: number,
		y: number,
		z: number,
		scale: [number, number, number],
		rotation?: T.Euler,
		detail = false,
		shadow = true,
	) {
		const p = fixturePoint(frame, x, y, z);
		orientation.setFromEuler(rotation || new T.Euler());
		orientation.premultiply(
			new T.Quaternion().setFromAxisAngle(
				new T.Vector3(0, 1, 0),
				frame.yaw || 0,
			),
		);
		matrix.compose(
			new T.Vector3(p.x, p.y, p.z),
			orientation,
			new T.Vector3(...scale),
		);
		const bucket = detail
			? `${Math.floor(p.x / 6)}:${Math.floor(p.y / 4)}:${Math.floor(p.z / 6)}`
			: "";
		const key = `${g.uuid}:${m.uuid}:${detail}:${shadow}:${bucket}`;
		let b = batches.get(key);
		if (!b) {
			b = { geometry: g, material: m, matrices: [], detail, shadow };
			batches.set(key, b);
		}
		b.matrices.push(matrix.clone());
	}
	function box(
		x: number,
		y: number,
		z: number,
		w: number,
		h: number,
		d: number,
		m = wood,
		bevel = true,
		rotation?: T.Euler,
		detail = false,
	) {
		instance(
			bevel ? rounded : cube,
			m,
			x,
			y,
			z,
			[w, h, d],
			rotation,
			detail,
			m !== glass && m !== windowGlass && m !== sky && m !== bulb,
		);
	}
	function ball(x: number, y: number, z: number, radius: number, m = brass) {
		instance(sphere, m, x, y, z, [radius, radius, radius]);
	}
	function rod(
		a: T.Vector3,
		b: T.Vector3,
		radius: number,
		m = brass,
		detail = false,
	) {
		const centre = a.clone().add(b).multiplyScalar(0.5);
		const q = new T.Quaternion().setFromUnitVectors(
			new T.Vector3(0, 1, 0),
			b.clone().sub(a).normalize(),
		);
		instance(
			cylinder,
			m,
			centre.x,
			centre.y,
			centre.z,
			[radius, a.distanceTo(b), radius],
			new T.Euler().setFromQuaternion(q),
			detail,
		);
	}
	function lathe(
		key: string,
		points: number[][],
		x: number,
		y: number,
		z: number,
		m: T.Material,
		rotation?: T.Euler,
	) {
		const g = shape(
			key,
			() =>
				new T.LatheGeometry(
					points.map((p) => new T.Vector2(p[0], p[1])),
					mobile ? 18 : 28,
				),
		);
		instance(g, m, x, y, z, [1, 1, 1], rotation);
	}
	function curve(
		key: string,
		points: number[][],
		radius: number,
		m: T.Material,
		detail = false,
	) {
		const g = shape(
			key,
			() =>
				new T.TubeGeometry(
					new T.CatmullRomCurve3(
						points.map(
							(p) => new T.Vector3(...(p as [number, number, number])),
						),
					),
					14,
					radius,
					6,
					false,
				),
		);
		instance(g, m, 0, 0, 0, [1, 1, 1], undefined, detail);
	}
	function inFrame(f: FloorBox, draw: () => void) {
		const previous = frame;
		frame = f;
		draw();
		frame = previous;
	}
	function wall(f: FloorBox) {
		inFrame(f, () => {
			const h = f.height || 4.4;
			box(0, h / 2, 0, f.width, h, f.depth, plaster, false);
			// Panelled dado, two mouldings and a substantial skirting line.
			box(0, 0.61, 0, f.width + 0.025, 1.2, f.depth + 0.028, wood, false);
			for (const [y, height] of [
				[0.1, 0.18],
				[1.21, 0.095],
				[1.3, 0.03],
				[h - 0.12, 0.14],
			])
				box(0, y, 0, f.width + 0.08, height, f.depth + 0.08, trim);
		});
	}
	// Floors use metres in UV coordinates, rather than stretching one tile over a hall.
	const floorBox = (
		x: number,
		y: number,
		z: number,
		w: number,
		h: number,
		d: number,
	) => {
		const g = shape(`floor:${w}:${h}:${d}`, () => {
			const result = new T.BoxGeometry(w, h, d);
			const uv = result.getAttribute("uv"),
				normal = result.getAttribute("normal");
			for (let i = 0; i < uv.count; i++) {
				const ny = Math.abs(normal.getY(i)) > 0.9;
				uv.setXY(
					i,
					uv.getX(i) * (ny ? w / 2 : w),
					uv.getY(i) * (ny ? d / 2 : h),
				);
			}
			return result;
		});
		instance(g, floor, x, y, z, [1, 1, 1]);
	};
	floorBox(0, -0.15, 0, 20.6, 0.3, 28.6);
	floorBox(0, -0.15, 23.9, 19.5, 0.3, 19.2);
	const carpet = shape("runner", () => new T.PlaneGeometry(1.86, 22.32));
	instance(
		carpet,
		runner,
		0,
		0.009,
		-0.4,
		[1, 1, 1],
		new T.Euler(-Math.PI / 2, 0, 0),
	);
	for (const f of FLOOR_SLABS)
		floorBox(
			f.x,
			(f.base || 0) + (f.height || 0.18) / 2,
			f.z,
			f.width,
			f.height || 0.18,
			f.depth,
		);
	for (const f of SURFACES.filter((f) => !f.rise && f.z > 33.5 && f.base === 0))
		floorBox(f.x, -0.085, f.z, f.width, 0.17, f.depth);
	wall({ x: 10, z: 0, width: 0.5, depth: 28, height: 8 });
	wall({ x: 0, z: -14, width: 20, depth: 0.5, height: 8 });
	for (const f of [...ANNEX_WALLS, ...UPPER_WALLS]) wall(f);
	for (const f of GUARDS.filter((f) => !f.base)) wall(f);
	box(0, 8.13, 0, 20.5, 0.25, 28.5, plaster, false);
	box(0, 7.88, 23.75, 19.5, 0.16, 19.5, plaster, false);
	for (const x of [-5.6, 5.6])
		box(x, UPPER - 0.14, 23.75, 8.2, 0.12, 19.5, plaster, false);
	// Recessed timber coffers with paired mouldings.
	for (const x of [-9.48, -6.3, -2.1, 2.1, 6.3, 9.48]) {
		box(x, 7.89, 0, 0.18, 0.24, 27.7, wood, false);
		box(x, 7.78, 0, 0.29, 0.065, 27.7, trim, false);
	}
	for (const z of [-13.47, -8, -2.5, 3, 8.5, 13.55]) {
		box(0, 7.76, z, 19.6, 0.49, 0.27, trim, false);
		box(0, 7.54, z, 19.6, 0.085, 0.4, wood, false);
		box(0, 7.48, z, 19.6, 0.04, 0.21, trim, false);
		box(-9.63, 4.4, z, 0.32, 6.4, 0.34, wood, false);
		for (const y of [1.37, 7.25, 7.43])
			box(-9.59, y, z, 0.44, 0.13, 0.52, trim);
	}
	// One distant horizon supplies parallax across all five windows.
	const landscape = shape(
		"landscape",
		() => new T.CylinderGeometry(26, 26, 94, 64, 1, true, Math.PI, Math.PI),
	);
	instance(landscape, sky, -10.22, 0, 0, [1, 1, 1], undefined, false, false);
	// A single perforated wall, with actual arched holes. Boundary collision stays solid.
	const outsideWall = new T.Shape();
	outsideWall.moveTo(-14, 0);
	outsideWall.lineTo(14, 0);
	outsideWall.lineTo(14, 8);
	outsideWall.lineTo(-14, 8);
	outsideWall.closePath();
	function archOutline(z: number): T.Path {
		const p = new T.Path();
		p.moveTo(z - 2.28, 1.3);
		p.lineTo(z + 2.28, 1.3);
		p.lineTo(z + 2.28, 4.5);
		p.absarc(z, 4.5, 2.28, 0, Math.PI, false);
		p.closePath();
		return p;
	}
	for (const z of SOLID_WINDOWS) outsideWall.holes.push(archOutline(z));
	const wallGeometry = new T.ExtrudeGeometry(outsideWall, {
		depth: 0.4,
		bevelEnabled: false,
		curveSegments: 28,
	});
	geometry.add(wallGeometry);
	const wallMesh = new T.Mesh(wallGeometry, plaster);
	wallMesh.rotation.y = -Math.PI / 2;
	wallMesh.position.x = -9.8;
	wallMesh.castShadow = wallMesh.receiveShadow = true;
	root.add(wallMesh);
	for (const z of SOLID_WINDOWS) {
		const paneShape = new T.Shape(archOutline(z).getPoints(32));
		const paneGeometry = new T.ShapeGeometry(paneShape);
		geometry.add(paneGeometry);
		const pane = new T.Mesh(paneGeometry, windowGlass);
		pane.rotation.y = -Math.PI / 2;
		pane.position.x = -10;
		root.add(pane);
		for (const dz of [-1.14, 1.14])
			box(-9.78, 2.9, z + dz, 0.095, 3.2, 0.049, trim, false);
		for (const y of [2.22, 3.86])
			box(-9.78, y, z, 0.095, 0.046, 4.56, trim, false);
		for (const dz of [-2.3, 0, 2.3])
			rod(
				new T.Vector3(-9.7, 1.3, z + dz),
				new T.Vector3(-9.7, dz === 0 ? 6.78 : 4.5, z + dz),
				0.045,
				trim,
			);
		for (const y of [1.3, 3.15, 4.5])
			rod(
				new T.Vector3(-9.7, y, z - 2.3),
				new T.Vector3(-9.7, y, z + 2.3),
				0.045,
				trim,
			);
		const arc = shape(
			"window-arch",
			() => new T.TorusGeometry(2.3, 0.065, 7, 36, Math.PI),
		);
		instance(
			arc,
			trim,
			-9.7,
			4.5,
			z,
			[1, 1, 1],
			new T.Euler(0, -Math.PI / 2, 0),
		);
		for (const radius of [0.62, 2.14, 2.43])
			instance(
				arc,
				radius === 2.43 ? wood : brass,
				-9.69,
				4.5,
				z,
				[radius / 2.3, radius / 2.3, 1],
				new T.Euler(0, -Math.PI / 2, 0),
			);
		for (let i = 1; i < 10; i++) {
			if (i === 5) continue;
			const angle = (i * Math.PI) / 10;
			const onArch = (r: number) =>
				new T.Vector3(-9.7, 4.5 + Math.sin(angle) * r, z + Math.cos(angle) * r);
			rod(onArch(0.62), onArch(2.27), 0.025, trim);
		}
		box(-9.55, 1.21, z, 0.75, 0.14, 4.94, wood);
	}
	box(-9.78, 0.61, 0, 0.22, 1.2, 28, wood, false);
	box(-9.65, 0.1, 0, 0.16, 0.18, 28, trim);
	// Framed panel doors and a brass dial terminate the view from the gallery.
	for (const side of [-1, 1]) {
		const x = side * 1.1;
		box(x, 1.65, -13.7, 2.18, 3.3, 0.12, wood, false);
		for (const [y, h] of [
			[0.69, 0.91],
			[2.3, 1.85],
		]) {
			box(x, y, -13.612, 1.79, h, 0.064, trim, false);
			box(x, y, -13.576, 1.64, h - 0.15, 0.056, wood);
			for (const sign of [-1, 1]) {
				box(x + sign * 0.85, y, -13.56, 0.014, h - 0.086, 0.016, bronze, false);
				box(
					x,
					y + sign * (h / 2 - 0.043),
					-13.56,
					1.7,
					0.014,
					0.016,
					bronze,
					false,
				);
			}
		}
		box(side * 0.17, 1.28, -13.53, 0.124, 0.46, 0.035, bronze);
		ball(side * 0.17, 1.35, -13.44, 0.062);
		box(side * 2.32, 1.77, -13.58, 0.28, 3.54, 0.3, trim, false);
		for (const y of [0.21, 3.39])
			box(side * 2.32, y, -13.51, 0.4, 0.24, 0.39, wood);
	}
	box(0, 3.59, -13.53, 5.04, 0.24, 0.4, trim);
	box(0, 3.75, -13.51, 5.27, 0.1, 0.49, wood);
	const face = new T.Euler(Math.PI / 2, 0, 0);
	for (const [radius, z, mat] of [
		[0.999, -13.65, trim],
		[0.9, -13.56, brass],
		[0.835, -13.49, ivory],
	] as const)
		instance(cylinder, mat, 0, 5.32, z, [radius, 0.116, radius], face);
	for (let i = 0; i < 60; i++) {
		const a = (i * Math.PI) / 30;
		const major = i % 5 === 0;
		box(
			Math.sin(a) * 0.71,
			5.32 + Math.cos(a) * 0.71,
			-13.42,
			major ? 0.045 : 0.014,
			major ? 0.158 : 0.049,
			0.014,
			darkMetal,
			false,
			new T.Euler(0, 0, -a),
		);
	}
	for (const [dx, dy] of [
		[-0.34, 0.22],
		[0.5, 0.36],
	])
		rod(
			new T.Vector3(0, 5.32, -13.39),
			new T.Vector3(dx, 5.32 + dy, -13.39),
			0.026,
			darkMetal,
		);
	ball(0, 5.32, -13.35, 0.055);
	for (const x of [-7.92, -4.69, 4.69, 7.92]) {
		box(x, 4.57, -13.66, 0.22, 6.65, 0.23, wood, false);
		for (const y of [1.44, 7.3, 7.55])
			box(x, y, -13.61, 0.38, 0.15, 0.35, trim);
	}
	for (const x of [-6.3, 6.3]) {
		box(x, 4.34, -13.695, 1.45, 4.49, 0.06, leather, false);
		for (const y of [2.15, 6.54])
			rod(
				new T.Vector3(x - 0.86, y, -13.63),
				new T.Vector3(x + 0.86, y, -13.63),
				0.042,
				brass,
			);
		for (const s of [-1, 1])
			box(x + s * 0.634, 4.34, -13.65, 0.022, 4.28, 0.019, brass, false);
		for (const size of [0.54, 0.41])
			for (let i = 0; i < 4; i++) {
				const a = (i * Math.PI) / 2;
				rod(
					new T.Vector3(
						x + size * Math.cos(a),
						4.6 + size * Math.sin(a),
						-13.63,
					),
					new T.Vector3(
						x - size * Math.sin(a),
						4.6 + size * Math.cos(a),
						-13.63,
					),
					0.017,
					brass,
				);
			}
	}
	function book(
		x: number,
		bottom: number,
		z: number,
		w: number,
		h: number,
		d: number,
		color: T.MeshStandardMaterial,
		lean = 0,
	) {
		const r = new T.Euler(0, 0, lean);
		box(
			x,
			bottom + h / 2,
			z,
			Math.max(w - 0.012, 0.028),
			h - 0.026,
			d - 0.026,
			paper,
			false,
			r,
		);
		for (const side of [-1, 1])
			box(x + (side * w) / 2, bottom + h / 2, z, 0.008, h, d, color, false, r);
		instance(
			bookSpineGeometry,
			color,
			x,
			bottom + h / 2,
			z - d / 2,
			[w + 0.006, h, 0.016],
			r,
		);
		const style = Math.floor(random() * 4);
		const bands =
			style === 0
				? [0.09, 0.14, 0.86, 0.91]
				: style === 1
					? [0.18, 0.77]
					: [0.1, 0.89];
		const spineMark = (
			t: number,
			width: number,
			height: number,
			mat: T.MeshStandardMaterial,
		) => {
			const offset = h * (t - 0.5);
			box(
				x - offset * Math.sin(lean),
				bottom + h / 2 + offset * Math.cos(lean),
				z - d / 2 - 0.01,
				w * width,
				height,
				0.004,
				mat,
				false,
				r,
				true,
			);
		};
		for (const t of bands) spineMark(t, 0.9, 0.008, brass);
		if (style === 1) spineMark(0.66, 0.74, h * 0.116, pageEdges);
		else if (style !== 3) {
			for (let i = 0; i < 3; i++)
				spineMark(0.71 - i * 0.043, 0.66 - i * 0.11, 0.008, brass);
			spineMark(0.29, 0.35, 0.015, bronze);
		}
	}
	function bookshelf(
		f: FloorBox,
		width: number,
		height: number,
		depth: number,
		bays: number,
		rows: number,
	) {
		inFrame(f, () => {
			box(0, height / 2, depth / 2 - 0.055, width, height, 0.085, trim, false);
			box(0, 0.095, 0, width + 0.06, 0.19, depth + 0.04, trim);
			box(0, height, 0, width + 0.14, 0.17, depth + 0.14, trim);
			box(0, height - 0.12, -depth / 2, width + 0.08, 0.035, 0.075, brass);
			for (let i = 0; i <= bays; i++) {
				const x = -width / 2 + (i * width) / bays;
				for (const y of [0.23, height - 0.25])
					box(x, y, -depth / 2 - 0.036, 0.197, 0.145, 0.106, wood);
				box(
					x,
					height / 2,
					-depth / 2 - 0.046,
					0.035,
					height - 0.65,
					0.012,
					bronze,
					false,
				);
				box(x, height / 2, 0, 0.12, height, depth, wood);
				box(
					x,
					height / 2,
					-depth / 2 - 0.02,
					0.145,
					height - 0.12,
					0.045,
					trim,
				);
			}
			for (let row = 0; row <= rows; row++)
				box(
					0,
					0.18 + (row * (height - 0.32)) / rows,
					0,
					width,
					0.078,
					depth,
					wood,
				);
			for (let bay = 0; bay < bays; bay++)
				for (let row = 0; row < rows; row++) {
					const left = -width / 2 + (bay * width) / bays + 0.1;
					const right = left + width / bays - 0.21;
					const bottom = 0.225 + (row * (height - 0.32)) / rows;
					let x = left;
					while (x < right - 0.2) {
						const w = 0.09 + random() * 0.1,
							h = ((height - 0.32) / rows) * (0.51 + random() * 0.34);
						const lean = random() < 0.045 ? (random() - 0.5) * 0.15 : 0;
						book(
							x + w / 2,
							bottom,
							-0.01 - random() * 0.02,
							w,
							h,
							depth * (0.61 + random() * 0.08),
							bookColors[Math.floor(random() * bookColors.length)],
							lean,
						);
						x += w + 0.012 + random() * 0.012;
						if (random() < 0.022) x += 0.11;
					}
				}
		});
	}
	for (const f of WALL_SHELVES) {
		if (f.width < f.depth)
			bookshelf({ ...f, yaw: Math.PI / 2 }, f.depth, f.height!, f.width, 10, 6);
		else bookshelf({ ...f, yaw: 0 }, f.width, f.height!, f.depth, 3, 5);
	}
	for (const f of AISLE_SHELVES)
		for (const side of [-1, 1])
			bookshelf(
				{ ...f, x: f.x + side * 0.2, yaw: (-side * Math.PI) / 2 },
				f.depth,
				4.45,
				0.4,
				5,
				5,
			);

	for (const f of AISLE_SHELVES) {
		for (const end of [-1, 1]) {
			const z = f.z + end * (f.depth / 2 + 0.068);
			for (const y of [1.14, 3.27]) {
				box(f.x, y, z, 0.692, 1.97, 0.036, wood, false);
				box(f.x, y, z + end * 0.024, 0.57, 1.82, 0.022, trim, false);
				for (const s of [-1, 1])
					box(
						f.x + s * 0.242,
						y,
						z + end * 0.04,
						0.013,
						1.714,
						0.014,
						bronze,
						false,
					);
				for (const s of [-1, 1])
					box(
						f.x,
						y + s * 0.855,
						z + end * 0.04,
						0.49,
						0.014,
						0.014,
						bronze,
						false,
					);
			}
			box(f.x, 1.64, z + end * 0.052, 0.382, 0.171, 0.03, brass);
			box(f.x, 1.64, z + end * 0.07, 0.322, 0.116, 0.01, ivory, false);
		}
	}
	function desk(w: number, d: number, height: number) {
		box(0, height - 0.06, 0, w, 0.12, d, wood, false);
		box(0, height - 0.018, 0, w + 0.045, 0.04, d + 0.045, wood);
		box(0, height - 0.102, 0, w + 0.02, 0.02, d + 0.02, bronze, false);
		for (const x of [-w / 2 + 0.16, w / 2 - 0.16])
			for (const z of [-d / 2 + 0.14, d / 2 - 0.14]) {
				const legHeight = height - 0.12;
				const leg = shape(
					"desk-leg",
					() =>
						new T.LatheGeometry(
							[
								[0.063, 0],
								[0.07, 0.07],
								[0.055, 0.104],
								[0.05, 0.16],
								[0.04, 0.24],
								[0.056, 0.56],
								[0.071, 0.635],
								[0.064, 0.69],
								[0.055, 0.71],
								[0.064, 0.79],
								[0.064, 1],
							].map(([r, t]) => new T.Vector2(r, t)),
							12,
						),
				);
				instance(leg, wood, x, 0, z, [1, legHeight, 1]);
				instance(
					cylinder,
					brass,
					x,
					0.105 * legHeight,
					z,
					[0.062, 0.017, 0.062],
				);
			}
		for (const z of [-d / 2 + 0.14, d / 2 - 0.14])
			box(0, height - 0.21, z, w - 0.27, 0.19, 0.08, trim);
		for (const x of [-w / 2 + 0.16, w / 2 - 0.16])
			box(x, height - 0.21, 0, 0.08, 0.19, d - 0.28, trim);
	}
	function chair() {
		box(0, 0.46, 0, 0.58, 0.095, 0.57);
		box(0, 0.515, -0.012, 0.5, 0.065, 0.47, fabric);
		for (const x of [-0.23, 0.23]) {
			for (const z of [-0.22, 0.22]) {
				box(x, 0.215, z, 0.058, 0.43, 0.058);
				instance(cylinder, bronze, x, 0.035, z, [0.042, 0.07, 0.042]);
			}
			box(x, 0.2, 0, 0.025, 0.04, 0.46, trim);
			box(
				x,
				0.788,
				0.246,
				0.055,
				0.694,
				0.06,
				wood,
				true,
				new T.Euler(0.075, 0, 0),
			);
			ball(x, 1.135, 0.273, 0.04, bronze);
		}
		box(0, 0.63, 0.233, 0.47, 0.067, 0.048, trim);
		for (let i = -2; i <= 2; i++) {
			const x = i * 0.074;
			rod(
				new T.Vector3(x, 0.64, 0.23),
				new T.Vector3(x, 1.05, 0.265),
				0.015,
				wood,
			);
			instance(cylinder, brass, x, 0.935, 0.256, [0.018, 0.027, 0.018]);
		}
		box(0, 1.057, 0.268, 0.515, 0.115, 0.072, wood);
		box(0, 1.054, 0.306, 0.405, 0.013, 0.007, bronze, false);
	}
	function lamp(x: number, y: number, z: number) {
		// A banker's lamp with a pivoting barrel shade, glazed inside and out.
		lathe(
			"lamp-base",
			[
				[0, 0],
				[0.18, 0],
				[0.195, 0.013],
				[0.19, 0.029],
				[0.165, 0.036],
				[0.16, 0.052],
				[0.113, 0.065],
				[0.066, 0.09],
				[0.05, 0.115],
				[0.031, 0.128],
				[0.031, 0.31],
				[0.042, 0.32],
				[0.04, 0.34],
				[0.022, 0.352],
				[0, 0.352],
			],
			x,
			y,
			z,
			bronze,
		);
		for (const [radius, dy] of [
			[0.175, 0.036],
			[0.049, 0.117],
			[0.041, 0.315],
		]) {
			instance(cylinder, brass, x, y + dy, z, [radius, 0.012, radius]);
		}
		for (const s of [-1, 1]) {
			const arm = shape(
				"lamp-arm",
				() =>
					new T.TubeGeometry(
						new T.CatmullRomCurve3([
							new T.Vector3(0, 0.33, 0),
							new T.Vector3(0.26, 0.34, 0),
							new T.Vector3(0.348, 0.395, 0),
							new T.Vector3(0.35, 0.53, 0),
						]),
						16,
						0.014,
						8,
						false,
					),
			);
			instance(
				arm,
				brass,
				x,
				y,
				z,
				[1, 1, 1],
				new T.Euler(0, s < 0 ? Math.PI : 0, 0),
			);
			rod(
				new T.Vector3(x + s * 0.298, y + 0.53, z),
				new T.Vector3(x + s * 0.371, y + 0.53, z),
				0.025,
				bronze,
			);
			ball(x + s * 0.369, y + 0.53, z, 0.026);
		}
		// The lathe axis becomes the horizontal axle. The lamp is open underneath.
		const axle = new T.Euler(0, 0, Math.PI / 2);
		const arc = Math.PI * 1.1;
		const start = -Math.PI * 0.05;
		for (const inner of [false, true]) {
			const shell = shape(inner ? "lamp-lining" : "lamp-enamel", () => {
				const outline = [
					[0, -0.312],
					[0.092, -0.31],
					[0.145, -0.299],
					[0.174, -0.268],
					[0.183, -0.216],
					[0.184, 0.216],
					[0.174, 0.268],
					[0.145, 0.299],
					[0.092, 0.31],
					[0, 0.312],
				];
				const profile = outline.map(
					([r, t]) =>
						new T.Vector2(r * (inner ? 0.955 : 1), t * (inner ? 0.987 : 1)),
				);
				return new T.LatheGeometry(
					inner ? profile.reverse() : profile,
					mobile ? 18 : 32,
					start,
					arc,
				);
			});
			instance(shell, inner ? ivory : enamel, x, y + 0.53, z, [1, 1, 1], axle);
		}
		for (const side of [-1, 1])
			rod(
				new T.Vector3(x - 0.265, y + 0.503, z + side * 0.174),
				new T.Vector3(x + 0.265, y + 0.503, z + side * 0.174),
				0.006,
			);
		instance(
			sphere,
			bulb,
			x,
			y + 0.543,
			z,
			[0.17, 0.056, 0.056],
			undefined,
			false,
			false,
		);
		rod(
			new T.Vector3(x + 0.237, y + 0.535, z + 0.06),
			new T.Vector3(x + 0.237, y + 0.29, z + 0.06),
			0.003,
			brass,
			true,
		);
		ball(x + 0.237, y + 0.29, z + 0.06, 0.013);
		const p = fixturePoint(frame, x, y + 0.49, z);
		lampPoints.push(new T.Vector3(p.x, p.y, p.z));
	}
	function closedBook(
		x: number,
		bottom: number,
		z: number,
		yaw: number,
		colour: T.MeshStandardMaterial,
	) {
		const p = fixturePoint(frame, x, bottom, z);
		inFrame(
			{
				x: p.x,
				z: p.z,
				base: p.y,
				width: 0.39,
				depth: 0.54,
				yaw: (frame.yaw || 0) + yaw,
			},
			() => {
				box(0, 0.039, 0, 0.367, 0.057, 0.515, paper, false);
				for (const y of [0.006, 0.072]) box(0, y, 0, 0.39, 0.012, 0.54, colour);
				box(-0.189, 0.039, 0, 0.022, 0.077, 0.54, colour);
				for (const dz of [-0.205, 0.205])
					box(-0.19, 0.039, dz, 0.024, 0.079, 0.012, brass, false);
				for (const dz of [-0.216, 0.216])
					box(0, 0.079, dz, 0.304, 0.002, 0.004, brass, false);
				for (const dx of [-0.152, 0.152])
					box(dx, 0.079, 0, 0.004, 0.002, 0.435, brass, false);
				box(
					0,
					0.08,
					0,
					0.06,
					0.002,
					0.06,
					brass,
					false,
					new T.Euler(0, 0.785, 0),
				);
			},
		);
	}
	function openVolume(x: number, y: number, z: number) {
		for (const s of [-1, 1]) {
			box(
				x + s * 0.158,
				y + 0.006,
				z,
				0.316,
				0.012,
				0.432,
				bookColors[1],
				false,
			);
			box(x + s * 0.156, y + 0.024, z, 0.298, 0.027, 0.412, pageEdges, false);
			const pages = shape("open-page", () => {
				const g = new T.PlaneGeometry(0.303, 0.412, 18, 1);
				const pos = g.getAttribute("position");
				for (let i = 0; i < pos.count; i++) {
					const t = pos.getX(i) / 0.303 + 0.5;
					pos.setZ(
						i,
						0.016 * Math.sin(Math.PI * t) +
							0.015 * (1 - Math.exp(-18 * t)) * (1 - t),
					);
				}
				g.computeVertexNormals();
				return g;
			});
			instance(
				pages,
				paper,
				x + s * 0.155,
				y + 0.038,
				z,
				[1, 1, 1],
				new T.Euler(-Math.PI / 2, 0, s < 0 ? Math.PI : 0),
			);
			for (let line = 0; line < 14; line++) {
				const length = line % 6 === 5 ? 0.135 : 0.214;
				for (let i = 0; i < 5; i++) {
					const dx = 0.047 + ((i + 0.5) * length) / 5;
					const t = (dx - 0.0035) / 0.303;
					const dy =
						0.016 * Math.sin(Math.PI * t) +
						0.015 * (1 - Math.exp(-18 * t)) * (1 - t);
					box(
						x + s * dx,
						y + 0.04 + dy,
						z - 0.148 + line * 0.022,
						length / 5,
						0.001,
						0.003,
						pageEdges,
						false,
						new T.Euler(0, 0, s * (0.05 * Math.cos(Math.PI * t) - 0.05)),
						true,
					);
				}
			}
		}
		box(x, y + 0.036, z + 0.165, 0.018, 0.004, 0.178, bookColors[1], false);
	}
	for (const [index, f] of TABLES.entries())
		inFrame(f, () => {
			const top = 0.9;
			desk(f.width, f.depth, top);
			for (const x of [-1.5, 0, 1.5]) lamp(x, top + 0.002, 0);
			for (const x of [-1.5, 0, 1.5])
				for (const side of [-1, 1]) {
					box(x, top + 0.006, side * 0.653, 1.2, 0.008, 0.83, leather, false);
					for (const dz of [-0.38, 0.38])
						box(
							x,
							top + 0.011,
							side * 0.653 + dz,
							1.12,
							0.001,
							0.005,
							bronze,
							false,
						);
					for (const dx of [-0.56, 0.56])
						box(
							x + dx,
							top + 0.011,
							side * 0.653,
							0.005,
							0.001,
							0.76,
							bronze,
							false,
						);
				}
			const stack = index ? 1.43 : -1.52;
			for (let i = 0; i < 3; i++)
				closedBook(
					stack + i * 0.018,
					top + 0.01 + i * 0.078,
					0.67,
					[0.09, -0.11, 0.035][i],
					bookColors[2 + i],
				);
			openVolume(index ? 0 : 1.5, top + 0.01, 0.65);
			closedBook(-0.1, top + 0.01, -0.63, 0.13, bookColors[1]);
		});
	for (const f of CHAIRS) {
		const table = TABLES.reduce((a, b) =>
			Math.abs(f.z - a.z) < Math.abs(f.z - b.z) ? a : b,
		);
		inFrame({ ...f, yaw: (f.yaw || 0) + (f.z < table.z ? Math.PI : 0) }, chair);
	}
	for (const z of [0, 8.7])
		inFrame({ x: -8.2, z, width: 0, depth: 0 }, () => {
			box(0, 0.48, 0, 0.94, 0.13, 1.76);
			box(0, 0.575, -0.3, 0.84, 0.11, 1.08, fabric);
			box(-0.46, 0.85, -0.3, 0.08, 0.66, 1.16);
			for (const side of [-1, 1]) box(0, 0.25, side * 0.7, 0.72, 0.5, 0.09);
			box(0, 0.616, 0.58, 0.91, 0.15, 0.59, wood);
			lamp(0, 0.691, 0.57);
		});
	// Curved leaf surfaces with real spatial volume; no crossed billboard leaves.
	const leaf = shape("leaf", () => {
		const positions: number[] = [],
			indices: number[] = [],
			normals: number[] = [];
		for (let row = 0; row <= 9; row++) {
			const t = row / 9,
				halfWidth = Math.sin(t * Math.PI) * 0.17;
			for (let col = 0; col < 3; col++) {
				positions.push(
					(col - 1) * halfWidth,
					t * 0.82 + (col === 1 ? 0.028 : 0),
					t * t * 0.6,
				);
				normals.push(0, 0, 1);
			}
			if (row < 9)
				for (let col = 0; col < 2; col++) {
					const a = row * 3 + col;
					indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
				}
		}
		const g = new T.BufferGeometry();
		g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
		g.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
		g.setIndex(indices);
		g.computeVertexNormals();
		return g;
	});
	for (const f of PLANTS)
		inFrame(f, () => {
			lathe(
				"planter",
				[
					[0.24, 0],
					[0.25, 0.05],
					[0.36, 0.63],
					[0.4, 0.68],
					[0.4, 0.74],
					[0.34, 0.74],
					[0.34, 0.67],
				],
				0,
				0,
				0,
				terracotta,
			);
			instance(cylinder, trim, 0, 0.67, 0, [0.34, 0.04, 0.34]);
			for (let i = 0; i < 12; i++) {
				const angle = i * 2.399,
					scale = 0.7 + random() * 0.5;
				instance(
					leaf,
					leafMat,
					0,
					0.76 + random() * 0.3,
					0,
					[scale, scale, scale],
					new T.Euler(0.07 + random() * 0.25, angle, 0),
				);
				rod(
					new T.Vector3(0, 0.7, 0),
					new T.Vector3(
						Math.sin(angle) * 0.22,
						1.45 * scale,
						Math.cos(angle) * 0.22,
					),
					0.008,
					leafVein,
					true,
				);
			}
		});

	// A matted triptych in the staff lounge uses three neighbouring crops of the forest.
	const print = material({ color: 0xffecce, roughness: 1 });
	print.map = horizon;
	for (let i = -1; i <= 1; i++) {
		const z = 28.67 + i * 0.95;
		box(-9.53, UPPER + 2.03, z, 0.084, 1.22, 0.81, trim, false);
		box(-9.48, UPPER + 2.03, z, 0.024, 1.13, 0.732, brass, false);
		box(-9.46, UPPER + 2.03, z, 0.022, 1.1, 0.7, paper, false);
		const picture = shape("forest-panel-" + i, () => {
			const g = new T.PlaneGeometry(0.58, 0.968);
			const uv = g.getAttribute("uv");
			for (let j = 0; j < uv.count; j++)
				uv.setXY(
					j,
					0.61 - i * 0.078 + uv.getX(j) * 0.064,
					0.414 + uv.getY(j) * 0.212,
				);
			return g;
		});
		instance(
			picture,
			print,
			-9.446,
			UPPER + 2.03,
			z,
			[1, 1, 1],
			new T.Euler(0, Math.PI / 2, 0),
		);
	}
	for (const room of ROOMS)
		inFrame(room, () => {
			const door = room.doorX - room.x;
			for (const z of [-0.82, 0.82]) box(door, 1.52, z, 0.24, 3.04, 0.15, trim);
			box(door, 3.06, 0, 0.24, 0.15, 1.82, trim);
			const ceiling = room.base ? 3.4 : 4.2;
			box(
				door,
				(ceiling + 3.1) / 2,
				0,
				0.195,
				ceiling - 3.1,
				1.52,
				plaster,
				false,
			);
			for (const sign of [-1, 1]) {
				box(door, 0.14, sign * 0.83, 0.305, 0.28, 0.195, wood);
				box(door, 2.92, sign * 0.83, 0.305, 0.093, 0.195, brass, false);
				rod(
					new T.Vector3(door, 2.72, sign * 0.35),
					new T.Vector3(door, 3.02, sign * 0.35),
					0.009,
					bronze,
				);
			}
			box(door, 2.59, 0, 0.28, 0.31, 0.97, wood);
			for (const z of [-0.39, 0.39])
				ball(door - Math.sign(room.x) * 0.16, 2.59, z, 0.018);
		});
	for (const f of ROOM_FIXTURES)
		inFrame(f, () => {
			const w = f.width,
				d = f.depth,
				h = f.height;
			if (f.kind === "chair") {
				chair();
				return;
			}
			if (f.kind === "notice") {
				box(0, 1.55, 0, w, 1.48, d, trim);
				box(0, 1.55, -d / 2 - 0.012, w - 0.13, 1.35, 0.02, fabric);
				for (const x of [-0.5, 0, 0.5]) {
					box(
						x,
						1.54 + x * 0.09,
						-d / 2 - 0.025,
						0.37,
						0.53,
						0.012,
						paper,
						false,
						new T.Euler(0, 0, x * 0.04),
					);
					ball(x, 1.77, -d / 2 - 0.05, 0.023);
				}
				return;
			}
			if (f.kind === "cabinet" || f.kind === "records") {
				box(0, h / 2, 0, w, h, d, trim);
				box(0, h + 0.02, 0, w + 0.08, 0.09, d + 0.1);
				const front = -Math.sign(f.x) * (w / 2 + 0.022);
				for (let row = 0; row < 4; row++)
					for (let col = 0; col < 5; col++) {
						const y = 0.16 + ((row + 0.5) * (h - 0.25)) / 4,
							z = -d / 2 + ((col + 0.5) * d) / 5;
						box(front, y, z, 0.048, (h - 0.25) / 4 - 0.06, d / 5 - 0.065);
						if (f.kind === "cabinet") {
							box(front * 1.055, y + 0.09, z, 0.017, 0.065, 0.18, brass);
							box(front * 1.09, y + 0.09, z, 0.017, 0.044, 0.14, paper);
							rod(
								new T.Vector3(front * 1.1, y - 0.09, z - 0.075),
								new T.Vector3(front * 1.1, y - 0.09, z + 0.075),
								0.014,
							);
						} else {
							box(
								front * 1.06,
								y,
								z,
								0.028,
								0.36,
								0.36,
								bookColors[(col + row) % 8],
							);
							const disc = shape(
								"record-disc",
								() => new T.CylinderGeometry(0.14, 0.14, 0.012, 24),
							);
							instance(
								disc,
								darkMetal,
								front * 1.1,
								y,
								z,
								[1, 1, 1],
								new T.Euler(0, 0, Math.PI / 2),
							);
						}
					}
				return;
			}
			if (f.kind === "bench" || f.kind === "sofa") {
				box(0, 0.43, 0, w, 0.14, d);
				const cushions = 3;
				for (let i = 0; i < cushions; i++) {
					const x = ((i - 1) * (w - 0.3)) / 3;
					box(x, 0.565, -0.02, (w - 0.33) / 3, 0.19, d - 0.16, fabric);
					box(x, 0.84, d / 2 - 0.12, (w - 0.33) / 3, 0.53, 0.19, fabric);
					box(
						x,
						0.665,
						-d / 2 + 0.125,
						(w - 0.38) / 3,
						0.005,
						0.006,
						pageEdges,
						false,
						undefined,
						true,
					);
				}
				for (const side of [-1, 1]) {
					box(side * (w / 2 - 0.075), 0.71, 0, 0.15, 0.43, d, fabric);
					for (const z of [-d / 2 + 0.13, d / 2 - 0.13])
						box(side * (w / 2 - 0.15), 0.2, z, 0.11, 0.4, 0.11, trim);
				}
				return;
			}
			if (f.kind === "display") {
				box(0, 0.39, 0, w, 0.78, d);
				box(0, 0.82, 0, w + 0.04, 0.08, d + 0.04, trim);
				const displayH = 0.52;
				for (const x of [-w / 2, w / 2])
					for (const z of [-d / 2, d / 2])
						box(x, 0.85 + displayH / 2, z, 0.035, displayH, 0.035, brass);
				for (const x of [-w / 2, w / 2])
					box(x, 1.105, 0, 0.012, displayH, d, glass, false);
				for (const z of [-d / 2, d / 2])
					box(0, 1.105, z, w, displayH, 0.012, glass, false);
				box(0, 1.38, 0, w + 0.035, 0.018, d + 0.035, glass, false);
				box(0, 0.89, 0, 0.65, 0.025, 0.48, paper);
				return;
			}
			desk(w, d, h);
			if (f.kind === "catalogue" || f.kind === "folder") {
				const slots = f.kind === "catalogue" ? [-1.14, 0, 1.14] : [-0.75, 0.75];
				for (const x of slots) {
					box(x, h + 0.035, -0.12, 0.72, 0.044, 0.57, bookColors[2]);
					box(x, h + 0.062, -0.12, 0.64, 0.008, 0.5, paper);
					rod(
						new T.Vector3(x - 0.19, h + 0.077, -0.32),
						new T.Vector3(x - 0.19, h + 0.077, 0.08),
						0.008,
						darkMetal,
						true,
					);
				}
			} else if (f.kind === "phonograph") {
				box(0, h + 0.075, 0, 0.78, 0.15, 0.65, trim);
				instance(cylinder, darkMetal, -0.1, h + 0.159, 0, [0.26, 0.01, 0.26]);
				instance(cylinder, paper, -0.1, h + 0.166, 0, [0.075, 0.005, 0.075]);
				curve(
					"record-tonearm",
					[
						[0.24, h + 0.19, 0.16],
						[0.19, h + 0.225, 0.08],
						[0.04, h + 0.2, -0.04],
						[-0.02, h + 0.175, -0.06],
					],
					0.012,
					brass,
				);
				lathe(
					"phonograph-horn",
					[
						[0.065, 0],
						[0.07, 0.14],
						[0.12, 0.3],
						[0.24, 0.48],
						[0.44, 0.6],
						[0.445, 0.625],
						[0.43, 0.625],
						[0.23, 0.49],
						[0.105, 0.3],
						[0.055, 0.14],
					],
					0.35,
					h + 0.16,
					0.14,
					brass,
					new T.Euler(-0.55, 0, 0.12),
				);
			} else if (f.kind === "workbench") {
				if (f.id === "project-desk") {
					box(0, h + 0.5, 0.2, 0.96, 0.63, 0.065, darkMetal);
					box(0, h + 0.5, 0.16, 0.88, 0.55, 0.012, pageEdges);
					box(0, h + 0.12, 0.24, 0.06, 0.22, 0.09, darkMetal);
					box(0, h + 0.028, 0.2, 0.32, 0.04, 0.22, darkMetal);
				} else
					for (let i = 0; i < 4; i++)
						box(
							(i - 1.5) * 0.58,
							h + 0.04,
							-0.06,
							0.46,
							0.065,
							0.58,
							bookColors[i],
						);
			} else if (f.kind === "coffee") {
				closedBook(-0.16, h + 0.002, 0, 0.15, bookColors[0]);
				lathe(
					"cup",
					[
						[0, 0],
						[0.064, 0],
						[0.082, 0.142],
						[0.075, 0.142],
						[0.06, 0.012],
						[0, 0.012],
					],
					0.255,
					h + 0.003,
					0.08,
					ivory,
				);
				instance(cylinder, trim, 0.255, h + 0.12, 0.08, [0.073, 0.005, 0.073]);
				const handle = shape(
					"cup-handle",
					() => new T.TorusGeometry(0.044, 0.009, 6, 18),
				);
				instance(handle, ivory, 0.337, h + 0.08, 0.08, [1, 1, 1]);
			} else lamp(w * 0.22, h + 0.002, 0.06);
		});
	for (const z of [27.4, 30.7]) {
		box(9.47, 2.05, z, 0.12, 1.8, 1.92, trim);
		box(9.39, 2.05, z, 0.028, 1.64, 1.76, paper);
		// Blank framed sheets, not fabricated artworks or project contents.
	}
	// Real treads, stringers, handrail joints and landings, matching continuous physics ramps.
	for (let flight = 0; flight < 2; flight++) {
		const centre = STAIRS.centres[flight],
			bottom = flight * STAIRS.rise;
		for (let step = 0; step < STAIRS.steps; step++) {
			const t = (step + 0.5) / STAIRS.steps,
				z =
					flight === 0
						? STAIRS.start + t * (STAIRS.end - STAIRS.start)
						: STAIRS.end - t * (STAIRS.end - STAIRS.start);
			const top = bottom + ((step + 1) * STAIRS.rise) / STAIRS.steps;
			box(
				centre,
				top - 0.085,
				z,
				STAIRS.width,
				0.17,
				(STAIRS.end - STAIRS.start) / STAIRS.steps,
				wood,
			);
			box(
				centre,
				top - 0.027,
				z,
				STAIRS.width + 0.015,
				0.045,
				(STAIRS.end - STAIRS.start) / STAIRS.steps + 0.02,
				trim,
			);
		}
		const aZ = flight === 0 ? STAIRS.start : STAIRS.end,
			bZ = flight === 0 ? STAIRS.end : STAIRS.start;
		for (const side of [-1, 1]) {
			const x = centre + side * 0.87;
			rod(
				new T.Vector3(x, bottom + 1.08, aZ),
				new T.Vector3(x, bottom + STAIRS.rise + 1.08, bZ),
				0.047,
				wood,
			);
			rod(
				new T.Vector3(x, bottom - 0.04, aZ),
				new T.Vector3(x, bottom + STAIRS.rise - 0.04, bZ),
				0.085,
				trim,
			);
			for (let i = 0; i <= 8; i++) {
				const t = i / 8,
					y = bottom + t * STAIRS.rise;
				rod(
					new T.Vector3(x, y, aZ + (bZ - aZ) * t),
					new T.Vector3(x, y + 1.08, aZ + (bZ - aZ) * t),
					0.018,
					darkMetal,
				);
			}
		}
	}
	for (const f of GUARDS.filter((f) => f.base === UPPER))
		inFrame(f, () => {
			const alongX = f.width > f.depth,
				length = Math.max(f.width, f.depth);
			box(
				0,
				1.09,
				0,
				alongX ? length : 0.11,
				0.1,
				alongX ? 0.11 : length,
				wood,
			);
			for (const y of [0.125, 0.855]) {
				box(
					0,
					y,
					0,
					alongX ? length : 0.04,
					0.042,
					alongX ? 0.04 : length,
					darkMetal,
					false,
				);
			}
			const sections = Math.ceil(length / 1.6);
			for (let i = 0; i <= sections * 6; i++) {
				const p = -length / 2 + (length * i) / (sections * 6);
				const x = alongX ? p : 0;
				const z = alongX ? 0 : p;
				if (i % 6 === 0) {
					box(x, 0.535, z, 0.103, 1.07, 0.103, wood, false);
					for (const y of [0.13, 0.955])
						box(x, y, z, 0.131, 0.081, 0.131, bronze, false);
				} else {
					instance(cylinder, brass, x, 0.49, z, [0.024, 0.088, 0.024]);
				}
				rod(
					new T.Vector3(alongX ? p : 0, 0, alongX ? 0 : p),
					new T.Vector3(alongX ? p : 0, 1.04, alongX ? 0 : p),
					0.013,
					darkMetal,
				);
			}
		});
	// Bracket-mounted opal bowls. Keep the light origin below the shade for shadows.
	function pendant(
		x: number,
		y: number,
		z: number,
		ceiling: number,
		scale: number,
	) {
		const crown = y + 0.52 * scale;
		rod(
			new T.Vector3(x, crown, z),
			new T.Vector3(x, ceiling, z),
			0.024,
			bronze,
		);
		instance(cylinder, bronze, x, ceiling - 0.04, z, [0.22, 0.1, 0.22]);
		instance(cylinder, brass, x, crown, z, [0.105, 0.075, 0.105]);
		instance(
			sphere,
			bulb,
			x,
			y + 0.04 * scale,
			z,
			[0.42 * scale, 0.206 * scale, 0.42 * scale],
			undefined,
			false,
			false,
		);
		instance(cylinder, bronze, x, y + 0.106 * scale, z, [
			0.437 * scale,
			0.068 * scale,
			0.437 * scale,
		]);
		instance(cylinder, brass, x, y + 0.084 * scale, z, [
			0.443 * scale,
			0.018 * scale,
			0.443 * scale,
		]);
		ball(x, y - 0.161 * scale, z, 0.055 * scale, bronze);
		for (let i = 0; i < 4; i++) {
			const angle = (i * Math.PI) / 2;
			rod(
				new T.Vector3(x, crown, z),
				new T.Vector3(
					x + 0.412 * scale * Math.cos(angle),
					y + 0.13 * scale,
					z + 0.412 * scale * Math.sin(angle),
				),
				0.012,
				brass,
			);
		}
	}
	for (const z of [-8, -2.5, 3, 8.5]) {
		pendant(0, z === 8.5 ? 6.72 : 5.12, z, 7.46, 1.22);
		pendant(-4.3, 4.18, z, 7.46, 1.05);
	}
	for (const room of ROOMS)
		pendant(
			room.x,
			(room.base || 0) + 2.99,
			room.z,
			room.base ? 7.8 : 4.2,
			0.79,
		);
	for (const z of [17, 23, 29, 32]) {
		pendant(0, 3.15, z, 4.24, 0.64);
		pendant(0, 7.02, z, 7.8, 0.59);
	}
	box(0, 7.89, 37.45, 4.78, 0.18, 8, plaster, false);
	pendant(0, 6.83, 37.5, 7.8, 0.73);
	pendant(0, 6.98, 12.5, 8, 0.71);
	for (const [key, b] of batches) {
		const mesh = new T.InstancedMesh(b.geometry, b.material, b.matrices.length);
		mesh.name = `solid-batch:${key}`;
		b.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
		mesh.instanceMatrix.needsUpdate = true;
		mesh.castShadow = b.shadow && !b.detail;
		mesh.receiveShadow = b.shadow;
		mesh.computeBoundingSphere();
		root.add(mesh);
		if (b.detail) microDetails.push(mesh);
		if (b.geometry === bookSpineGeometry) bookSpineMeshes.push(mesh);
	}
	// Localised illumination: one daylight shadow, at most two night shadow lights.
	const ambient = new T.HemisphereLight(0xdbe4dd, 0x64523c, 1.4);
	root.add(ambient);
	const sun = new T.DirectionalLight(0xffeed4, 3.1);
	sun.position.set(-18, 13, -8);
	sun.target.position.set(-1, 0, 5);
	sun.castShadow = true;
	const shadowSize = mobile ? 1024 : 2048;
	sun.shadow.mapSize.set(shadowSize, shadowSize);
	sun.shadow.camera.left = -20;
	sun.shadow.camera.right = 20;
	sun.shadow.camera.top = 29;
	sun.shadow.camera.bottom = -24;
	sun.shadow.camera.near = 0.5;
	sun.shadow.camera.far = 65;
	sun.shadow.normalBias = 0.028;
	sun.shadow.bias = -0.00018;
	sun.shadow.radius = 3;
	root.add(sun, sun.target);
	const fills: T.PointLight[] = [];
	for (const [x, y, z] of [
		[-4.3, 6, 0],
		[5.8, 6, 8],
		[0, 3.6, 21],
		[0, 6.9, 33],
		[-5.8, 3.5, 29.5],
		[5.8, 3.5, 29.5],
	]) {
		const light = new T.PointLight(0xffdfa8, 8, 15, 2);
		light.position.set(x, y, z);
		root.add(light);
		fills.push(light);
	}
	const nightPositions = [
		...lampPoints,
		...ROOMS.map((r) => new T.Vector3(r.x, (r.base || 0) + 2.81, r.z)),
		new T.Vector3(0, 6.65, 37.5),
		new T.Vector3(0, 6.8, 12.5),
	];

	const nightLights = Array.from({ length: 2 }, () => {
		const light = new T.SpotLight(0xffd69c, 32, 15, 1.15, 0.72, 2);
		light.castShadow = true;
		light.shadow.mapSize.set(shadowSize, shadowSize);
		light.shadow.camera.near = 0.08;
		light.shadow.camera.far = 18;
		light.shadow.normalBias = 0.018;
		light.shadow.bias = -0.0001;
		root.add(light, light.target);
		return light;
	});
	let lighting: "day" | "night" = "day",
		nightKey = "",
		lastDetail = true;
	function setLighting(next: "day" | "night") {
		lighting = next;
		nightKey = "";
		sun.visible = next === "day";
		ambient.intensity = next === "day" ? 1.5 : 0.48;
		ambient.color.set(next === "day" ? 0xcddfdf : 0x859bb5);
		ambient.groundColor.set(next === "day" ? 0x75644c : 0x514337);
		for (const fill of fills) fill.intensity = next === "day" ? 6 : 12;
		for (const light of nightLights) light.visible = next === "night";
		sky.emissive.set(next === "day" ? 0xfff8e8 : 0x425877);
		sky.emissiveIntensity = next === "day" ? 1.65 : 0.34;
		enamel.emissiveIntensity = next === "day" ? 0.45 : 1.35;
		bulb.emissiveIntensity = next === "day" ? 1.05 : 2.45;
	}
	setLighting("day");
	return {
		root,
		setLighting,
		resize(_w, _h, coarse) {
			for (const detail of microDetails) detail.visible = !coarse;
			for (const spine of bookSpineMeshes)
				spine.geometry = coarse ? cube : bookSpineGeometry;
			lastDetail = !coarse;
			for (const light of [sun, ...nightLights]) {
				const size = coarse ? 1024 : 2048;
				if (light.shadow.mapSize.x !== size) {
					light.shadow.map?.dispose();
					light.shadow.map = null;
					light.shadow.mapPass?.dispose();
					light.shadow.mapPass = null;
					light.shadow.mapSize.set(size, size);
					light.shadow.needsUpdate = true;
				}
			}
		},
		update(position) {
			// Micro geometry is hidden beyond its bounding sphere; no per-book draw calls.
			if (lastDetail)
				for (const mesh of microDetails)
					mesh.visible =
						position.distanceTo(
							mesh.boundingSphere?.center || new T.Vector3(),
						) <
						24 + (mesh.boundingSphere?.radius || 0);
			if (lighting !== "night") return false;
			const indices = nightPositions
				.map((p, i) => ({
					i,
					distance:
						p.distanceToSquared(position) +
						(Math.abs(p.y - position.y) > 2.8 ? 200 : 0),
				}))
				.sort((a, b) => a.distance - b.distance)
				.slice(0, 2)
				.map((x) => x.i);
			const key = indices.join(":");
			if (key === nightKey) return false;
			nightKey = key;
			indices.forEach((index, i) => {
				nightLights[i].position.copy(nightPositions[index]);
				nightLights[i].target.position.copy(nightPositions[index]).y -= 2;
				nightLights[i].intensity = index < lampPoints.length ? 4.8 : 48;
			});
			return true;
		},
		dispose() {
			root.traverse((o) => {
				if (o instanceof T.InstancedMesh) o.dispose();
				if (o instanceof T.Light && "shadow" in o)
					(o as T.PointLight | T.DirectionalLight).shadow?.dispose();
			});
			for (const g of geometry) g.dispose();
			for (const m of materials) m.dispose();
			horizon?.dispose();
			weave?.dispose();
			textures.dispose();
			root.clear();
		},
	};
}
