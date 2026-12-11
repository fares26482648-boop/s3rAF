import * as THREE from 'three';
import { AIRPORTS } from './egyptData';
import {
  createAirlinerLiveryTexture,
  createAirportApronTexture,
  createAirportRunwayTexture,
  createAirportTerminalSignTexture,
} from './textures';

export interface AirportSystem {
  update: (dt: number, now: number, camX?: number, camZ?: number) => void;
  setDayNightState: (nightBlend: number, goldenBlend: number) => void;
  dispose: () => void;
}

function buildParkedAirliner(
  track: <T extends { dispose: () => void }>(d: T) => T,
  fuselageMat: THREE.Material,
  wingMat: THREE.Material,
  darkMat: THREE.Material,
  tailMat: THREE.Material,
  glassMat: THREE.Material,
  scale = 1
): THREE.Group {
  const jet = new THREE.Group();
  jet.scale.setScalar(scale);

  // Tapered main cabin fuselage (along Z axis, nose at -Z)
  const body = new THREE.Mesh(track(new THREE.CylinderGeometry(1.78, 1.78, 22, 18)), fuselageMat);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 3.05, 0);
  body.castShadow = true;
  jet.add(body);

  const nose = new THREE.Mesh(track(new THREE.SphereGeometry(1.78, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), wingMat);
  nose.rotation.x = -Math.PI / 2;
  nose.scale.set(1, 2.35, 0.95);
  nose.position.set(0, 2.95, -11);
  jet.add(nose);

  const tailCone = new THREE.Mesh(track(new THREE.ConeGeometry(1.76, 6.2, 16)), wingMat);
  tailCone.rotation.x = Math.PI / 2;
  tailCone.position.set(0, 3.25, 14.0);
  jet.add(tailCone);

  // Cockpit wrap-around dark visor
  const cockpit = new THREE.Mesh(track(new THREE.CylinderGeometry(1.38, 1.62, 1.4, 14, 1, false, -0.95, 1.9)), glassMat);
  cockpit.rotation.x = Math.PI / 2;
  cockpit.position.set(0, 3.45, -11.4);
  jet.add(cockpit);

  // Swept main wings + winglets
  for (const s of [-1, 1]) {
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, -2.5);
    wingShape.lineTo(s * 14.5, 4.6);
    wingShape.lineTo(s * 14.5, 6.6);
    wingShape.lineTo(0, 3.1);
    wingShape.closePath();

    const wingGeo = track(
      new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.34,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.06,
        bevelSegments: 1,
      })
    );
    wingGeo.rotateX(Math.PI / 2);
    const wing = new THREE.Mesh(wingGeo, wingMat);
    wing.position.set(s * 1.4, 2.65, 0.2);
    wing.rotation.z = s * 0.045;
    wing.castShadow = true;
    jet.add(wing);

    const winglet = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 1.75, 1.85)), tailMat);
    winglet.position.set(s * 15.85, 3.85, 5.6);
    winglet.rotation.z = -s * 0.22;
    winglet.rotation.x = 0.25;
    jet.add(winglet);

    // Underwing turbofan engine nacelle + pylon
    const nacelle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.92, 0.84, 3.8, 16)), wingMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(s * 5.6, 1.92, -0.4);
    nacelle.castShadow = true;
    jet.add(nacelle);

    const intake = new THREE.Mesh(track(new THREE.CylinderGeometry(0.76, 0.76, 0.35, 16)), darkMat);
    intake.rotation.x = Math.PI / 2;
    intake.position.set(s * 5.6, 1.92, -2.25);
    jet.add(intake);

    const hStab = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 0.2, 2.1)), wingMat);
    hStab.position.set(s * 3.1, 3.55, 13.4);
    hStab.rotation.y = -s * 0.42;
    jet.add(hStab);
  }

  // Tall swept vertical tail stabilizer
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0);
  tailShape.lineTo(4.2, 0);
  tailShape.lineTo(6.1, 6.2);
  tailShape.lineTo(3.3, 6.2);
  tailShape.closePath();
  const tailGeo = track(
    new THREE.ExtrudeGeometry(tailShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 1,
    })
  );
  tailGeo.rotateY(-Math.PI / 2);
  const vTail = new THREE.Mesh(tailGeo, tailMat);
  vTail.position.set(0.14, 4.1, 9.8);
  vTail.castShadow = true;
  jet.add(vTail);

  // Tricycle landing gear struts
  const noseGear = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.12, 1.45, 8)), darkMat);
  noseGear.position.set(0, 0.72, -10.2);
  jet.add(noseGear);
  for (const s of [-1, 1]) {
    const mainGear = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.16, 1.65, 8)), darkMat);
    mainGear.position.set(s * 2.5, 0.82, 1.2);
    jet.add(mainGear);
  }

  return jet;
}

export function buildAirports(
  scene: THREE.Scene,
  softGlowTex: THREE.CanvasTexture,
  anisotropy: number,
  registerCollider: (cx: number, cz: number, hw: number, hd: number, h: number) => void
): AirportSystem {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const runwayTex = track(createAirportRunwayTexture(anisotropy));
  const apronTex = track(createAirportApronTexture(anisotropy));
  const egyptAirBodyTex = track(createAirlinerLiveryTexture('#f8fafc', '#0b3a75', 'EGYPTAIR · مصر للطيران', anisotropy));
  const regionalBodyTex = track(createAirlinerLiveryTexture('#f8fafc', '#b91c1c', 'NILE EXPRESS AIR', anisotropy));

  const runwayMat = track(
    new THREE.MeshStandardMaterial({
      map: runwayTex,
      roughness: 0.74,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const apronMat = track(
    new THREE.MeshStandardMaterial({
      map: apronTex,
      roughness: 0.80,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const taxiMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2d333d,
      roughness: 0.78,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const terminalWallMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6ecf2,
      roughness: 0.38,
      metalness: 0.25,
    })
  );
  const terminalGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x164e78,
      roughness: 0.08,
      metalness: 0.65,
      clearcoat: 1.0,
      emissive: 0x2a6a9c,
      emissiveIntensity: 0.14,
      envMapIntensity: 1.45,
    })
  );
  const roofMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.34,
      metalness: 0.78,
    })
  );
  const darkSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.72,
    })
  );
  const hangarMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.48,
      metalness: 0.45,
    })
  );
  const goldAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd9a424,
      roughness: 0.25,
      metalness: 0.85,
    })
  );
  const jetWingMat = track(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.28, metalness: 0.32 }));
  const egyptTailMat = track(new THREE.MeshStandardMaterial({ color: 0x0b3a75, roughness: 0.26, metalness: 0.35 }));
  const redTailMat = track(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.28, metalness: 0.3 }));
  const egyptFuselageMat = track(new THREE.MeshStandardMaterial({ map: egyptAirBodyTex, roughness: 0.24, metalness: 0.25 }));
  const regionalFuselageMat = track(new THREE.MeshStandardMaterial({ map: regionalBodyTex, roughness: 0.26, metalness: 0.25 }));
  const cockpitGlassMat = track(new THREE.MeshStandardMaterial({ color: 0x0b1524, roughness: 0.08, metalness: 0.85 }));

  const runwayLightPoints: number[] = [];
  const taxiLightPoints: number[] = [];
  const towerBeacons: number[] = [];
  const radarDishes: { dish: THREE.Object3D; grp: THREE.Group }[] = [];
  const airportGroups: { grp: THREE.Group; x: number; z: number }[] = [];

  for (const ap of AIRPORTS) {
    const grp = new THREE.Group();
    grp.position.set(ap.x, 0.04, ap.z);
    grp.rotation.y = ap.rotY;
    airportGroups.push({ grp, x: ap.x, z: ap.z });

    const rLen = ap.runwayLen;
    const rW = ap.runwayW;

    // 1. Main Grooved Runway
    const runway = new THREE.Mesh(track(new THREE.PlaneGeometry(rW, rLen)), runwayMat);
    runway.rotation.x = -Math.PI / 2;
    runway.position.set(34, 0.02, 0);
    runway.receiveShadow = true;
    grp.add(runway);

    // Parallel Taxiway + 3 Runway Exit Taxi Links + Terminal Parking Apron
    const taxi = new THREE.Mesh(track(new THREE.PlaneGeometry(14, rLen * 0.84)), taxiMat);
    taxi.rotation.x = -Math.PI / 2;
    taxi.position.set(-14, 0.015, 0);
    taxi.receiveShadow = true;
    grp.add(taxi);

    for (const tz of [-rLen * 0.34, 0, rLen * 0.34]) {
      const link = new THREE.Mesh(track(new THREE.PlaneGeometry(36, 13)), taxiMat);
      link.rotation.x = -Math.PI / 2;
      link.position.set(8, 0.016, tz);
      link.receiveShadow = true;
      grp.add(link);
    }

    const apronW = 72;
    const apronD = rLen * 0.62;
    const apron = new THREE.Mesh(track(new THREE.PlaneGeometry(apronW, apronD)), apronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(-54, 0.014, 0);
    apron.receiveShadow = true;
    grp.add(apron);

    // Register runway edge & taxiway edge lights in world space
    const cosR = Math.cos(ap.rotY);
    const sinR = Math.sin(ap.rotY);
    const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
      ap.x + lx * cosR + lz * sinR,
      ly,
      ap.z - lx * sinR + lz * cosR,
    ];

    for (let lz = -rLen * 0.48; lz <= rLen * 0.48; lz += 22) {
      for (const lx of [34 - rW * 0.51, 34 + rW * 0.51]) {
        const [wx, wy, wz] = toWorld(lx, 0.45, lz);
        runwayLightPoints.push(wx, wy, wz);
      }
      for (const lx of [-21, -7]) {
        const [wx, wy, wz] = toWorld(lx, 0.38, lz * 0.8);
        taxiLightPoints.push(wx, wy, wz);
      }
    }

    // 2. Curved Modern International Concourse Terminal Building (at x = -104 local)
    const termX = -106;
    const termW = 28;
    const termD = 126;
    const termH = 15;

    const termBody = new THREE.Mesh(track(new THREE.BoxGeometry(termW, termH, termD)), terminalWallMat);
    termBody.position.set(termX, termH * 0.5, 0);
    termBody.castShadow = termBody.receiveShadow = true;
    grp.add(termBody);

    // Tall Curtain-Wall Glass Facade facing apron & road
    const termGlass = new THREE.Mesh(track(new THREE.BoxGeometry(termW + 0.6, termH * 0.72, termD - 8)), terminalGlassMat);
    termGlass.position.set(termX, termH * 0.48, 0);
    grp.add(termGlass);

    // Sweeping Wing-Shaped Architectural Roof Canopy
    const termRoof = new THREE.Mesh(track(new THREE.CylinderGeometry(20, 22, termD + 16, 12, 1, false, -Math.PI * 0.35, Math.PI * 0.7)), roofMetalMat);
    termRoof.rotation.x = Math.PI / 2;
    termRoof.scale.set(1.15, 1, 0.28);
    termRoof.position.set(termX, termH + 1.2, 0);
    termRoof.castShadow = true;
    grp.add(termRoof);

    // Gold Accent Band & Illuminated Airport Signboards (both runway & city sides)
    const signTex = track(createAirportTerminalSignTexture(ap.nameAr, ap.subEn, anisotropy));
    const signMat = track(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.62,
        roughness: 0.25,
      })
    );
    const signBoardR = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 5.2, 28)), signMat);
    signBoardR.position.set(termX + termW * 0.5 + 0.7, termH - 2.2, 0);
    grp.add(signBoardR);

    const signBoardL = signBoardR.clone();
    signBoardL.position.x = termX - termW * 0.5 - 0.7;
    grp.add(signBoardL);

    // 3 Boarding Jet Bridges (Aerobridges) + Parked Widebody Airliners
    const bridgeOffsets = [-38, 0, 38];
    bridgeOffsets.forEach((bz, idx) => {
      const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(19, 3.2, 3.2)), darkSteelMat);
      bridge.position.set(termX + termW * 0.5 + 9.5, 5.2, bz);
      bridge.castShadow = true;
      grp.add(bridge);

      const parkedJet = buildParkedAirliner(
        track,
        idx % 2 === 0 ? egyptFuselageMat : regionalFuselageMat,
        jetWingMat,
        darkSteelMat,
        idx % 2 === 0 ? egyptTailMat : redTailMat,
        cockpitGlassMat,
        0.92
      );
      parkedJet.position.set(-64, 0.05, bz);
      parkedJet.rotation.y = -Math.PI / 2;
      grp.add(parkedJet);

      const [jx, , jz] = toWorld(-64, 0, bz);
      registerCollider(jx, jz, 12, 12, 11);
    });

    const [tx, , tz] = toWorld(termX, 0, 0);
    const rotTermHalfW = Math.abs(termW * 0.5 * cosR) + Math.abs(termD * 0.5 * sinR);
    const rotTermHalfD = Math.abs(termW * 0.5 * sinR) + Math.abs(termD * 0.5 * cosR);
    registerCollider(tx, tz, rotTermHalfW + 1.5, rotTermHalfD + 1.5, termH + 4);

    // 3. Multi-Tier ATC Control Tower with Glazed Cab & Rotating Radar Dish
    const atcX = -104;
    const atcZ = -86;
    const atcShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(3.2, 4.6, 36, 12)), terminalWallMat);
    atcShaft.position.set(atcX, 18, atcZ);
    atcShaft.castShadow = atcShaft.receiveShadow = true;
    grp.add(atcShaft);

    const atcCabBase = new THREE.Mesh(track(new THREE.CylinderGeometry(6.8, 3.6, 3.5, 14)), darkSteelMat);
    atcCabBase.position.set(atcX, 37.5, atcZ);
    grp.add(atcCabBase);

    const atcCabGlass = new THREE.Mesh(track(new THREE.CylinderGeometry(7.6, 6.4, 4.6, 14)), terminalGlassMat);
    atcCabGlass.position.set(atcX, 41.2, atcZ);
    grp.add(atcCabGlass);

    const atcCap = new THREE.Mesh(track(new THREE.CylinderGeometry(5.6, 7.8, 1.8, 14)), roofMetalMat);
    atcCap.position.set(atcX, 44.4, atcZ);
    grp.add(atcCap);

    const radarGroup = new THREE.Group();
    radarGroup.position.set(atcX, 46.8, atcZ);
    const radarMast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.38, 3.0, 8)), darkSteelMat);
    radarGroup.add(radarMast);
    const radarBar = new THREE.Mesh(track(new THREE.BoxGeometry(5.4, 1.1, 0.45)), goldAccentMat);
    radarBar.position.y = 1.4;
    radarGroup.add(radarBar);
    grp.add(radarGroup);
    radarDishes.push({ dish: radarGroup, grp });

    const [ax, ay, az] = toWorld(atcX, 48.8, atcZ);
    towerBeacons.push(ax, ay, az);
    registerCollider(ax, az, 6.5, 6.5, 48);

    // 4. Twin Arched Aircraft Maintenance Hangars (at z = +92 local)
    for (const hz of [88, 124]) {
      const hW = 34;
      const hD = 28;
      const hBody = new THREE.Mesh(track(new THREE.BoxGeometry(hW, 11.5, hD)), hangarMat);
      hBody.position.set(termX + 4, 5.75, hz);
      hBody.castShadow = hBody.receiveShadow = true;
      grp.add(hBody);

      const hVault = new THREE.Mesh(
        track(new THREE.CylinderGeometry(hD * 0.5, hD * 0.5, hW, 14, 1, false, 0, Math.PI)),
        roofMetalMat
      );
      hVault.rotation.z = Math.PI / 2;
      hVault.rotation.x = Math.PI / 2;
      hVault.position.set(termX + 4, 11.4, hz);
      grp.add(hVault);

      const hDoor = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 9.2, hD - 4)), darkSteelMat);
      hDoor.position.set(termX + 4 + hW * 0.5 + 0.1, 4.6, hz);
      grp.add(hDoor);

      const [hx, , hzz] = toWorld(termX + 4, 0, hz);
      registerCollider(hx, hzz, 18, 15, 16);
    }

    scene.add(grp);
  }

  // Runway & Taxiway & ATC Beacon Point Lights
  const rwyGeo = track(new THREE.BufferGeometry());
  rwyGeo.setAttribute('position', new THREE.Float32BufferAttribute(runwayLightPoints, 3));
  const rwyLightMat = track(
    new THREE.PointsMaterial({
      map: softGlowTex,
      color: 0xfff4d2,
      size: 4.8,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  scene.add(new THREE.Points(rwyGeo, rwyLightMat));

  const taxiLightGeo = track(new THREE.BufferGeometry());
  taxiLightGeo.setAttribute('position', new THREE.Float32BufferAttribute(taxiLightPoints, 3));
  const taxiLightMat = track(
    new THREE.PointsMaterial({
      map: softGlowTex,
      color: 0x38bdf8,
      size: 3.6,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  scene.add(new THREE.Points(taxiLightGeo, taxiLightMat));

  const atcBeaconGeo = track(new THREE.BufferGeometry());
  atcBeaconGeo.setAttribute('position', new THREE.Float32BufferAttribute(towerBeacons, 3));
  const atcBeaconMat = track(
    new THREE.PointsMaterial({
      map: softGlowTex,
      color: 0xff2b2b,
      size: 8.5,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  scene.add(new THREE.Points(atcBeaconGeo, atcBeaconMat));

  const AIRPORT_VIS_SQ = 5200 * 5200;

  return {
    update: (dt: number, now: number, camX = 0, camZ = 0) => {
      for (let i = 0; i < airportGroups.length; i++) {
        const ag = airportGroups[i];
        const dx = ag.x - camX;
        const dz = ag.z - camZ;
        ag.grp.visible = dx * dx + dz * dz <= AIRPORT_VIS_SQ;
      }
      for (let i = 0; i < radarDishes.length; i++) {
        if (radarDishes[i].grp.visible) {
          radarDishes[i].dish.rotation.y += dt * 1.45;
        }
      }
      atcBeaconMat.opacity = 0.28 + 0.72 * Math.abs(Math.sin(now * 2.6));
    },
    setDayNightState: (nightBlend: number, goldenBlend: number) => {
      const nb = THREE.MathUtils.clamp(nightBlend, 0, 1);
      const gb = THREE.MathUtils.clamp(goldenBlend, 0, 1);
      const boost = THREE.MathUtils.clamp(0.28 + nb * 0.72 + gb * 0.35, 0.25, 1.0);
      rwyLightMat.opacity = boost * 0.92;
      taxiLightMat.opacity = boost * 0.85;
      terminalGlassMat.emissiveIntensity = 0.12 + nb * 1.35 + gb * 0.45;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
