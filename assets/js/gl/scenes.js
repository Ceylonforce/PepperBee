/**
 * Les quatre scènes 3D de la page. Chacune expose :
 *   { scene, camera, update(dt, t, w, h), pointer?(x, y, w, h) }
 * Les valeurs de scroll arrivent par l'objet partagé `state` (écrit par GSAP).
 */
import * as THREE from 'three';
import * as F from 'pepperbee/gl/food';
import * as D from 'pepperbee/gl/dishes';
import { clamp, lerp, range, rng } from 'pepperbee/gl/noise';

const easeOutBack = (t, s = 1.7) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOutBounce = (x) => {
	const n1 = 7.5625;
	const d1 = 2.75;
	if (x < 1 / d1) return n1 * x * x;
	if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
	if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
	return n1 * (x -= 2.625 / d1) * x + 0.984375;
};

function lights(scene, env, { key = '#FFE0B5', keyI = 2.6, rim = '#FFF6EA', rimI = 2.2, bounce = '#9E3204', envI = 0.6, shadow = 0, mapSize = 1024, keyPos = [3.5, 6, 5] } = {}) {
	scene.environment = env;
	scene.environmentIntensity = envI;
	const k = new THREE.DirectionalLight(key, keyI);
	k.position.set(...keyPos);
	k.userData.dir = keyPos;
	// Ombre portée douce, cadrée serré autour du plat (une seule carte, lumière principale).
	if (shadow) {
		k.castShadow = true;
		const c = k.shadow.camera;
		c.left = c.bottom = -shadow;
		c.right = c.top = shadow;
		c.near = 2;
		c.far = 20;
		k.shadow.mapSize.set(mapSize, mapSize);
		k.shadow.bias = -0.0004;
		k.shadow.normalBias = 0.018;
		k.shadow.radius = 3;
		scene.add(k.target);
	}
	const r = new THREE.DirectionalLight(rim, rimI);
	r.position.set(-5, 3.5, -4);
	const f = new THREE.HemisphereLight('#FFF2E0', bounce, 0.55);
	const front = new THREE.DirectionalLight('#FFE9D2', 0.7);
	front.position.set(0, 1.5, 8);
	scene.add(k, r, f, front);
	return k;
}

/** Tous les maillages projettent et reçoivent l'ombre, sauf les ombres de contact et effets. */
function shadows(root, on = true) {
	root.traverse((o) => {
		if (!o.isMesh) return;
		const fx = o.material.isMeshBasicMaterial;
		o.castShadow = on && !fx;
		o.receiveShadow = on && !fx;
	});
}

/** Place la lumière principale (direction fixe) au-dessus du point visé. */
function aim(k, x, y, z) {
	k.target.position.set(x, y, z);
	const [dx, dy, dz] = k.userData.dir;
	k.position.set(x + dx, y + dy, z + dz);
}

/** Décale le cadrage horizontalement (fraction de largeur, + = objet vers la droite). */
function frame(camera, w, h, shift = 0, lift = 0) {
	camera.aspect = w / h;
	if (shift || lift) {
		const fw = w * (1 + 2 * Math.abs(shift));
		const fh = h * (1 + 2 * Math.abs(lift));
		camera.setViewOffset(fw, fh, shift > 0 ? 0 : fw - w, lift > 0 ? fh - h : 0, w, h);
	} else {
		camera.clearViewOffset();
	}
	camera.updateProjectionMatrix();
}

/* ===========================================================================
   HERO — bol garni 3D (GLB) + ingrédients en orbite
   ======================================================================== */
export function hero(kit, state) {
	const { mats } = kit;
	const scene = new THREE.Scene();
	const key = lights(scene, kit.env, { keyI: 3, envI: 0.75, keyPos: [4.6, 6.2, 2.8], shadow: 2.6, mapSize: kit.mobile ? 768 : 1024 });
	const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);

	const spin = new THREE.Group();
	const bowl = kit.heroModel.clone(true);
	const bowlBox = new THREE.Box3().setFromObject(bowl);
	const bowlSize = new THREE.Vector3();
	const bowlCenter = new THREE.Vector3();
	bowlBox.getSize(bowlSize);
	bowlBox.getCenter(bowlCenter);
	const maxDim = Math.max(bowlSize.x, bowlSize.y, bowlSize.z) || 1;
	const fit = 2.75 / maxDim;
	bowl.position.sub(bowlCenter);
	const holder = new THREE.Group();
	holder.add(bowl);
	holder.scale.setScalar(fit);
	holder.position.y = -0.15;
	spin.add(holder);
	scene.add(spin);

	const shadow = F.contactShadow(mats, 3.2, 2.6);
	shadow.position.y = -1.35;
	scene.add(shadow);

	const r = rng(77);
	const box = new THREE.Box3();
	const sphere = new THREE.Sphere();
	const orbit = D.floatingIngredients(mats).map((m, i, all) => {
		const g = new THREE.Group();
		g.add(m);
		scene.add(g);
		box.setFromObject(m).getBoundingSphere(sphere);
		const a = (i / all.length) * Math.PI * 2 + r() * 0.3;
		return {
			g,
			a,
			rad: 2.7 + r() * 1.3,
			y: -1.3 + r() * 3,
			sp: (0.08 + r() * 0.1) * (r() < 0.5 ? -1 : 1),
			ph: r() * 6,
			rot: new THREE.Vector3((r() - 0.5) * 1.6, (r() - 0.5) * 1.6, (r() - 0.5) * 1.6),
			s: 0.9 + r() * 0.5,
			r0: sphere.radius * 0.82,
			off: new THREE.Vector3(),
			vel: new THREE.Vector3(),
			pos: new THREE.Vector3(),
			cr: 0,
		};
	}).map((o) => {
		o.rot0 = o.rot.clone();
		return o;
	});
	shadows(scene);

	// Collisions : les ingrédients se repoussent entre eux, rebondissent sur le bol
	// central, et la souris peut les bousculer.
	const tmp = new THREE.Vector3();
	const ray = new THREE.Raycaster();
	const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
	const mouse = new THREE.Vector3(99, 99, 0);
	const ndc = new THREE.Vector2();
	const solids = [
		{ c: new THREE.Vector3(), r: 0 },
	];
	const push = (o, nx, ny, nz, depth, strength) => {
		o.off.x += nx * depth;
		o.off.y += ny * depth;
		o.off.z += nz * depth;
		o.vel.x += nx * depth * strength;
		o.vel.y += ny * depth * strength;
		o.vel.z += nz * depth * strength;
		o.rot.x += (Math.random() - 0.5) * depth * 8;
		o.rot.z += (Math.random() - 0.5) * depth * 8;
	};

	const sm = { x: 0, y: 0 };
	return {
		scene,
		camera,
		update(dt, t, w, h) {
			const s = state.hero;
			const asp = w / h;
			const portrait = asp < 0.85;
			sm.x += (s.mx - sm.x) * Math.min(1, dt * 3);
			sm.y += (s.my - sm.y) * Math.min(1, dt * 3);
			const enter = easeOutBack(clamp(s.enter), 1.4);
			const exit = s.p;

			camera.position.set(sm.x * 0.6, 0.5 - sm.y * 0.3, portrait ? 14.2 : 10);
			// Portrait : le bol reste centré entre le logo du haut et la tagline du bas.
			camera.lookAt(0, portrait ? 0.48 : 0.25, 0);
			frame(camera, w, h, 0, 0);

			const base = portrait ? 0.72 : 1.05;
			spin.scale.setScalar(Math.max(0.001, base * enter * (1 + exit * 0.5)));
			spin.rotation.y = t * 0.42 + sm.x * 0.7 + (1 - enter) * 4 + exit * 2.4;
			spin.rotation.x = 0.22 + sm.y * 0.16 - exit * 0.4;
			spin.rotation.z = Math.sin(t * 0.7) * 0.05;
			spin.position.y = Math.sin(t * 1.25) * 0.09 + exit * 3.2;
			aim(key, 0, spin.position.y + 0.4, 0);

			shadow.material.opacity = clamp(enter) * (1 - exit) * (0.8 - Math.sin(t * 1.25) * 0.15);
			shadow.scale.setScalar(base * (1 + Math.sin(t * 1.25) * 0.05));

			// Obstacle : corps du bol central.
			const ps = spin.scale.x;
			solids[0].c.set(0, spin.position.y - 0.1 * ps, 0);
			solids[0].r = 1.45 * ps;

			// Souris → point sur le plan z = 0.
			ndc.set(s.mx, -s.my);
			ray.setFromCamera(ndc, camera);
			if (!ray.ray.intersectPlane(plane, mouse)) mouse.set(99, 99, 0);

			const k = clamp(enter * 1.2 - 0.1);
			const scl = portrait ? 0.8 : 1;
			const damp = Math.exp(-dt * 3.2);
			const home = Math.exp(-dt * 0.9);
			for (const o of orbit) {
				const a = o.a + t * o.sp;
				const rad = o.rad * (portrait ? 0.62 : 1) * (0.4 + 0.6 * k) * (1 + exit * 1.6);
				o.vel.multiplyScalar(damp);
				o.off.addScaledVector(o.vel, dt).multiplyScalar(home);
				o.pos.set(Math.cos(a) * rad, (o.y + Math.sin(t * 0.9 + o.ph) * 0.18) * (portrait ? 1.35 : 1) + exit * 2, Math.sin(a) * rad * 0.55 - 0.4).add(o.off);
				o.cr = o.r0 * o.s * k * scl;
			}
			if (k > 0.2 && exit < 0.6) {
				for (let pass = 0; pass < 2; pass++) {
					for (let i = 0; i < orbit.length; i++) {
						const A = orbit[i];
						for (let j = i + 1; j < orbit.length; j++) {
							const B = orbit[j];
							tmp.subVectors(A.pos, B.pos);
							const d = tmp.length();
							const min = A.cr + B.cr;
							if (d < min && d > 1e-4) {
								tmp.divideScalar(d);
								const depth = (min - d) * 0.5;
								push(A, tmp.x, tmp.y, tmp.z, depth, 7);
								push(B, -tmp.x, -tmp.y, -tmp.z, depth, 7);
								A.pos.addScaledVector(tmp, depth);
								B.pos.addScaledVector(tmp, -depth);
							}
						}
						for (const so of solids) {
							tmp.subVectors(A.pos, so.c);
							const d = tmp.length();
							const min = A.cr + so.r;
							if (d < min && d > 1e-4) {
								tmp.divideScalar(d);
								push(A, tmp.x, tmp.y, tmp.z, min - d, 9);
								A.pos.addScaledVector(tmp, min - d);
							}
						}
						if (pass === 0) {
							tmp.subVectors(A.pos, mouse);
							tmp.z = 0;
							const d = tmp.length();
							const min = A.cr + 0.55;
							if (d < min && d > 1e-4) {
								tmp.divideScalar(d);
								push(A, tmp.x, tmp.y, 0, (min - d) * 0.6, 14);
							}
						}
					}
				}
			}
			for (const o of orbit) {
				o.g.position.copy(o.pos);
				o.g.rotation.x += o.rot.x * dt;
				o.g.rotation.y += o.rot.y * dt;
				o.g.rotation.z += o.rot.z * dt;
				o.rot.lerp(o.rot0, 1 - Math.exp(-dt * 0.6));
				o.g.scale.setScalar(Math.max(0.001, o.s * k * scl));
			}
		},
	};
}

/* ===========================================================================
   BUILD — le pincho s'assemble couche par couche, puis la cazuela se remplit
   ======================================================================== */
export function build(kit, state) {
	const { mats } = kit;
	const scene = new THREE.Scene();
	const key = lights(scene, kit.env, { bounce: '#6E260A', keyI: 3.2, envI: 0.55, keyPos: [4.6, 6.2, 2.8], shadow: 2.7, mapSize: kit.mobile ? 768 : 1024 });
	const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);

	const board = F.slateBoard(mats, 4.4, 1.6);
	board.position.y = -0.355; // dessus de l'ardoise = dessous de la tranche (-0.31)
	const boardShadow = F.contactShadow(mats, 5.6, 2.6);
	boardShadow.position.y = -0.405;
	scene.add(boardShadow, board);

	const turn = new THREE.Group();
	scene.add(turn);

	// Découpe du modèle burger.glb en 5 couches empilables (pain bas, salade, steak+fromage, légumes, pain haut).
	const splitBurger = (srcModel) => {
		const root = srcModel.clone(true);
		root.updateMatrixWorld(true);
		const fullBox = new THREE.Box3().setFromObject(root);
		const fullSize = new THREE.Vector3();
		const fullCenter = new THREE.Vector3();
		fullBox.getSize(fullSize);
		fullBox.getCenter(fullCenter);
		const maxDim = Math.max(fullSize.x, fullSize.y, fullSize.z) || 1;
		const fit = 2.45 / maxDim;
		const toNorm = new THREE.Matrix4()
			.makeTranslation(0, -0.31, 0)
			.multiply(new THREE.Matrix4().makeScale(fit, fit, fit))
			.multiply(new THREE.Matrix4().makeTranslation(-fullCenter.x, -fullBox.min.y, -fullCenter.z));

		const layers = {
			bottomBun: new THREE.Group(),
			lettuce: new THREE.Group(),
			patty: new THREE.Group(),
			veggies: new THREE.Group(),
			topBun: new THREE.Group(),
		};

		const splitBunByIslands = (mesh, xform) => {
			const geom = mesh.geometry;
			const pos = geom.getAttribute('position');
			const index = geom.getIndex();
			if (!pos || !index) return;
			const n = pos.count;
			const parent = new Int32Array(n);
			for (let i = 0; i < n; i++) parent[i] = i;
			const find = (x) => {
				while (parent[x] !== x) {
					parent[x] = parent[parent[x]];
					x = parent[x];
				}
				return x;
			};
			const union = (a, b) => {
				const ra = find(a);
				const rb = find(b);
				if (ra !== rb) parent[ra] = rb;
			};
			const arr = index.array;
			for (let i = 0; i < arr.length; i += 3) {
				union(arr[i], arr[i + 1]);
				union(arr[i + 1], arr[i + 2]);
			}
			const minZ = new Map();
			for (let i = 0; i < n; i++) {
				const r = find(i);
				const z = pos.getZ(i);
				const cur = minZ.get(r);
				if (cur === undefined || z < cur) minZ.set(r, z);
			}
			const buckets = { bottomBun: [], patty: [], topBun: [] };
			for (let i = 0; i < arr.length; i += 3) {
				const z = minZ.get(find(arr[i]));
				const key = z < 0.2 ? 'bottomBun' : z < 1.25 ? 'patty' : 'topBun';
				buckets[key].push(arr[i], arr[i + 1], arr[i + 2]);
			}
			for (const [key, tris] of Object.entries(buckets)) {
				if (!tris.length) continue;
				const g = geom.clone();
				g.setIndex(tris);
				g.applyMatrix4(xform);
				g.computeBoundingBox();
				g.computeBoundingSphere();
				const part = new THREE.Mesh(g, mesh.material);
				layers[key].add(part);
			}
		};

		root.traverse((o) => {
			if (!o.isMesh) return;
			const xform = toNorm.clone().multiply(o.matrixWorld);
			const name = (o.name || '').toLowerCase();
			if (name.includes('bun')) {
				splitBunByIslands(o, xform);
			} else {
				const g = o.geometry.clone();
				g.applyMatrix4(xform);
				g.computeBoundingBox();
				g.computeBoundingSphere();
				const part = new THREE.Mesh(g, o.material);
				const target = name.includes('lettuce') || name.includes('plane') ? layers.lettuce : layers.veggies;
				target.add(part);
			}
		});

		// Recentrer chaque couche autour de son propre pivot (uniquement les sommets utilisés) pour une chute et rotation naturelles.
		const layerBox = new THREE.Box3();
		const layerCenter = new THREE.Vector3();
		const vTmp = new THREE.Vector3();
		for (const g of Object.values(layers)) {
			if (!g.children.length) continue;
			layerBox.makeEmpty();
			for (const child of g.children) {
				const pos = child.geometry.getAttribute('position');
				const idx = child.geometry.getIndex();
				if (idx) {
					const arr = idx.array;
					for (let i = 0; i < arr.length; i++) {
						vTmp.fromBufferAttribute(pos, arr[i]);
						layerBox.expandByPoint(vTmp);
					}
				} else if (pos) {
					for (let i = 0; i < pos.count; i++) {
						vTmp.fromBufferAttribute(pos, i);
						layerBox.expandByPoint(vTmp);
					}
				}
			}
			layerBox.getCenter(layerCenter);
			for (const child of g.children) {
				child.geometry.translate(-layerCenter.x, -layerCenter.y, -layerCenter.z);
			}
			g.position.copy(layerCenter);
		}
		return layers;
	};

	const parts = splitBurger(kit.heroModel);
	const order = [
		[parts.bottomBun, 0.02, 0.15],
		[parts.lettuce, 0.14, 0.28],
		[parts.patty, 0.3, 0.44],
		[parts.veggies, 0.45, 0.57],
		[parts.topBun, 0.57, 0.66],
	];
	for (const [o] of order) {
		o.userData.rest = o.position.clone();
		o.userData.restRot = o.rotation.clone();
		turn.add(o);
	}
	const topBunBox = new THREE.Box3().setFromObject(parts.topBun);
	const topBunSize = new THREE.Vector3();
	topBunBox.getSize(topBunSize);
	const burstRx = topBunSize.x * 0.5 + 0.22;
	const burstRy = topBunSize.y * 0.5 + 0.26;
	const burst = F.sparks(mats, 9, { arcStart: -0.04 * Math.PI, arcEnd: 1.04 * Math.PI });
	burst.position.set(
		parts.topBun.userData.rest.x,
		parts.topBun.userData.rest.y - topBunSize.y * 0.08,
		parts.topBun.userData.rest.z + 0.15
	);
	scene.add(burst);

	// Modèle 3D à droite (remplace Spaghetti Dish) — chargé en arrière-plan sans bloquer le hero.
	const cazGroup = new THREE.Group();
	cazGroup.position.set(5.2, -0.46, 0);
	const cazShadow = F.contactShadow(mats, 3.6, 3.2);
	cazShadow.position.set(5.2, -0.47, 0);
	scene.add(cazShadow, cazGroup);
	const mountBowl = (src) => {
		if (!src) return;
		const bowl = src.clone(true);
		bowl.updateMatrixWorld(true);
		const bowlBox = new THREE.Box3().setFromObject(bowl);
		const bowlSize = new THREE.Vector3();
		const bowlCenter = new THREE.Vector3();
		bowlBox.getSize(bowlSize);
		bowlBox.getCenter(bowlCenter);
		const bowlFit = 2.85 / (Math.max(bowlSize.x, bowlSize.y, bowlSize.z) || 1);
		bowl.position.set(-bowlCenter.x, -bowlBox.min.y, -bowlCenter.z);
		const bowlHolder = new THREE.Group();
		bowlHolder.add(bowl);
		bowlHolder.scale.setScalar(bowlFit);
		shadows(bowlHolder);
		cazGroup.add(bowlHolder);
	};
	if (kit.bowlModel) mountBowl(kit.bowlModel);
	else kit.bowlModelPromise?.then(mountBowl);

	// Miettes tombées de la tranche sur l'ardoise (apparaissent à l'impact).
	const bits = F.crumbs(mats, kit.mobile ? 22 : 34);
	bits.position.y = -0.31;
	scene.add(bits);
	shadows(scene);

	// Chute avec rebonds : la rotation est terminée avant le premier contact
	// (t ≈ 0.36 avec easeOutBounce), sinon la tranche penchée traverse l'ardoise.
	const drop = (o, t, height = 4.5) => {
		o.visible = t > 0;
		const e = easeOutBounce(clamp(t));
		o.position.copy(o.userData.rest);
		o.position.y += (1 - e) * height;
		const k = 1 - easeOutCubic(clamp(t / 0.34));
		o.rotation.set(o.userData.restRot.x + k * 1.8, o.userData.restRot.y + k * 2.4, o.userData.restRot.z + k * 0.8);
	};

	return {
		scene,
		camera,
		update(dt, t, w, h) {
			const P = state.build.p;
			const portrait = w / h < 0.85;

			drop(parts.bottomBun, range(P, 0.02, 0.15), 5);
			bits.visible = range(P, 0.02, 0.15) > 0.36;
			drop(parts.lettuce, range(P, 0.14, 0.28), 4.2);
			drop(parts.patty, range(P, 0.3, 0.44), 4);
			drop(parts.veggies, range(P, 0.45, 0.57), 3.6);
			drop(parts.topBun, range(P, 0.57, 0.66), 4.4);
			burst.userData.play(range(P, 0.64, 0.73), burstRx, burstRy);

			// Vitrine : le pincho tourne.
			const show = range(P, 0.66, 0.84);
			turn.rotation.y = easeInOut(show) * Math.PI * 2 + Math.sin(t * 0.6) * 0.06;

			// Apparition et rotation du modèle 3D à droite.
			const cazIn = range(P, 0.81, 0.94);
			cazGroup.visible = cazIn > 0;
			cazGroup.scale.setScalar(Math.max(0.001, easeOutBack(clamp(cazIn), 1.25)));
			cazGroup.position.y = -0.46 + (1 - easeOutBounce(clamp(cazIn))) * 2.2;
			cazGroup.rotation.y = easeInOut(range(P, 0.84, 1)) * Math.PI * 1.4 + Math.sin(t * 0.65) * 0.08;
			cazShadow.visible = cazIn > 0;
			cazShadow.material.opacity = clamp(cazIn) * 0.85;

			// Caméra : plongée douce sur le pincho, puis travelling vers la cazuela.
			const pan = easeInOut(range(P, 0.8, 0.9));
			const zoom = easeInOut(range(P, 0.62, 0.72)) * (1 - pan);
			const cx = lerp(0, 5.2, pan);
			// Portrait : on recule nettement pour que la tranche tienne dans l'écran.
			const dist = (portrait ? 15.2 : 8.2) - zoom * (portrait ? 1.8 : 1.4) + pan * 0.4;
			camera.position.set(cx + Math.sin(t * 0.3) * 0.15, 2.4 - zoom * 0.6, dist);
			camera.lookAt(cx, portrait ? 0.42 : 0.55, 0);
			frame(camera, w, h, portrait ? 0 : 0.15, 0);
			aim(key, cx, 0.4, 0);
		},
	};
}

/* ===========================================================================
   DRINKS — chope de bière et verre de vin qui trinquent
   ======================================================================== */
export function drinks(kit, state) {
	const { mats } = kit;
	const scene = new THREE.Scene();
	lights(scene, kit.env, { keyI: 2.4, rimI: 3 });
	const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
	const beer = F.beerMug(mats);
	const wine = F.wineGlass(mats);
	const bg = new THREE.Group();
	const wg = new THREE.Group();
	bg.add(beer.group);
	wg.add(wine.group);
	beer.group.position.y = -0.9;
	wine.group.position.y = -0.9;
	scene.add(bg, wg);
	const burst = F.sparks(mats, 9);
	scene.add(burst);
	let clinkAt = -10;
	let was = false;

	return {
		scene,
		camera,
		update(dt, t, w, h) {
			const P = state.drinks.p;
			const portrait = w / h < 0.85;
			const a = easeInOut(range(P, 0.05, 0.6));
			const touching = a > 0.995;
			if (touching && !was) clinkAt = t;
			was = touching;
			const since = t - clinkAt;
			const recoil = since < 1.2 ? Math.sin(since * 9) * Math.exp(-since * 4) * 0.12 : 0;

			bg.position.set(lerp(-4.2, -0.66, a) - recoil, Math.sin(t * 1.1) * 0.05, 0);
			wg.position.set(lerp(4.2, 0.68, a) + recoil, Math.sin(t * 1.1 + 1) * 0.05 + 0.02, 0.1);
			bg.rotation.z = lerp(0.25, -0.2, a) + Math.sin(t * 0.8) * 0.02;
			wg.rotation.z = lerp(-0.25, 0.24, a) + Math.sin(t * 0.8 + 2) * 0.02;
			bg.rotation.y = 0.5 + Math.sin(t * 0.4) * 0.1;
			wg.rotation.y = -0.3;
			beer.update(t);
			wine.settle();

			burst.position.set(0.02, 1.0, 0.4);
			burst.userData.play(clamp(since / 0.6), 0.9);

			camera.position.set(0, 0.7, portrait ? 10 : 8.2);
			camera.lookAt(0, 0.35, 0);
			frame(camera, w, h);
		},
	};
}

/* ===========================================================================
   RAIN — pluie de gourmandises qui s'empilent (et qu'on peut bousculer)
   ======================================================================== */
export function rain(kit, state) {
	const { mats } = kit;
	const scene = new THREE.Scene();
	lights(scene, kit.env);
	const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
	camera.position.set(0, 0, 16);
	camera.lookAt(0, 0, 0);

	const mobile = matchMedia('(max-width: 760px)').matches;
	const N = mobile ? 7 : 18;
	// Mobile : deux calques (derrière / devant ¡VAAAAMOS!), lumières sur les deux.
	const split = mobile;
	scene.traverse((o) => o.isLight && o.layers.enableAll());
	const makers = [
		() => D.pinchoSuisse(mats, { seed: 61 }).group,
		() => D.pinchoPoulet(mats, { seed: 62 }).group,
		() => D.pinchoChalutier(mats, { seed: 63 }).group,
		() => D.pinchoPecheur(mats, { seed: 64, lite: true }).group,
	];
	let protos = makers.map((m) => m());
	// Les modèles restent dans la scène, hors champ : leurs shaders sont compilés au préchauffage.
	protos.forEach((p, i) => {
		p.position.set(i * 3, -200, 0);
		scene.add(p);
	});
	const r = rng(5);
	const bodies = [];
	const RAD = mobile ? 0.66 : 0.7;
	let halfW = 4;
	let halfH = 4;
	let spawnClock = 0;
	const ptr = { x: 99, y: 99, vx: 0, vy: 0, active: false };
	const tilt = { gx: 0, gy: -20 };
	let shakeCooldown = 0;
	let lastAcc = { x: 0, y: 0, z: 0, init: false };

	const onOrientation = (e) => {
		if (e.gamma == null && e.beta == null) return;
		const angle = screen.orientation?.angle ?? window.orientation ?? 0;
		const g = e.gamma || 0;
		const b = e.beta || 0;
		let tx = g;
		let ty = b;
		if (angle === 90) { tx = b; ty = -g; }
		else if (angle === -90 || angle === 270) { tx = -b; ty = g; }
		else if (angle === 180) { tx = -g; ty = -b; }

		tilt.gx = Math.abs(tx) < 3 ? 0 : Math.sin(THREE.MathUtils.degToRad(clamp(tx, -75, 75))) * 26;
		const sinB = Math.sin(THREE.MathUtils.degToRad(clamp(ty, -90, 90)));
		tilt.gy = ty < -8 ? -sinB * 18 : -clamp(0.45 + Math.abs(sinB) * 0.55, 0.45, 1) * 20;
	};

	const onMotion = (e) => {
		if (!state.rain.active || !bodies.length) return;
		let ax = 0;
		let ay = 0;
		let az = 0;
		const acc = e.acceleration;
		if (acc && acc.x !== null) {
			ax = acc.x || 0;
			ay = acc.y || 0;
			az = acc.z || 0;
		} else if (e.accelerationIncludingGravity && e.accelerationIncludingGravity.x !== null) {
			const g = e.accelerationIncludingGravity;
			if (!lastAcc.init) {
				lastAcc = { x: g.x || 0, y: g.y || 0, z: g.z || 0, init: true };
				return;
			}
			ax = (g.x || 0) - lastAcc.x;
			ay = (g.y || 0) - lastAcc.y;
			az = (g.z || 0) - lastAcc.z;
			lastAcc.x = lastAcc.x * 0.8 + (g.x || 0) * 0.2;
			lastAcc.y = lastAcc.y * 0.8 + (g.y || 0) * 0.2;
			lastAcc.z = lastAcc.z * 0.8 + (g.z || 0) * 0.2;
		}
		const mag = Math.hypot(ax, ay, az);
		if (mag > 7 && shakeCooldown <= 0) {
			shakeCooldown = 0.14;
			const str = clamp((mag - 6) / 14, 0.35, 1.4);
			for (const b of bodies) {
				b.v.x += clamp(ax * 0.45, -7, 7) + (Math.random() - 0.5) * 6 * str;
				b.v.y += (5.5 + Math.random() * 5.5) * str;
				b.w.x += (Math.random() - 0.5) * 4 * str;
				b.w.y += (Math.random() - 0.5) * 5 * str;
				b.w.z += (Math.random() - 0.5) * 8 * str;
			}
		}
	};

	const orientationApi = globalThis.DeviceOrientationEvent;
	const motionApi = globalThis.DeviceMotionEvent;
	const supportsOrientation = typeof orientationApi === 'function' || 'ondeviceorientation' in window;
	const supportsMotion = typeof motionApi === 'function' || 'ondevicemotion' in window;
	const orientationNeedsPermission = typeof orientationApi?.requestPermission === 'function';
	const motionNeedsPermission = typeof motionApi?.requestPermission === 'function';
	let orientationBound = false;
	let motionBound = false;
	let permissionRequestPending = false;
	const hintEl = document.querySelector('[data-rain-hint]');
	const setSensorHint = (message) => {
		if (mobile && hintEl) hintEl.textContent = message;
	};
	const attachSensors = ({ orientation = false, motion = false } = {}) => {
		if (orientation && supportsOrientation && !orientationBound) {
			window.addEventListener('deviceorientation', onOrientation, { passive: true });
			orientationBound = true;
		}
		if (motion && supportsMotion && !motionBound) {
			window.addEventListener('devicemotion', onMotion, { passive: true });
			motionBound = true;
		}
		if (orientationBound && motionBound) setSensorHint('Psst… tilt, shake, or tap the snacks.');
		else if (orientationBound) setSensorHint('Psst… tilt or tap the snacks.');
		else if (motionBound) setSensorHint('Psst… shake or tap the snacks.');
	};
	const permissionRequests = [];
	if (orientationNeedsPermission) permissionRequests.push({ name: 'orientation', api: orientationApi });
	if (motionNeedsPermission) permissionRequests.push({ name: 'motion', api: motionApi });
	if (!window.isSecureContext) {
		console.warn('[PepperBee] Motion/orientation sensors require HTTPS (secure context) on mobile.');
		setSensorHint('Psst… tilt needs HTTPS; tap the snacks instead.');
	} else if (!supportsOrientation && !supportsMotion) {
		console.info('[PepperBee] Device motion is unavailable in this browser.');
		setSensorHint('Psst… tilt is unavailable here; tap the snacks instead.');
	} else if (permissionRequests.length) {
		attachSensors({
			orientation: supportsOrientation && !orientationNeedsPermission,
			motion: supportsMotion && !motionNeedsPermission,
		});
		setSensorHint('Psst… tap anywhere to enable tilt & shake.');
		const requestOnGesture = async () => {
			if (permissionRequestPending) return;
			permissionRequestPending = true;
			const results = await Promise.allSettled(permissionRequests.map(({ api }) => {
				try {
					return Promise.resolve(api.requestPermission());
				} catch (error) {
					return Promise.reject(error);
				}
			}));
			results.forEach((result, index) => {
				if (result.status === 'rejected') {
					console.warn(`[PepperBee] Device ${permissionRequests[index].name} permission request failed:`, result.reason);
				} else if (result.value !== 'granted') {
					console.info(`[PepperBee] Device ${permissionRequests[index].name} permission was not granted.`);
				}
			});
			let resultIndex = 0;
			const orientationResult = orientationNeedsPermission ? results[resultIndex++] : null;
			const motionResult = motionNeedsPermission ? results[resultIndex] : null;
			const orientationGranted = supportsOrientation &&
				(!orientationNeedsPermission || (orientationResult?.status === 'fulfilled' && orientationResult.value === 'granted'));
			const motionGranted = supportsMotion &&
				(!motionNeedsPermission || (motionResult?.status === 'fulfilled' && motionResult.value === 'granted'));
			attachSensors({ orientation: orientationGranted, motion: motionGranted });
			if ((!orientationNeedsPermission || orientationGranted) && (!motionNeedsPermission || motionGranted)) {
				window.removeEventListener('click', requestOnGesture);
			} else if (orientationGranted || motionGranted) {
				setSensorHint(orientationGranted ? 'Psst… tilt is on; allow motion access for shake.' : 'Psst… shake is on; allow orientation access for tilt.');
			} else {
				const deniedSensors = [
					orientationNeedsPermission && !orientationGranted ? 'orientation' : null,
					motionNeedsPermission && !motionGranted ? 'motion' : null,
				].filter(Boolean);
				setSensorHint(`Psst… allow ${deniedSensors.join(' and ')} access in browser settings, or tap the snacks.`);
			}
			permissionRequestPending = false;
		};
		window.addEventListener('click', requestOnGesture);
	} else {
		attachSensors({ orientation: supportsOrientation, motion: supportsMotion });
	}

	// Le pool est précréé pour éviter de cloner les modèles à chaque apparition.
	const pool = Array.from({ length: N }, (_, i) => {
		const g = protos[i % protos.length].clone();
		g.scale.setScalar(mobile ? 0.6 : 0.64);
		g.position.set(0, -0.3, 0);
		const inner = new THREE.Group();
		inner.add(g);
		if (split && i % 2) inner.traverse((o) => o.layers.set(1));
		inner.visible = false;
		scene.add(inner);
		return inner;
	});
	let modelLoadStarted = false;
	const requestModelUpgrade = () => {
		if (modelLoadStarted || !kit.loadRainModels) return;
		modelLoadStarted = true;
		kit.loadRainModels().then((models) => {
			if (models.length !== 5) throw new Error(`Expected 5 replacement food models; received ${models.length}.`);
			const replacements = models.map((source) => {
				const model = source.clone(true);
				model.updateMatrixWorld(true);
				const bounds = new THREE.Box3().setFromObject(model);
				const size = bounds.getSize(new THREE.Vector3());
				const maxDimension = Math.max(size.x, size.y, size.z);
				if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
					throw new Error('A replacement food model has no measurable dimensions.');
				}
				model.position.sub(bounds.getCenter(new THREE.Vector3()));
				model.scale.setScalar(2.3 / maxDimension);
				shadows(model);
				return model;
			});
			for (const [i, inner] of pool.entries()) {
				inner.clear();
				const model = replacements[i % replacements.length].clone(true);
				model.scale.multiplyScalar(mobile ? 0.6 : 0.64);
				if (split && i % 2) model.traverse((o) => o.layers.set(1));
				inner.add(model);
				inner.visible = false;
				inner.position.set(0, -0.3, 0);
				inner.rotation.set(0, 0, 0);
			}
			protos.forEach((p) => scene.remove(p));
			protos = replacements;
			bodies.length = 0;
			spawnClock = 0;
		}).catch((e) => {
			console.warn('[PepperBee] Replacement food models unavailable; keeping the existing scene models:', e);
		});
	};
	let warming = false;

	function spawn() {
		const inner = pool[bodies.length];
		inner.rotation.set(0, r() * Math.PI * 2, (r() - 0.5) * 1.4);
		inner.visible = true;
		bodies.push({
			o: inner,
			p: new THREE.Vector3((r() - 0.5) * halfW * 1.5, halfH + 1.5 + r() * 2, (r() - 0.5) * 1.5),
			v: new THREE.Vector3((r() - 0.5) * 2, -2 - r() * 3, 0),
			w: new THREE.Vector3((r() - 0.5) * 0.8, (r() - 0.5) * 2.4, (r() - 0.5) * 6),
		});
	}

	function reset() {
		bodies.splice(0).forEach((b) => (b.o.visible = false));
		spawnClock = 0;
	}
	state.rain.reset = reset;

	return {
		scene,
		camera,
		split,
		/** Préchauffage : tous les modèles dans le champ pour envoyer leurs données au GPU. */
		warm(on) {
			warming = on;
			pool.forEach((o, i) => {
				o.visible = on;
				o.position.set(((i % 6) - 2.5) * 1.4, Math.floor(i / 6) * 1.4 - 1.5, 0);
			});
		},
		pointer(x, y, w, h, active) {
			const nx = (x / w) * 2 - 1;
			const ny = -((y / h) * 2 - 1);
			const wx = nx * halfW;
			const wy = ny * halfH;
			ptr.vx = wx - ptr.x;
			ptr.vy = wy - ptr.y;
			ptr.x = wx;
			ptr.y = wy;
			ptr.active = active;
		},
		update(dt, t, w, h) {
			dt = Math.min(dt, 1 / 30);
			if (state.rain.active) requestModelUpgrade();
			camera.aspect = w / h;
			camera.updateProjectionMatrix();
			if (warming) return;
			halfH = Math.tan(THREE.MathUtils.degToRad(15)) * 16;
			halfW = halfH * camera.aspect;

			if (state.rain.active && bodies.length < N) {
				spawnClock -= dt;
				if (spawnClock <= 0) {
					spawn();
					spawnClock = 0.11;
				}
			}

			if (shakeCooldown > 0) shakeCooldown -= dt;

			// Sol relevé : la tranche (même penchée) reste entière dans le cadre.
			const floor = -halfH + 0.82;
			for (const b of bodies) {
				b.v.x += tilt.gx * dt;
				b.v.y += tilt.gy * dt;
				if (ptr.active) {
					const dx = b.p.x - ptr.x;
					const dy = b.p.y - ptr.y;
					const d = Math.hypot(dx, dy);
					if (d < 1.6) {
						const k = (1.6 - d) / 1.6;
						b.v.x += (dx / (d || 1)) * k * 40 * dt + ptr.vx * 4;
						b.v.y += (dy / (d || 1)) * k * 40 * dt + Math.abs(ptr.vy) * 4 + k * 22 * dt;
						b.w.z += -ptr.vx * 6;
					}
				}
				b.p.addScaledVector(b.v, dt);
				if (b.p.y < floor) {
					b.p.y = floor;
					b.v.y *= -0.32;
					b.v.x *= 0.82;
					b.w.multiplyScalar(0.72);
				}
				if (b.v.y > 0 && b.p.y > halfH - RAD * 0.6) {
					b.p.y = halfH - RAD * 0.6;
					b.v.y *= -0.4;
				}
				if (Math.abs(b.p.x) > halfW - RAD * 0.6) {
					b.p.x = Math.sign(b.p.x) * (halfW - RAD * 0.6);
					b.v.x *= -0.5;
				}
				b.p.z = clamp(b.p.z, -1, 1);
			}
			for (let i = 0; i < bodies.length; i++) {
				for (let j = i + 1; j < bodies.length; j++) {
					const a = bodies[i];
					const c = bodies[j];
					const dx = c.p.x - a.p.x;
					const dy = c.p.y - a.p.y;
					const d = Math.hypot(dx, dy) || 0.001;
					const min = RAD * 2;
					if (d < min) {
						const nx = dx / d;
						const ny = dy / d;
						const push = (min - d) / 2;
						a.p.x -= nx * push; a.p.y -= ny * push;
						c.p.x += nx * push; c.p.y += ny * push;
						const rv = (c.v.x - a.v.x) * nx + (c.v.y - a.v.y) * ny;
						if (rv < 0) {
							const j2 = -(1.3 * rv) / 2;
							a.v.x -= j2 * nx; a.v.y -= j2 * ny;
							c.v.x += j2 * nx; c.v.y += j2 * ny;
							const sp = clamp(rv * 0.8, -2.5, 2.5);
							a.w.z += sp; c.w.z -= sp;
						}
					}
				}
			}
			for (const b of bodies) {
				b.o.position.copy(b.p);
				b.o.rotation.x += b.w.x * dt;
				b.o.rotation.y += b.w.y * dt;
				b.o.rotation.z += b.w.z * dt;
				// Rotation toujours amortie et plafonnée : un modèle calé sur un autre ne tourne
				// plus indéfiniment (les micro-collisions relançaient sa rotation).
				b.w.multiplyScalar(Math.exp(-dt * 0.9));
				if (b.w.lengthSq() > 81) b.w.setLength(9);
				if (Math.hypot(b.v.x, b.v.y) < 0.8) b.w.multiplyScalar(0.9);
				// Posé : il se redresse doucement (on voit la garniture).
				const low = b.p.y < floor + RAD * 2.4 && Math.abs(b.v.y) < 1.2;
				if (low) {
					const k = Math.min(1, dt * 4);
					const tz = Math.round(b.o.rotation.z / (Math.PI * 2)) * Math.PI * 2;
					const tx = Math.round(b.o.rotation.x / (Math.PI * 2)) * Math.PI * 2;
					b.o.rotation.z += (tz - b.o.rotation.z) * k;
					b.o.rotation.x += (tx - b.o.rotation.x) * k;
					b.w.x *= 0.85;
					b.w.z *= 0.85;
					b.w.y *= 0.97;
					b.v.x *= 0.96;
				}
			}
		},
	};
}
