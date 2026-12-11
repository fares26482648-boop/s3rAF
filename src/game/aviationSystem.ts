import * as THREE from 'three';
import {
  createAirlinerLiveryTexture,
  createEgyptianFlagTexture,
  createSoftGlowTexture,
} from './textures';

export interface AviationSystem {
  update: (dt: number, now: number, playerX: number, playerZ: number) => void;
  dispose: () => void;
}

interface FlyingPlane {
  group: THREE.Group;
  rotors: THREE.Object3D[];
  strobeLight: THREE.Sprite;
  navPort: THREE.Sprite;
  navStarboard: THREE.Sprite;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  altitude: number;
  altAmp: number;
  speedRad: number;
  phase: number;
  scale: number;
  phaseOffset: number;
  prevX: number;
  prevY: number;
  prevZ: number;
}

export function createAviationSystem(scene: THREE.Scene, anisotropy: number): AviationSystem {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const uFlagTime = { value: 0 };
  const softGlow = track(createSoftGlowTexture());

  const egyptAirTex = track(
    createAirlinerLiveryTexture('#f8fafc', '#0b3a75', 'EGYPTAIR · مصر للطيران', anisotropy)
  );
  const skylineAirTex = track(
    createAirlinerLiveryTexture('#f1f5f9', '#b91c1c', 'NILE JET · AIRLINES', anisotropy)
  );
  const flagPlaneBodyTex = track(
    createAirlinerLiveryTexture('#ffffff', '#ce1126', 'EGYPT · تحيا مصر', anisotropy)
  );
  const egyptFlagTex = track(createEgyptianFlagTexture(anisotropy));

  const whiteWingMat = track(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25, metalness: 0.35 }));
  const darkMetalMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 }));
  const cockpitMat = track(new THREE.MeshStandardMaterial({ color: 0x091322, roughness: 0.08, metalness: 0.9 }));
  const egyptFuselageMat = track(new THREE.MeshStandardMaterial({ map: egyptAirTex, roughness: 0.24, metalness: 0.28 }));
  const redFuselageMat = track(new THREE.MeshStandardMaterial({ map: skylineAirTex, roughness: 0.26, metalness: 0.28 }));
  const flagFuselageMat = track(new THREE.MeshStandardMaterial({ map: flagPlaneBodyTex, roughness: 0.22, metalness: 0.28 }));

  const blueTailMat = track(new THREE.MeshStandardMaterial({ color: 0x0b3a75, roughness: 0.25, metalness: 0.35 }));
  const redTailMat = track(new THREE.MeshStandardMaterial({ color: 0xce1126, roughness: 0.25, metalness: 0.3 }));
  const goldMat = track(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.24, metalness: 0.85 }));

  const contrailMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  // Shared Geometries for crisp performance across all sky aircraft
  const fuseGeo = track(new THREE.CylinderGeometry(1.75, 1.75, 22, 18));
  fuseGeo.rotateX(Math.PI / 2);
  const noseGeo = track(new THREE.SphereGeometry(1.75, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5));
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1, 1.0, 2.35);
  const tailConeGeo = track(new THREE.ConeGeometry(1.74, 6.4, 16));
  tailConeGeo.rotateX(Math.PI / 2);
  const cockpitGeo = track(new THREE.CylinderGeometry(1.36, 1.6, 1.35, 14, 1, false, -0.95, 1.9));
  cockpitGeo.rotateX(Math.PI / 2);

  const wingShapeR = new THREE.Shape();
  wingShapeR.moveTo(0, -2.4);
  wingShapeR.lineTo(14.8, 4.6);
  wingShapeR.lineTo(14.8, 6.7);
  wingShapeR.lineTo(0, 3.0);
  wingShapeR.closePath();
  const wingGeoR = track(
    new THREE.ExtrudeGeometry(wingShapeR, {
      depth: 0.32,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 1,
    })
  );
  wingGeoR.rotateX(Math.PI / 2);

  const wingShapeL = new THREE.Shape();
  wingShapeL.moveTo(0, -2.4);
  wingShapeL.lineTo(-14.8, 4.6);
  wingShapeL.lineTo(-14.8, 6.7);
  wingShapeL.lineTo(0, 3.0);
  wingShapeL.closePath();
  const wingGeoL = track(
    new THREE.ExtrudeGeometry(wingShapeL, {
      depth: 0.32,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 1,
    })
  );
  wingGeoL.rotateX(Math.PI / 2);

  const nacelleGeo = track(new THREE.CylinderGeometry(0.9, 0.82, 3.8, 14));
  nacelleGeo.rotateX(Math.PI / 2);
  const fanBladeGeo = track(new THREE.BoxGeometry(1.42, 0.22, 0.08));
  const hStabGeo = track(new THREE.BoxGeometry(5.6, 0.18, 2.1));

  const vTailShape = new THREE.Shape();
  vTailShape.moveTo(0, 0);
  vTailShape.lineTo(4.2, 0);
  vTailShape.lineTo(6.1, 6.2);
  vTailShape.lineTo(3.3, 6.2);
  vTailShape.closePath();
  const vTailGeo = track(
    new THREE.ExtrudeGeometry(vTailShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 1,
    })
  );
  vTailGeo.rotateY(-Math.PI / 2);

  const buildJetMesh = (isFlagCarrier: boolean, redVariant: boolean, withContrails: boolean) => {
    const group = new THREE.Group();
    const rotors: THREE.Object3D[] = [];

    const fMat = isFlagCarrier ? flagFuselageMat : redVariant ? redFuselageMat : egyptFuselageMat;
    const tMat = isFlagCarrier || redVariant ? redTailMat : blueTailMat;

    const body = new THREE.Mesh(fuseGeo, fMat);
    group.add(body);

    const nose = new THREE.Mesh(noseGeo, whiteWingMat);
    nose.position.set(0, -0.05, -11.0);
    group.add(nose);

    const tail = new THREE.Mesh(tailConeGeo, whiteWingMat);
    tail.position.set(0, 0.2, 14.1);
    group.add(tail);

    const visor = new THREE.Mesh(cockpitGeo, cockpitMat);
    visor.position.set(0, 0.42, -11.4);
    group.add(visor);

    const wingR = new THREE.Mesh(wingGeoR, whiteWingMat);
    wingR.position.set(1.4, -0.35, 0.2);
    wingR.rotation.z = 0.045;
    group.add(wingR);

    const wingL = new THREE.Mesh(wingGeoL, whiteWingMat);
    wingL.position.set(-1.4, -0.35, 0.2);
    wingL.rotation.z = -0.045;
    group.add(wingL);

    for (const s of [-1, 1]) {
      const winglet = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 1.75, 1.85)), tMat);
      winglet.position.set(s * 16.0, 0.85, 5.6);
      winglet.rotation.z = -s * 0.22;
      winglet.rotation.x = 0.25;
      group.add(winglet);

      const nac = new THREE.Mesh(nacelleGeo, whiteWingMat);
      nac.position.set(s * 5.6, -1.15, -0.4);
      group.add(nac);

      const fan = new THREE.Group();
      fan.position.set(s * 5.6, -1.15, -2.35);
      const b1 = new THREE.Mesh(fanBladeGeo, darkMetalMat);
      const b2 = new THREE.Mesh(fanBladeGeo, darkMetalMat);
      b2.rotation.z = Math.PI / 2;
      fan.add(b1, b2);
      group.add(fan);
      rotors.push(fan);

      const hStab = new THREE.Mesh(hStabGeo, whiteWingMat);
      hStab.position.set(s * 3.1, 0.45, 13.4);
      hStab.rotation.y = -s * 0.42;
      group.add(hStab);

      if (withContrails) {
        const trailGeo = track(new THREE.PlaneGeometry(0.95, 52));
        trailGeo.rotateX(-Math.PI / 2);
        const trail = new THREE.Mesh(trailGeo, contrailMat);
        trail.position.set(s * 5.6, -1.15, 29.0);
        group.add(trail);
      }
    }

    const vTail = new THREE.Mesh(vTailGeo, tMat);
    vTail.position.set(0.14, 1.05, 9.8);
    group.add(vTail);

    const strobeLight = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: softGlow,
          color: 0xffffff,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    strobeLight.position.set(0, 7.3, 14.8);
    strobeLight.scale.set(5.5, 5.5, 1);
    group.add(strobeLight);

    const navPort = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: softGlow,
          color: 0xff2222,
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    navPort.position.set(-16.2, 1.0, 5.8);
    navPort.scale.set(4.5, 4.5, 1);
    group.add(navPort);

    const navStarboard = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: softGlow,
          color: 0x22ff55,
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    navStarboard.position.set(16.2, 1.0, 5.8);
    navStarboard.scale.set(4.5, 4.5, 1);
    group.add(navStarboard);

    return { group, rotors, strobeLight, navPort, navStarboard };
  };

  // Build Animated Waving 3D Egyptian Flag Banner towed behind the dedicated Egypt Plane
  const egyptFlagPlane = buildJetMesh(true, false, false);
  const flagBannerGroup = new THREE.Group();
  // Tow cable + spreader mast behind aircraft tail (+Z)
  const towCable = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.08, 0.08, 16, 6)),
    goldMat
  );
  towCable.rotation.x = Math.PI / 2;
  towCable.position.set(0, 0.1, 24.5);
  flagBannerGroup.add(towCable);

  const spreaderPole = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.16, 0.16, 21, 8)),
    goldMat
  );
  spreaderPole.position.set(0, 0.1, 32.5);
  flagBannerGroup.add(spreaderPole);

  // Double-sided high-segment cloth banner so waving Egyptian flag is readable from both sides!
  const flagGeo = track(new THREE.PlaneGeometry(34, 20.5, 28, 8));
  // Align plane along +Z trailing away from spreader pole at z = 32.5 .. 66.5
  flagGeo.rotateY(Math.PI / 2);
  flagGeo.translate(0, 0.1, 49.5);

  const flagMat = track(
    new THREE.MeshStandardMaterial({
      map: egyptFlagTex,
      roughness: 0.56,
      metalness: 0.04,
      side: THREE.DoubleSide,
      emissive: 0xffffff,
      emissiveMap: egyptFlagTex,
      emissiveIntensity: 0.24,
    })
  );
  flagMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlagTime = uFlagTime;
    shader.vertexShader =
      'uniform float uFlagTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float distFromMast = clamp(1.0 - uv.x, 0.0, 1.0);
         float wave1 = sin(distFromMast * 9.5 - uFlagTime * 5.2) * 2.1;
         float wave2 = cos(distFromMast * 17.0 - uFlagTime * 7.8 + uv.y * 2.4) * 0.65;
         transformed.x += (wave1 + wave2) * pow(distFromMast, 0.72);
         transformed.y += sin(distFromMast * 7.5 - uFlagTime * 4.2) * 0.65 * distFromMast;`
      );
  };
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagBannerGroup.add(flagMesh);
  egyptFlagPlane.group.add(flagBannerGroup);
  egyptFlagPlane.group.scale.setScalar(1.12);
  scene.add(egyptFlagPlane.group);

  const planes: FlyingPlane[] = [
    // Dedicated Egyptian Flag Banner Plane circling prominently over Cairo, Cairo Tower, Giza Pyramids & Cairo Airport!
    {
      ...egyptFlagPlane,
      centerX: -120,
      centerZ: -860,
      radiusX: 1120,
      radiusZ: 680,
      altitude: 86,
      altAmp: 10,
      speedRad: 0.058,
      phase: 0.25,
      scale: 1.12,
      phaseOffset: 0,
      prevX: 0,
      prevY: 86,
      prevZ: 0,
    },
  ];

  // Commercial & Cargo Sky Corridors across Egypt, Sudan & Libya
  const skyRoutes: {
    cx: number;
    cz: number;
    rx: number;
    rz: number;
    alt: number;
    spd: number;
    phase: number;
    scale: number;
    red: boolean;
  }[] = [
    { cx: 520, cz: -880, rx: 1450, rz: 960, alt: 165, spd: 0.064, phase: 1.1, scale: 1.0, red: false },
    { cx: 280, cz: -1950, rx: 1700, rz: 1350, alt: 235, spd: -0.048, phase: 2.4, scale: 1.05, red: true },
    { cx: -1650, cz: -3280, rx: 1200, rz: 760, alt: 155, spd: 0.068, phase: 0.4, scale: 0.95, red: false },
    { cx: 2950, cz: -1250, rx: 1150, rz: 820, alt: 160, spd: -0.065, phase: 3.8, scale: 0.96, red: true },
    { cx: 260, cz: 2200, rx: 1100, rz: 1950, alt: 255, spd: 0.044, phase: 4.5, scale: 1.08, red: false },
    { cx: 740, cz: 8220, rx: 1350, rz: 950, alt: 175, spd: 0.062, phase: 1.9, scale: 1.0, red: false },
    { cx: -9450, cz: -3180, rx: 1300, rz: 840, alt: 170, spd: -0.062, phase: 5.1, scale: 1.0, red: true },
    { cx: -6980, cz: -3120, rx: 1200, rz: 860, alt: 190, spd: 0.056, phase: 2.8, scale: 0.98, red: false },
    // Continental African Aviation Corridors
    { cx: -17150, cz: -2950, rx: 1400, rz: 960, alt: 185, spd: 0.058, phase: 0.9, scale: 1.04, red: false },
    { cx: -13900, cz: -3550, rx: 1350, rz: 880, alt: 175, spd: -0.06, phase: 3.1, scale: 1.0, red: true },
    { cx: -19450, cz: 5600, rx: 1250, rz: 920, alt: 170, spd: 0.062, phase: 2.2, scale: 0.98, red: false },
    { cx: -10550, cz: 8980, rx: 1450, rz: 980, alt: 185, spd: -0.056, phase: 4.3, scale: 1.05, red: true },
    { cx: 3400, cz: 12800, rx: 1600, rz: 1900, alt: 225, spd: 0.048, phase: 1.4, scale: 1.08, red: false },
    { cx: -2450, cz: 23900, rx: 1800, rz: 1500, alt: 215, spd: -0.05, phase: 5.4, scale: 1.06, red: true },
  ];

  skyRoutes.forEach((rt, idx) => {
    const jet = buildJetMesh(false, rt.red, true);
    jet.group.scale.setScalar(rt.scale);
    scene.add(jet.group);
    planes.push({
      ...jet,
      centerX: rt.cx,
      centerZ: rt.cz,
      radiusX: rt.rx,
      radiusZ: rt.rz,
      altitude: rt.alt,
      altAmp: 18,
      speedRad: rt.spd,
      phase: rt.phase,
      scale: rt.scale,
      phaseOffset: idx * 1.37,
      prevX: rt.cx + Math.cos(rt.phase) * rt.rx,
      prevY: rt.alt,
      prevZ: rt.cz + Math.sin(rt.phase) * rt.rz,
    });
  });

  // Initialize starting positions/headings cleanly
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    const ang = p.phase;
    const x = p.centerX + Math.cos(ang) * p.radiusX;
    const z = p.centerZ + Math.sin(ang) * p.radiusZ;
    const y = p.altitude + Math.sin(ang * 2) * p.altAmp;
    p.prevX = x - Math.sin(ang) * -p.radiusX * p.speedRad * 0.1;
    p.prevY = y;
    p.prevZ = z + Math.cos(ang) * -p.radiusZ * p.speedRad * 0.1;
    p.group.position.set(x, y, z);
  }

  return {
    update: (dt: number, now: number, playerX: number, playerZ: number) => {
      uFlagTime.value = now;

      for (let i = 0; i < planes.length; i++) {
        const pl = planes[i];
        const ang = pl.phase + now * pl.speedRad;
        const nx = pl.centerX + Math.cos(ang) * pl.radiusX;
        const nz = pl.centerZ + Math.sin(ang) * pl.radiusZ;
        const ny = pl.altitude + Math.sin(ang * 2 + pl.phaseOffset) * pl.altAmp;

        const vx = nx - pl.prevX;
        const vy = ny - pl.prevY;
        const vz = nz - pl.prevZ;
        pl.prevX = nx;
        pl.prevY = ny;
        pl.prevZ = nz;

        pl.group.position.set(nx, ny, nz);

        // Nose points toward -Z in local space
        const hLen = Math.hypot(vx, vz) || 1;
        const yaw = Math.atan2(-vx, -vz);
        const pitch = Math.atan2(vy, hLen) * 0.75;
        const bank = (pl.speedRad > 0 ? -0.22 : 0.22) * (i === 0 ? 0.65 : 1.0);
        pl.group.rotation.order = 'YXZ';
        pl.group.rotation.set(pitch, yaw, bank);

        // Visibility optimization for distant planes while keeping Egypt Flag Plane visible across Cairo/Giza/Delta!
        const distSq = (nx - playerX) * (nx - playerX) + (nz - playerZ) * (nz - playerZ);
        const visRangeSq = i === 0 ? 4800 * 4800 : 4200 * 4200;
        pl.group.visible = distSq < visRangeSq;

        if (pl.group.visible) {
          for (let ri = 0; ri < pl.rotors.length; ri++) {
            pl.rotors[ri].rotation.z += dt * 32;
          }
          const pulse = Math.sin(now * 6.5 + pl.phaseOffset) > 0.72;
          (pl.strobeLight.material as THREE.SpriteMaterial).opacity = pulse ? 1.0 : 0.08;
        }
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
