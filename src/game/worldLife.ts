import * as THREE from 'three';
import { getEgyptTerrainHeight, getMinRoadDistance, isWaterAt } from './egyptData';
import type { BuildingCollider } from './cityBuilder';

interface PedestrianActor {
  group: THREE.Group;
  bodyPivot: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftForearm: THREE.Object3D;
  rightForearm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftShin: THREE.Object3D;
  rightShin: THREE.Object3D;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  progress: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
}

interface CamelActor {
  group: THREE.Group;
  neckGroup: THREE.Group;
  flLeg: THREE.Object3D;
  frLeg: THREE.Object3D;
  rlLeg: THREE.Object3D;
  rrLeg: THREE.Object3D;
  tail: THREE.Object3D;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  progress: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
}

export interface WorldLifeSystem {
  update: (dt: number, now: number, camX: number, camZ: number) => void;
  dispose: () => void;
}

type ColliderGrid = Map<string, BuildingCollider[]>;

function buildColliderGrid(colliders: BuildingCollider[]): ColliderGrid {
  const grid: ColliderGrid = new Map();
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    const cx0 = Math.floor((b.x - b.hw - 12) / 80);
    const cx1 = Math.floor((b.x + b.hw + 12) / 80);
    const cz0 = Math.floor((b.z - b.hd - 12) / 80);
    const cz1 = Math.floor((b.z + b.hd + 12) / 80);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = `${cx},${cz}`;
        let bucket = grid.get(key);
        if (!bucket) {
          bucket = [];
          grid.set(key, bucket);
        }
        bucket.push(b);
      }
    }
  }
  return grid;
}

function isPointClearOfColliders(x: number, z: number, grid: ColliderGrid, pad = 3.2): boolean {
  if (isWaterAt(x, z)) return false;
  if (getMinRoadDistance(x, z).dist < 4.5) return false;
  const bucket = grid.get(`${Math.floor(x / 80)},${Math.floor(z / 80)}`);
  if (!bucket) return true;
  for (let i = 0; i < bucket.length; i++) {
    const b = bucket[i];
    if (Math.abs(x - b.x) < b.hw + pad && Math.abs(z - b.z) < b.hd + pad) {
      return false;
    }
  }
  return true;
}

export function createWorldLifeSystem(
  scene: THREE.Scene,
  colliders: BuildingCollider[]
): WorldLifeSystem {
  const colliderGrid = buildColliderGrid(colliders);
  const disposables: { dispose: () => void }[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Articulated Anatomical Human Shared Geometries & Palettes
  const headGeo = trackGeo(new THREE.SphereGeometry(0.118, 12, 10));
  headGeo.scale(0.9, 1.08, 0.96);
  const neckGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.058, 0.09, 8));
  const hairCrownGeo = trackGeo(new THREE.SphereGeometry(0.123, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58));
  const hijabWrapGeo = trackGeo(new THREE.SphereGeometry(0.128, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.72));
  const hijabDrapeGeo = trackGeo(new THREE.CylinderGeometry(0.115, 0.165, 0.24, 10));
  const taqiyahGeo = trackGeo(new THREE.CylinderGeometry(0.112, 0.122, 0.065, 10));
  const sunglassesGeo = trackGeo(new THREE.BoxGeometry(0.145, 0.032, 0.04));

  const upperTorsoGeo = trackGeo(new THREE.CylinderGeometry(0.185, 0.148, 0.36, 10));
  upperTorsoGeo.scale(1.18, 1.0, 0.72);
  const pelvisGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.15, 0.18, 10));
  pelvisGeo.scale(1.14, 1.0, 0.74);
  const shoulderGeo = trackGeo(new THREE.SphereGeometry(0.062, 8, 6));
  const sleeveGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.045, 0.16, 8));
  sleeveGeo.translate(0, -0.07, 0);
  const upperArmGeo = trackGeo(new THREE.CylinderGeometry(0.044, 0.038, 0.27, 8));
  upperArmGeo.translate(0, -0.135, 0);
  const forearmGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.028, 0.25, 8));
  forearmGeo.translate(0, -0.125, 0);
  const handGeo = trackGeo(new THREE.SphereGeometry(0.033, 6, 6));
  handGeo.scale(0.85, 1.25, 0.65);

  const thighGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.056, 0.37, 8));
  thighGeo.translate(0, -0.185, 0);
  const shinGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.038, 0.36, 8));
  shinGeo.translate(0, -0.18, 0);
  const shoeGeo = trackGeo(new THREE.BoxGeometry(0.088, 0.055, 0.195));
  shoeGeo.translate(0, -0.37, 0.035);

  const galabeyaUpperGeo = trackGeo(new THREE.CylinderGeometry(0.185, 0.205, 0.44, 10));
  galabeyaUpperGeo.scale(1.12, 1.0, 0.76);
  const galabeyaSkirtGeo = trackGeo(new THREE.CylinderGeometry(0.19, 0.275, 0.68, 12));
  galabeyaSkirtGeo.scale(1.06, 1.0, 0.82);
  const bagGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.24, 0.22));

  const skinMats = [0xd6a37c, 0xb8815b, 0x8f5d3e, 0xe2b793, 0xc9926b].map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.68 }))
  );
  const shirtMats = [
    0x27456d,
    0x8b2f2f,
    0xe7e5df,
    0x265c57,
    0x9e7d3b,
    0x3b4450,
    0x4b425c,
    0x8c4a2e,
    0x242c37,
    0xc8bba4,
    0x3e4f46,
  ].map((hex) => trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.86 })));
  const hijabMats = [0xebe9e4, 0x222933, 0x693420, 0x22544f, 0x73273a, 0xb8bec7].map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.86 }))
  );
  const pantsMats = [0x222b38, 0x181e28, 0x3a414c, 0x5c4f41, 0x243852].map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.88 }))
  );
  const hairMats = [0x171412, 0x3b2a1e, 0x261d17, 0xc7c7cc].map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.84 }))
  );
  const shoeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.72 }));
  const bagMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b3a18, roughness: 0.78 }));

  // Shared Organic Sculpted Geometries & Weathered Materials for Giza Camels
  const camelFurMats = [0xc29864, 0xd1aa77, 0xb18551, 0xa17545].map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.90 }))
  );
  const saddleBlanketMats = [0x8c2727, 0x23587a, 0x8d5724, 0x245e47].map((hex) =>
    trackMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.82 }))
  );
  const saddleTrimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc9a03b, roughness: 0.52, metalness: 0.2 })
  );
  const darkHoofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x292018, roughness: 0.92 }));

  const camelBodyPts = [
    new THREE.Vector2(0.01, -0.96),
    new THREE.Vector2(0.28, -0.84),
    new THREE.Vector2(0.41, -0.45),
    new THREE.Vector2(0.45, 0.05),
    new THREE.Vector2(0.42, 0.55),
    new THREE.Vector2(0.32, 0.88),
    new THREE.Vector2(0.01, 0.98),
  ];
  const camelBodyGeo = trackGeo(new THREE.LatheGeometry(camelBodyPts, 14));
  camelBodyGeo.rotateX(Math.PI / 2);
  camelBodyGeo.scale(0.88, 1.04, 1.0);
  camelBodyGeo.computeVertexNormals();

  const camelHumpGeo = trackGeo(new THREE.SphereGeometry(0.44, 14, 10));
  const camelBlanketGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.49, 1.02, 14, 1, false, -Math.PI * 0.42, Math.PI * 0.84));
  camelBlanketGeo.rotateZ(Math.PI / 2);
  camelBlanketGeo.rotateY(Math.PI / 2);
  const camelBlanketTrimGeo = trackGeo(new THREE.CylinderGeometry(0.475, 0.51, 1.06, 14, 1, true, -Math.PI * 0.44, Math.PI * 0.88));
  camelBlanketTrimGeo.rotateZ(Math.PI / 2);
  camelBlanketTrimGeo.rotateY(Math.PI / 2);

  const camelNeckGeo = trackGeo(new THREE.CylinderGeometry(0.135, 0.23, 0.72, 12));
  const camelUpperNeckGeo = trackGeo(new THREE.CylinderGeometry(0.115, 0.145, 0.56, 10));
  const camelHeadShape = new THREE.Shape();
  camelHeadShape.moveTo(-0.22, -0.09);
  camelHeadShape.lineTo(0.24, -0.06);
  camelHeadShape.quadraticCurveTo(0.35, -0.02, 0.34, 0.06);
  camelHeadShape.quadraticCurveTo(0.24, 0.12, 0.06, 0.13);
  camelHeadShape.quadraticCurveTo(-0.14, 0.16, -0.24, 0.06);
  camelHeadShape.closePath();
  const camelHeadGeo = trackGeo(
    new THREE.ExtrudeGeometry(camelHeadShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 2,
    })
  );
  camelHeadGeo.translate(0, 0, -0.11);
  camelHeadGeo.rotateY(-Math.PI / 2);
  camelHeadGeo.computeVertexNormals();

  const camelEarGeo = trackGeo(new THREE.ConeGeometry(0.042, 0.12, 6));
  const camelLegGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.058, 1.22, 10));
  camelLegGeo.translate(0, -0.61, 0);
  const camelKneeGeo = trackGeo(new THREE.SphereGeometry(0.072, 8, 6));
  const camelHoofGeo = trackGeo(new THREE.CylinderGeometry(0.062, 0.086, 0.08, 10));
  const camelTailGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.016, 0.65, 6));
  camelTailGeo.translate(0, -0.32, 0);

  const pedestrians: PedestrianActor[] = [];
  const camels: CamelActor[] = [];

  const spawnPedestrian = (cx: number, cz: number, idx: number, forceGalabeya = false) => {
    let x1 = cx;
    let z1 = cz;
    let found = false;
    for (let attempt = 0; attempt < 18; attempt++) {
      const ang = (idx * 1.7 + attempt * 0.95) % (Math.PI * 2);
      const rad = 4 + (attempt % 5) * 3.5;
      const tx = cx + Math.cos(ang) * rad;
      const tz = cz + Math.sin(ang) * rad;
      if (isPointClearOfColliders(tx, tz, colliderGrid, 2.2)) {
        x1 = tx;
        z1 = tz;
        found = true;
        break;
      }
    }
    if (!found) return;

    let x2 = x1;
    let z2 = z1;
    for (let attempt = 0; attempt < 12; attempt++) {
      const ang = (idx * 2.3 + attempt * 0.65) % (Math.PI * 2);
      const dist = 10 + (attempt % 4) * 5.5;
      const tx = x1 + Math.cos(ang) * dist;
      const tz = z1 + Math.sin(ang) * dist;
      if (isPointClearOfColliders(tx, tz, colliderGrid, 2.2)) {
        x2 = tx;
        z2 = tz;
        break;
      }
    }

    const grp = new THREE.Group();
    const scale = 0.99 + (idx % 5) * 0.025;
    grp.scale.setScalar(scale);

    const bodyPivot = new THREE.Group();
    grp.add(bodyPivot);

    const skinMat = skinMats[idx % skinMats.length];
    const shirtMat = shirtMats[(idx * 3) % shirtMats.length];
    const pantMat = pantsMats[(idx * 2) % pantsMats.length];
    const hairMat = hairMats[idx % hairMats.length];
    const isHijab = !forceGalabeya && idx % 5 === 2;
    const isGalabeya = !isHijab && (forceGalabeya || idx % 4 === 0);

    // Sculpted Head & Neck
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.set(0, 1.43, 0);
    bodyPivot.add(neck);

    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.set(0, 1.56, 0.01);
    head.castShadow = true;
    bodyPivot.add(head);

    if (isHijab) {
      const hMat = hijabMats[idx % hijabMats.length];
      const wrap = new THREE.Mesh(hijabWrapGeo, hMat);
      wrap.position.set(0, 1.56, -0.01);
      bodyPivot.add(wrap);
      const drape = new THREE.Mesh(hijabDrapeGeo, hMat);
      drape.position.set(0, 1.41, -0.01);
      bodyPivot.add(drape);
    } else if (isGalabeya && idx % 3 === 0) {
      const cap = new THREE.Mesh(taqiyahGeo, hairMats[3]);
      cap.position.set(0, 1.65, 0);
      bodyPivot.add(cap);
    } else {
      const hair = new THREE.Mesh(hairCrownGeo, hairMat);
      hair.position.set(0, 1.58, -0.015);
      hair.rotation.x = -0.2;
      bodyPivot.add(hair);
    }

    if (idx % 4 === 1) {
      const glasses = new THREE.Mesh(sunglassesGeo, shoeMat);
      glasses.position.set(0, 1.57, 0.102);
      bodyPivot.add(glasses);
    }

    // Torso / Egyptian Galabeya
    if (isGalabeya || isHijab) {
      const robeMat = isHijab ? hijabMats[(idx + 2) % hijabMats.length] : shirtMat;
      const robeTop = new THREE.Mesh(galabeyaUpperGeo, robeMat);
      robeTop.position.set(0, 1.18, 0);
      robeTop.castShadow = true;
      bodyPivot.add(robeTop);

      const robeSkirt = new THREE.Mesh(galabeyaSkirtGeo, robeMat);
      robeSkirt.position.set(0, 0.64, 0);
      robeSkirt.castShadow = true;
      bodyPivot.add(robeSkirt);
    } else {
      const torso = new THREE.Mesh(upperTorsoGeo, shirtMat);
      torso.position.set(0, 1.21, 0);
      torso.castShadow = true;
      bodyPivot.add(torso);

      const pelvis = new THREE.Mesh(pelvisGeo, pantMat);
      pelvis.position.set(0, 0.94, 0);
      bodyPivot.add(pelvis);
    }

    // Two-Segment Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand)
    const buildArm = (sx: -1 | 1, hasBag: boolean) => {
      const armColorMat = isGalabeya ? shirtMat : isHijab ? hijabMats[(idx + 2) % hijabMats.length] : skinMat;
      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(sx * 0.245, 1.37, 0);

      const shoulderCap = new THREE.Mesh(shoulderGeo, shirtMat);
      shoulderPivot.add(shoulderCap);

      const sleeve = new THREE.Mesh(sleeveGeo, isHijab ? hijabMats[(idx + 2) % hijabMats.length] : shirtMat);
      shoulderPivot.add(sleeve);

      const upperArm = new THREE.Mesh(upperArmGeo, isGalabeya || isHijab ? armColorMat : skinMat);
      shoulderPivot.add(upperArm);

      const forearmPivot = new THREE.Group();
      forearmPivot.position.set(0, -0.26, 0);
      const forearm = new THREE.Mesh(forearmGeo, isGalabeya ? shirtMat : skinMat);
      forearmPivot.add(forearm);

      const hand = new THREE.Mesh(handGeo, skinMat);
      hand.position.set(0, -0.255, 0);
      forearmPivot.add(hand);

      if (hasBag) {
        const bag = new THREE.Mesh(bagGeo, bagMat);
        bag.position.set(sx * 0.04, -0.34, 0.03);
        forearmPivot.add(bag);
      }

      shoulderPivot.add(forearmPivot);
      bodyPivot.add(shoulderPivot);
      return { arm: shoulderPivot, forearm: forearmPivot };
    };

    const leftA = buildArm(-1, false);
    const rightA = buildArm(1, idx % 6 === 0);

    // Two-Segment Articulated Legs (Hip -> Thigh -> Knee -> Shin -> Shoe)
    const buildLeg = (sx: -1 | 1) => {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(sx * 0.1, 0.82, 0);

      const thigh = new THREE.Mesh(thighGeo, pantMat);
      thigh.castShadow = true;
      hipPivot.add(thigh);

      const shinPivot = new THREE.Group();
      shinPivot.position.set(0, -0.36, 0);
      const shin = new THREE.Mesh(shinGeo, pantMat);
      shinPivot.add(shin);

      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      shinPivot.add(shoe);

      hipPivot.add(shinPivot);
      bodyPivot.add(hipPivot);
      return { leg: hipPivot, shin: shinPivot };
    };

    const leftL = buildLeg(-1);
    const rightL = buildLeg(1);

    const p0 = (idx * 0.17) % 1;
    const px = THREE.MathUtils.lerp(x1, x2, p0);
    const pz = THREE.MathUtils.lerp(z1, z2, p0);
    const py = getEgyptTerrainHeight(px, pz);
    grp.position.set(px, py, pz);
    grp.rotation.y = Math.atan2(x2 - x1, z2 - z1);
    scene.add(grp);

    pedestrians.push({
      group: grp,
      bodyPivot,
      leftArm: leftA.arm,
      rightArm: rightA.arm,
      leftForearm: leftA.forearm,
      rightForearm: rightA.forearm,
      leftLeg: leftL.leg,
      rightLeg: rightL.leg,
      leftShin: leftL.shin,
      rightShin: rightL.shin,
      x1,
      z1,
      x2,
      z2,
      progress: p0,
      dir: idx % 2 === 0 ? 1 : -1,
      speed: 1.32 + (idx % 4) * 0.24,
      phase: idx * 1.1,
    });
  };

  // Busy sidewalk, neighborhood & Egyptian rural village pedestrian clusters
  const pedClusters: { cx: number; cz: number; count: number; spread: number; robe?: boolean }[] = [
    // Cairo Downtown & Tahrir Obelisk Plaza (starting zone!)
    { cx: 112, cz: -895, count: 22, spread: 48 },
    { cx: 215, cz: -865, count: 18, spread: 44 },
    { cx: 88, cz: -995, count: 14, spread: 42 },
    { cx: 235, cz: -1080, count: 12, spread: 42 },
    { cx: 40, cz: -790, count: 12, spread: 40 },
    // Giza Sphinx Esplanade & Pyramids Promenade
    { cx: -955, cz: -435, count: 14, spread: 48, robe: true },
    { cx: -1095, cz: -290, count: 12, spread: 45, robe: true },
    // Alexandria Corniche & Bibliotheca / Qaitbay
    { cx: -1350, cz: -3660, count: 14, spread: 50 },
    // Luxor Karnak Esplanade
    { cx: 560, cz: 3140, count: 10, spread: 38, robe: true },
    // Egyptian Rural Countryside Villagers (أهالي قرى الريف المصري)
    { cx: -720, cz: -1160, count: 8, spread: 45, robe: true }, // Kirdasa
    { cx: 75, cz: -480, count: 8, spread: 45, robe: true }, // Saqqara
    { cx: -45, cz: -1830, count: 8, spread: 45, robe: true }, // Ashmoun Delta
    { cx: 460, cz: -2220, count: 8, spread: 45, robe: true }, // Mit Ghamr Delta
    { cx: -910, cz: -200, count: 7, spread: 42, robe: true }, // Tunis Fayoum
    { cx: 300, cz: 790, count: 7, spread: 42, robe: true }, // Mallawi Upper Egypt
    // Sudan Open Border, Cities & Sudanese Rural Villages (أهالي السودان والقرى السودانية)
    { cx: 240, cz: 5160, count: 8, spread: 46, robe: true }, // Wadi Halfa
    { cx: -140, cz: 6040, count: 8, spread: 46, robe: true }, // Dongola
    { cx: 525, cz: 6865, count: 10, spread: 48, robe: true }, // Meroe Royal Pyramids
    { cx: 410, cz: 8160, count: 18, spread: 54 }, // Khartoum Downtown & Al-Mogran
    { cx: 95, cz: 8040, count: 14, spread: 48, robe: true }, // Omdurman Souq
    { cx: 3150, cz: 7240, count: 12, spread: 48 }, // Port Sudan Corniche
    { cx: 780, cz: 8920, count: 9, spread: 45, robe: true }, // Wad Madani
    { cx: -1120, cz: 9420, count: 9, spread: 45, robe: true }, // El Obeid
    { cx: -2820, cz: 8740, count: 8, spread: 45, robe: true }, // El Fasher
    // Libya Cities & Oases (أهالي المدن والواحات الليبية)
    { cx: -9980, cz: -3540, count: 18, spread: 54 }, // Tripoli Downtown & Martyrs Square
    { cx: -9390, cz: -3320, count: 10, spread: 45, robe: true }, // Leptis Magna
    { cx: -9020, cz: -3260, count: 12, spread: 48 }, // Misrata
    { cx: -6950, cz: -3280, count: 16, spread: 50 }, // Benghazi Corniche
    { cx: -5050, cz: -3420, count: 9, spread: 44 }, // Tubruq
    { cx: -8450, cz: 920, count: 11, spread: 46, robe: true }, // Sebha Fezzan
    { cx: -9520, cz: 1740, count: 8, spread: 42, robe: true }, // Ubari Oasis
    { cx: -6250, cz: 2950, count: 8, spread: 42, robe: true }, // Kufra
    // Continental African Capitals & Landmarks
    { cx: -17150, cz: -2850, count: 14, spread: 54 }, // Casablanca
    { cx: -13900, cz: -3680, count: 14, spread: 52 }, // Algiers
    { cx: -11800, cz: -3680, count: 10, spread: 46 }, // Tunis
    { cx: -19450, cz: 5600, count: 12, spread: 48 }, // Dakar
    { cx: -15450, cz: 9120, count: 10, spread: 46 }, // Abidjan
    { cx: -10550, cz: 8980, count: 16, spread: 54 }, // Lagos
    { cx: 3650, cz: 10850, count: 12, spread: 48 }, // Addis Ababa
    { cx: 3150, cz: 14650, count: 14, spread: 50 }, // Nairobi
    { cx: -950, cz: 22950, count: 14, spread: 52 }, // Johannesburg
    { cx: -4150, cz: 25150, count: 14, spread: 50 }, // Cape Town
  ];

  let pedIdx = 0;
  for (const cl of pedClusters) {
    for (let i = 0; i < cl.count; i++) {
      const a = (i / cl.count) * Math.PI * 2 + pedIdx * 0.37;
      const r = 8 + ((i * 19) % Math.max(10, cl.spread));
      spawnPedestrian(cl.cx + Math.cos(a) * r, cl.cz + Math.sin(a) * r, pedIdx++, Boolean(cl.robe));
    }
  }

  // Spawn 24 Dromedary Camels around the Giza Pyramids & Sphinx!
  const spawnCamel = (cx: number, cz: number, idx: number) => {
    let x1 = cx;
    let z1 = cz;
    let found = false;
    for (let attempt = 0; attempt < 24; attempt++) {
      const ang = idx * 1.3 + attempt * 0.72;
      const rad = 10 + (attempt % 5) * 14;
      const tx = cx + Math.cos(ang) * rad;
      const tz = cz + Math.sin(ang) * rad;
      if (isPointClearOfColliders(tx, tz, colliderGrid, 9.5)) {
        x1 = tx;
        z1 = tz;
        found = true;
        break;
      }
    }
    if (!found) return;

    let x2 = x1;
    let z2 = z1;
    for (let attempt = 0; attempt < 18; attempt++) {
      const ang = idx * 0.8 + attempt * 0.55;
      const dist = 24 + (attempt % 4) * 12;
      const tx = x1 + Math.cos(ang) * dist;
      const tz = z1 + Math.sin(ang) * dist;
      if (isPointClearOfColliders(tx, tz, colliderGrid, 9.5)) {
        x2 = tx;
        z2 = tz;
        break;
      }
    }

    const grp = new THREE.Group();
    const scale = 0.86 + (idx % 4) * 0.035;
    grp.scale.setScalar(scale);

    const furMat = camelFurMats[idx % camelFurMats.length];
    const blanketMat = saddleBlanketMats[idx % saddleBlanketMats.length];

    // Organic Sculpted Torso + Central Dromedary Hump + Curved Woven Saddle Blanket
    const body = new THREE.Mesh(camelBodyGeo, furMat);
    body.position.set(0, 1.44, 0);
    body.castShadow = body.receiveShadow = true;
    grp.add(body);

    const hump = new THREE.Mesh(camelHumpGeo, furMat);
    hump.scale.set(0.88, 1.12, 1.16);
    hump.position.set(0, 1.94, 0.04);
    grp.add(hump);

    const blanket = new THREE.Mesh(camelBlanketGeo, blanketMat);
    blanket.position.set(0, 1.54, 0.04);
    grp.add(blanket);

    const blanketTrim = new THREE.Mesh(camelBlanketTrimGeo, saddleTrimMat);
    blanketTrim.position.set(0, 1.44, 0.04);
    grp.add(blanketTrim);

    // S-Curved Two-Segment Neck Pivot + Sculpted Camel Skull, Muzzle & Ears (+Z forward!)
    const neckGroup = new THREE.Group();
    neckGroup.position.set(0, 1.46, 0.78);
    const lowerNeck = new THREE.Mesh(camelNeckGeo, furMat);
    lowerNeck.position.set(0, 0.14, 0.26);
    lowerNeck.rotation.x = 0.85;
    neckGroup.add(lowerNeck);

    const upperNeck = new THREE.Mesh(camelUpperNeckGeo, furMat);
    upperNeck.position.set(0, 0.60, 0.44);
    upperNeck.rotation.x = -0.14;
    neckGroup.add(upperNeck);

    const head = new THREE.Mesh(camelHeadGeo, furMat);
    head.position.set(0, 0.90, 0.56);
    head.rotation.x = 0.08;
    neckGroup.add(head);

    for (const ex of [-0.11, 0.11]) {
      const ear = new THREE.Mesh(camelEarGeo, furMat);
      ear.position.set(ex, 1.07, 0.36);
      ear.rotation.z = -ex * 1.4;
      neckGroup.add(ear);
    }
    grp.add(neckGroup);

    // Tail
    const tail = new THREE.Mesh(camelTailGeo, darkHoofMat);
    tail.position.set(0, 1.56, -0.92);
    tail.rotation.x = -0.22;
    grp.add(tail);

    // 4 Articulated Legs with Kneecaps & Flared Hooves
    const makeLeg = (lx: number, lz: number) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, 1.24, lz);
      const leg = new THREE.Mesh(camelLegGeo, furMat);
      leg.castShadow = true;
      legPivot.add(leg);
      const knee = new THREE.Mesh(camelKneeGeo, furMat);
      knee.position.set(0, -0.58, 0.02);
      legPivot.add(knee);
      const hoof = new THREE.Mesh(camelHoofGeo, darkHoofMat);
      hoof.position.set(0, -1.20, 0.02);
      legPivot.add(hoof);
      grp.add(legPivot);
      return legPivot;
    };
    const flLeg = makeLeg(-0.27, 0.66);
    const frLeg = makeLeg(0.27, 0.66);
    const rlLeg = makeLeg(-0.27, -0.66);
    const rrLeg = makeLeg(0.27, -0.66);

    const p0 = (idx * 0.21) % 1;
    const px = THREE.MathUtils.lerp(x1, x2, p0);
    const pz = THREE.MathUtils.lerp(z1, z2, p0);
    const py = getEgyptTerrainHeight(px, pz);
    grp.position.set(px, py, pz);
    grp.rotation.y = Math.atan2(x2 - x1, z2 - z1);
    scene.add(grp);

    camels.push({
      group: grp,
      neckGroup,
      flLeg,
      frLeg,
      rlLeg,
      rrLeg,
      tail,
      x1,
      z1,
      x2,
      z2,
      progress: p0,
      dir: idx % 2 === 0 ? 1 : -1,
      speed: 1.45 + (idx % 3) * 0.28,
      phase: idx * 0.85,
    });
  };

  // Giza Plateau & Sudan Meroe Royal Pyramids Camel Caravans
  const camelAnchorZones: [number, number][] = [
    [-1005, -455],
    [-1055, -415],
    [-1090, -255],
    [-1120, -180],
    [-1135, -365],
    [-1240, -175],
    [-1475, -185],
    [-1520, -240],
    [-1750, -220],
    [-1840, 120],
    [-1760, 290],
    [-1440, 345],
    // Meroe Pyramids Caravans (أهرامات مروي البجراوية - السودان)
    [515, 6840],
    [545, 6950],
    [655, 6860],
    [635, 6975],
  ];
  for (let i = 0; i < 30; i++) {
    const [ax, az] = camelAnchorZones[i % camelAnchorZones.length];
    const jitterX = Math.sin(i * 2.4) * 22;
    const jitterZ = Math.cos(i * 1.9) * 22;
    spawnCamel(ax + jitterX, az + jitterZ, i);
  }

  return {
    update: (dt: number, now: number, camX: number, camZ: number) => {
      const activeSq = 340 * 340;
      for (let i = 0; i < pedestrians.length; i++) {
        const p = pedestrians[i];
        const dxC = p.group.position.x - camX;
        const dzC = p.group.position.z - camZ;
        const inRange = dxC * dxC + dzC * dzC <= activeSq;
        p.group.visible = inRange;
        if (!inRange) continue;

        const segLen = Math.max(1, Math.hypot(p.x2 - p.x1, p.z2 - p.z1));
        p.progress += (p.speed * dt * p.dir) / segLen;
        if (p.progress >= 1) {
          p.progress = 1;
          p.dir = -1;
        } else if (p.progress <= 0) {
          p.progress = 0;
          p.dir = 1;
        }
        const nx = p.x1 + (p.x2 - p.x1) * p.progress;
        const nz = p.z1 + (p.z2 - p.z1) * p.progress;
        p.group.position.x = nx;
        p.group.position.z = nz;
        p.group.position.y = getEgyptTerrainHeight(nx, nz);

        const lookX = p.dir === 1 ? p.x2 - p.x1 : p.x1 - p.x2;
        const lookZ = p.dir === 1 ? p.z2 - p.z1 : p.z1 - p.z2;
        p.group.rotation.y = Math.atan2(lookX, lookZ);

        const walkT = now * (4.4 * p.speed) + p.phase;
        const swing = Math.sin(walkT) * 0.52;
        p.leftLeg.rotation.x = swing;
        p.rightLeg.rotation.x = -swing;
        // Realistic knee bend on back-kick / forward pass
        p.leftShin.rotation.x = Math.max(0, -Math.cos(walkT)) * 0.62;
        p.rightShin.rotation.x = Math.max(0, Math.cos(walkT)) * 0.62;

        p.leftArm.rotation.x = -swing * 0.68;
        p.rightArm.rotation.x = swing * 0.68;
        // Subtle natural elbow flexion
        p.leftForearm.rotation.x = -0.22 - Math.max(0, -swing) * 0.45;
        p.rightForearm.rotation.x = -0.22 - Math.max(0, swing) * 0.45;

        // Subtle torso stride bounce & counter-sway
        p.bodyPivot.position.y = Math.abs(Math.sin(walkT)) * 0.036;
        p.bodyPivot.rotation.y = Math.sin(walkT) * 0.06;
      }

      const camelActiveSq = 560 * 560;
      for (let i = 0; i < camels.length; i++) {
        const c = camels[i];
        const dxC = c.group.position.x - camX;
        const dzC = c.group.position.z - camZ;
        const inRange = dxC * dxC + dzC * dzC <= camelActiveSq;
        c.group.visible = inRange;
        if (!inRange) continue;

        const segLen = Math.max(1, Math.hypot(c.x2 - c.x1, c.z2 - c.z1));
        c.progress += (c.speed * dt * c.dir) / segLen;
        if (c.progress >= 1) {
          c.progress = 1;
          c.dir = -1;
        } else if (c.progress <= 0) {
          c.progress = 0;
          c.dir = 1;
        }
        const nx = c.x1 + (c.x2 - c.x1) * c.progress;
        const nz = c.z1 + (c.z2 - c.z1) * c.progress;
        c.group.position.x = nx;
        c.group.position.z = nz;
        c.group.position.y = getEgyptTerrainHeight(nx, nz);

        const lookX = c.dir === 1 ? c.x2 - c.x1 : c.x1 - c.x2;
        const lookZ = c.dir === 1 ? c.z2 - c.z1 : c.z1 - c.z2;
        c.group.rotation.y = Math.atan2(lookX, lookZ);

        const gPhase = now * 3.6 + c.phase;
        // Authentic camel pace gait (left legs together, right legs opposite)
        const leftSwing = Math.sin(gPhase) * 0.36;
        const rightSwing = Math.sin(gPhase + Math.PI) * 0.36;
        c.flLeg.rotation.x = leftSwing;
        c.rlLeg.rotation.x = leftSwing * 0.85;
        c.frLeg.rotation.x = rightSwing;
        c.rrLeg.rotation.x = rightSwing * 0.85;
        c.neckGroup.rotation.x = Math.sin(gPhase * 2) * 0.06;
        c.tail.rotation.z = Math.sin(gPhase * 1.3) * 0.14;
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
