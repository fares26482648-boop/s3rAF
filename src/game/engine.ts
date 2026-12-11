import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CARS_CATALOG } from './carsCatalog';
import {
  CarSpec,
  CameraMode,
  ControlInputs,
  GraphicsSettings,
  HudState,
  RaceStatus,
} from './types';
import {
  createReflectionEnvTexture,
  createSoftGlowTexture,
  DynamicDashboardCluster,
} from './textures';
import {
  buildDetailedCar,
  BuiltCar,
  CAR_SCALE,
  createSharedCarAssets,
  disposeSharedCarAssets,
  LONG_STRETCH,
  setSharedCarEnvMap,
} from './carBuilder';
import { SkyCloudSystem } from './skySystem';
import { buildCityWorld, BuildingCollider, CityWorld } from './cityBuilder';
import { buildHeavyTruck, buildMediumCargoTruck } from './truckBuilder';
import { createWorldLifeSystem, WorldLifeSystem } from './worldLife';
import { AviationSystem, createAviationSystem } from './aviationSystem';
import {
  AIRPORTS,
  BORDER_LINE_Z,
  CONGESTION_ZONES,
  distToSegment,
  EGYPT_GOVERNORATES,
  EGYPT_LIBYA_BORDER_X,
  EGYPT_ROADS,
  evalFlyoverDeckY,
  getBlueNileCenterX,
  getCongestionAt,
  getEgyptTerrainHeight,
  getLocationLabelAr,
  getMinRoadDistance,
  getNileCenterX,
  getRoadElevationAt,
  getWhiteNileCenterX,
  isWaterAt,
  PLAY_MAX_X,
  PLAY_MAX_Z,
  PLAY_MIN_X,
  PLAY_MIN_Z,
  RING_FLYOVERS,
  STREET_RACE_END_Z,
  STREET_RACE_START_Z,
  STREET_RACE_X,
  WORLD_MAX_X,
  WORLD_MAX_Z,
  WORLD_MIN_X,
  WORLD_MIN_Z,
} from './egyptData';
import { SkidMarkSystem } from './skidMarks';
import { RacingAudioEngine } from './audio';

const CinematicPostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSpeedFactor: { value: 0.0 },
    uNitro: { value: 0.0 },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.7) },
    uSunVisible: { value: 0.0 },
    uAoStrength: { value: 1.0 },
    uImpactFlash: { value: 0.0 },
    uRadarFlash: { value: 0.0 },
    uColorBoost: { value: 1.0 },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uSharpness: { value: 0.46 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSpeedFactor;
    uniform float uNitro;
    uniform vec2 uSunScreenPos;
    uniform float uSunVisible;
    uniform float uAoStrength;
    uniform float uImpactFlash;
    uniform float uRadarFlash;
    uniform float uColorBoost;
    uniform vec2 uResolution;
    uniform float uSharpness;
    varying vec2 vUv;

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);
      float blurAmt = (uSpeedFactor * 0.022 + uNitro * 0.013) * smoothstep(0.18, 0.75, dist);
      float chroma = (uSpeedFactor * 0.0024 + uNitro * 0.0034) * smoothstep(0.24, 0.92, dist);
      vec3 col;
      if (blurAmt < 0.0005) {
        if (chroma > 0.00015) {
          col.r = texture2D(tDiffuse, vUv + dir * chroma).r;
          col.g = texture2D(tDiffuse, vUv).g;
          col.b = texture2D(tDiffuse, vUv - dir * chroma).b;
        } else {
          col = texture2D(tDiffuse, vUv).rgb;
        }
        if (uSharpness > 0.01) {
          vec2 px = 1.0 / max(uResolution, vec2(1.0));
          vec3 blurAvg = (
            texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb +
            texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb +
            texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb +
            texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb
          ) * 0.25;
          col = max(col + (col - blurAvg) * uSharpness, vec3(0.0));
        }
      } else {
        col = vec3(0.0);
        for (int i = 0; i < 6; i++) {
          float t = float(i) / 5.0 - 0.5;
          vec2 uvM = vUv + dir * (t * blurAmt);
          if (chroma > 0.0002) {
            col.r += texture2D(tDiffuse, uvM + dir * chroma).r;
            col.g += texture2D(tDiffuse, uvM).g;
            col.b += texture2D(tDiffuse, uvM - dir * chroma).b;
          } else {
            col += texture2D(tDiffuse, uvM).rgb;
          }
        }
        col /= 6.0;
      }

      // Natural photographic color balance & highlight-preserving filmic contrast
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float sat = (maxC - minC) / max(maxC, 0.001);
      col = mix(vec3(luma), col, mix(1.0, 1.06 + (1.0 - sat) * 0.06, uColorBoost));
      float contrastBoost = 1.02 + uAoStrength * 0.025;
      col = max((col - 0.5) * contrastBoost + 0.5, vec3(0.0));

      // Clean subtle optical sun glare without harsh daytime washout
      if (uSunVisible > 0.005) {
        vec2 sunDiff = (vUv - uSunScreenPos) * vec2(1.55, 1.0);
        float sunDist = length(sunDiff);
        float sunCore = exp(-sunDist * 5.0) * 0.062 * uSunVisible;
        col += vec3(1.0, 0.89, 0.72) * sunCore;
      }

      // Impact flash, Speed Radar camera flash & subtle corner depth framing
      col = mix(col, col + vec3(0.24, 0.16, 0.08), uImpactFlash * 0.3);
      col = mix(col, vec3(0.95, 0.98, 1.0), clamp(uRadarFlash * 0.65, 0.0, 0.65));
      float vig = 1.0 - smoothstep(0.55, 1.02, dist) * (0.08 + uAoStrength * 0.07);
      gl_FragColor = vec4(max(col * vig, 0.0), 1.0);
    }
  `,
};

const CAMERA_LABELS = ['كاميرا مطاردة', 'كاميرا أمامية', 'كاميرا داخلية', 'كاميرا سينمائية'];

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

interface RivalEntity {
  spec: CarSpec;
  car: BuiltCar;
  x0: number;
  baseSpeed: number;
  v: number;
  vxOff: number;
  spin: number;
  heading: number;
  steer: number;
  pitch: number;
  roll: number;
}

interface TrafficEntity {
  spec: CarSpec;
  car: BuiltCar;
  sp: number;
  curSpeed: number;
  d: 1 | -1;
  roadIdx: number;
  t: number;
  laneTrack: 0 | 1;
  isPolice: boolean;
  isTruck?: boolean;
  halfW?: number;
  halfL?: number;
  wheelR?: number;
  pursuing?: boolean;
  heading: number;
  targetHeading: number;
  steer: number;
  pitch: number;
  roll: number;
  braking: boolean;
  turnCooldown: number;
  ready: boolean;
  knockVx: number;
  knockVz: number;
  spin: number;
  spinVel: number;
}

interface RoadGraphEntry {
  length: number;
  ux: number;
  uz: number;
  end0Neighbors: number[];
  end1Neighbors: number[];
}

const ROAD_GRAPH: RoadGraphEntry[] = (() => {
  const entries: RoadGraphEntry[] = EGYPT_ROADS.map((r) => {
    const dx = r.x2 - r.x1;
    const dz = r.z2 - r.z1;
    const length = Math.max(1, Math.hypot(dx, dz));
    return {
      length,
      ux: dx / length,
      uz: dz / length,
      end0Neighbors: [],
      end1Neighbors: [],
    };
  });
  for (let i = 0; i < EGYPT_ROADS.length; i++) {
    const a = EGYPT_ROADS[i];
    for (let j = 0; j < EGYPT_ROADS.length; j++) {
      if (i === j) continue;
      const b = EGYPT_ROADS[j];
      const d0 = Math.min(Math.hypot(a.x1 - b.x1, a.z1 - b.z1), Math.hypot(a.x1 - b.x2, a.z1 - b.z2));
      const d1 = Math.min(Math.hypot(a.x2 - b.x1, a.z2 - b.z1), Math.hypot(a.x2 - b.x2, a.z2 - b.z2));
      if (d0 < 40) entries[i].end0Neighbors.push(j);
      if (d1 < 40) entries[i].end1Neighbors.push(j);
    }
  }
  return entries;
})();

export class FaresRacingEngine {
  private container: HTMLElement;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private minimapBase: HTMLCanvasElement;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private cam: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private composerRT: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private motionBlurPass: ShaderPass | null = null;
  private isSoftwareGl: boolean;
  private anisotropy: number;

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private impactLight: THREE.PointLight;
  private skySystem!: SkyCloudSystem;
  private envDayTex: THREE.Texture | null = null;
  private envGoldenTex: THREE.Texture | null = null;
  private envNightTex: THREE.Texture | null = null;
  private envTex: THREE.Texture | null = null;
  private activeEnvBand: 'day' | 'golden' | 'night' | '' = '';
  private pmrem: THREE.PMREMGenerator;

  private city!: CityWorld;
  private worldLife: WorldLifeSystem | null = null;
  private aviationSystem: AviationSystem | null = null;
  private skidMarks!: SkidMarkSystem;
  private carAssets!: ReturnType<typeof createSharedCarAssets>;
  private dashCluster!: DynamicDashboardCluster;
  private audio = new RacingAudioEngine();
  private fxSparks: THREE.Sprite[] = [];
  private fxSmoke: THREE.Sprite[] = [];
  private fxExhaust: THREE.Sprite[] = [];
  private fxWake: THREE.Sprite[] = [];
  private smokeTimer = 0;
  private exhaustSmokeTimer = 0;
  private wakeTimer = 0;

  private playerSpec: CarSpec = CARS_CATALOG[0];
  private playerRearTipDist = 2.75;
  private playerColor: string = CARS_CATALOG[0].defaultColor;
  private playerRimFinish: 'silver' | 'black' | 'gold' = 'silver';
  private playerCar!: BuiltCar;

  private rivals: RivalEntity[] = [];
  private traffic: TrafficEntity[] = [];

  private settings: GraphicsSettings;
  private inputs: ControlInputs = {
    gas: false,
    brake: false,
    left: false,
    right: false,
    hb: false,
    nitro: false,
    wheelAngle: 0,
    wheelDragging: false,
  };

  // Physics & Game state
  private raceStatus: RaceStatus = 'free';
  private cd = 0;
  private raceTimer = 0;
  private finTimer = 0;
  private bestRaceTime: number | null = null;
  private vx = 0;
  private vz = 0;
  private heading = 0;
  private steer = 0;
  private nitro = 100;
  private fuel = 100;
  private lowFuelWarnAt = -12;
  private outOfFuelWarnAt = -12;
  private lastRefuelToastAt = -10;
  private checkpointCooldowns = new Map<number, number>();
  private wantedLevel = 0;
  private pursuitTimer = 0;
  private pursuitCount = 0;
  private radarSpeedKmh = 0;
  private radarFlash = 0;
  private lastCrashPursuitAt = -20;
  private lastBorderBannerAt = -25;
  private lastLibyaBorderBannerAt = -25;
  private dayPhase = 0.66; // Automatic full 24h cycle (~3m40s per full day)
  private dayCycleNightBlend = 0;
  private dayCycleGoldenBlend = 0.4;
  private cruiseActive = false;
  private cruiseTargetMs = 0;
  private pitch = 0;
  private pitchVel = 0;
  private roll = 0;
  private rollVel = 0;
  private heave = 0;
  private heaveVel = 0;
  private visualRideY = 0;
  private prevRideBaseY = 0;
  private brakeHeat = 0;
  private suspOffsets = [0, 0, 0, 0];
  private camHeading = 0;
  private rpm = 900;
  private vf = 0;
  private prevAccel = 0;
  private prevGear: string | number = 1;
  private prevGas = false;
  private backfireTimer = 0;
  private shiftKick = 0;
  private impactFlash = 0;
  private angularVel = 0;
  private yawRate = 0;
  private reverseHoldTimer = 0;
  private shake = 0;
  private lastHitTime = -9;
  private lastImpactSoundTime = -9;
  private lastScrapeTime = -9;
  private camMode: CameraMode = 0;
  private snapCam = true;
  private toastText = '';
  private toastUntil = 0;

  private lastFrameMs = performance.now();
  private elapsedSec = 0;
  private contextLost = false;
  private frameId = 0;
  private destroyed = false;
  private onHudUpdate: (hud: HudState) => void;
  private lastHudEmit = 0;
  private lastMinimapDraw = 0;

  // Reusable math vectors & scratch objects (zero GC in loop)
  private _v3a = new THREE.Vector3();
  private _v3b = new THREE.Vector3();
  private _sunDir = new THREE.Vector3(240, 240, -210).normalize();
  private _q1 = new THREE.Quaternion();
  private _cDayHemiSky = new THREE.Color(0x9fd0f8);
  private _cDayHemiGnd = new THREE.Color(0x5c584e);
  private _cDaySun = new THREE.Color(0xfff8ec);
  private _cDayRim = new THREE.Color(0xa8d2f8);
  private _cGoldHemiSky = new THREE.Color(0x9bb7dc);
  private _cGoldHemiGnd = new THREE.Color(0x56483b);
  private _cGoldSun = new THREE.Color(0xffdca8);
  private _cGoldRim = new THREE.Color(0x96bde6);
  private _cNightHemiSky = new THREE.Color(0x405a82);
  private _cNightHemiGnd = new THREE.Color(0x141820);
  private _cNightSun = new THREE.Color(0xb8d0ee);
  private _cNightRim = new THREE.Color(0x5288c4);
  private seenBuildings = new Set<object>();
  private safePx = 152;
  private safePz = -880;

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private onContextRestored = () => {
    this.contextLost = false;
    if (!this.destroyed) {
      this.lastFrameMs = performance.now();
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public static async create(
    container: HTMLElement,
    initialCarId: string,
    initialColor: string | undefined,
    initialSettings: GraphicsSettings,
    bestRaceTime: number | null,
    onHudUpdate: (hud: HudState) => void,
    initialRimFinish: 'silver' | 'black' | 'gold' = 'silver',
    onProgress?: (pct: number, stageAr: string) => void,
    isAborted?: () => boolean
  ): Promise<FaresRacingEngine> {
    const engine = new FaresRacingEngine(
      container,
      initialSettings,
      bestRaceTime,
      onHudUpdate,
      initialRimFinish
    );
    await engine.initAsync(initialCarId, initialColor, onProgress, isAborted);
    return engine;
  }

  private constructor(
    container: HTMLElement,
    initialSettings: GraphicsSettings,
    bestRaceTime: number | null,
    onHudUpdate: (hud: HudState) => void,
    initialRimFinish: 'silver' | 'black' | 'gold' = 'silver'
  ) {
    this.container = container;
    this.playerRimFinish = initialRimFinish;
    this.settings = { ...initialSettings };
    this.bestRaceTime = bestRaceTime;
    this.onHudUpdate = onHudUpdate;

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      this.renderer = new THREE.WebGLRenderer({
        antialias: false,
        powerPreference: 'default',
      });
    }

    // Detect software WebGL directly from the active context without allocating/losing a throwaway context
    this.isSoftwareGl = (() => {
      try {
        const gl = this.renderer.getContext();
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyRendererQuality();
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);

    this.scene = new THREE.Scene();
    const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
    this.cam = new THREE.PerspectiveCamera(62, aspect, 0.14, 9200);
    this.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    // Lighting rig (Balanced daylight sun + sky fill so noon never feels glaring)
    this.hemiLight = new THREE.HemisphereLight(0xb9a6d8, 0x6b5a4a, 0.86);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(0xffc88a, 2.0);
    this.sunLight.castShadow = true;
    const glMaxTex = this.renderer.capabilities.maxTextureSize || 2048;
    const ultraShadow = glMaxTex >= 4096 ? 4096 : glMaxTex >= 2048 ? 2048 : 1024;
    const highShadow = glMaxTex >= 2048 ? 2048 : 1024;
    const initShadowRes = this.isSoftwareGl
      ? 1024
      : this.settings.quality === 'ultra'
      ? ultraShadow
      : this.settings.quality === 'high'
      ? highShadow
      : 1024;
    this.sunLight.shadow.mapSize.set(initShadowRes, initShadowRes);
    Object.assign(this.sunLight.shadow.camera, {
      left: -34,
      right: 34,
      top: 34,
      bottom: -34,
      near: 40,
      far: 950,
    });
    this.sunLight.shadow.radius = 1.45;
    this.sunLight.shadow.bias = -0.00018;
    this.sunLight.shadow.normalBias = 0.014;
    this.scene.add(this.sunLight, this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x8ec8ff, 0.42);
    this.scene.add(this.rimLight, this.rimLight.target);

    this.impactLight = new THREE.PointLight(0xff8c28, 0, 18, 1.8);
    this.scene.add(this.impactLight);

    this.minimapBase = document.createElement('canvas');
    this.minimapBase.width = 140;
    this.minimapBase.height = 140;
  }

  private async initAsync(
    initialCarId: string,
    initialColor: string | undefined,
    onProgress?: (pct: number, stageAr: string) => void,
    isAborted?: () => boolean
  ) {
    const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

    onProgress?.(10, 'جاري تهيئة السماء التلقائية والسحاب والمؤثرات الجوية...');
    await yieldFrame();
    if (this.destroyed || isAborted?.()) return;

    const softGlow = createSoftGlowTexture();
    this.carAssets = createSharedCarAssets(this.anisotropy);
    this.dashCluster = new DynamicDashboardCluster(this.anisotropy);
    this.scene.background = new THREE.Color(0xdcd0be);
    this.scene.fog = new THREE.Fog(0xdcd0be, 460, 5200);
    this.skySystem = new SkyCloudSystem(this.scene, this.dayPhase);
    this.bakeEnvironmentMaps();
    this.updateDayNightCycle(this.dayPhase);

    onProgress?.(32, 'جاري بناء خريطة قارة أفريقيا الكاملة (54 دولة) والطرق الدولية...');
    await yieldFrame();
    if (this.destroyed || isAborted?.()) return;

    const findCar = (id: string) => CARS_CATALOG.find((c) => c.id === id) || CARS_CATALOG[1];
    this.city = buildCityWorld(this.scene, softGlow, this.anisotropy, () =>
      buildDetailedCar(findCar('dodge_hellcat'), this.carAssets, {
        policeLivery: true,
        detailedInterior: false,
        withLights: false,
      })
    );
    const uniqueColliders = new Set<BuildingCollider>();
    for (const arr of Object.values(this.city.solids)) {
      for (const b of arr) uniqueColliders.add(b);
    }
    this.worldLife = createWorldLifeSystem(this.scene, Array.from(uniqueColliders));
    this.aviationSystem = createAviationSystem(this.scene, this.anisotropy);
    this.skidMarks = new SkidMarkSystem(this.scene);

    // Pooled 3D Collision Sparks (64) + Turbulent Tire Smoke (96) + Exhaust (44) + Wake (48)
    for (let i = 0; i < 64; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.carAssets.softGlowTex,
          color: i % 3 === 0 ? 0xffffff : i % 2 === 0 ? 0xff9e2c : 0xffe27a,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sp.visible = false;
      sp.userData = { life: 0, vel: new THREE.Vector3() };
      this.scene.add(sp);
      this.fxSparks.push(sp);
    }

    for (let i = 0; i < 96; i++) {
      const sm = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.carAssets.smokePuffTex,
          color: 0xd8dee6,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      sm.visible = false;
      sm.userData = { life: 0, vel: new THREE.Vector3(), baseScale: 1.5, rotSpeed: 0, maxOpacity: 0.44 };
      this.scene.add(sm);
      this.fxSmoke.push(sm);
    }

    for (let i = 0; i < 44; i++) {
      const ex = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.carAssets.smokePuffTex,
          color: 0xcbd4df,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      ex.visible = false;
      ex.userData = { life: 0, vel: new THREE.Vector3(), baseScale: 0.36, rotSpeed: 0, maxOpacity: 0.28 };
      this.scene.add(ex);
      this.fxExhaust.push(ex);
    }

    for (let i = 0; i < 48; i++) {
      const wk = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.carAssets.smokePuffTex,
          color: 0x9aa3ad,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      wk.visible = false;
      wk.userData = { life: 0, vel: new THREE.Vector3(), baseScale: 0.75 };
      this.scene.add(wk);
      this.fxWake.push(wk);
    }

    this.buildMinimapBase();

    onProgress?.(56, 'جاري تجهيز سيارتك الفائقة والمنافسين...');
    await yieldFrame();
    if (this.destroyed || isAborted?.()) return;

    const foundSpec = CARS_CATALOG.find((c) => c.id === initialCarId) || CARS_CATALOG[0];
    this.playerSpec = foundSpec;
    this.playerRearTipDist =
      (Math.max(...foundSpec.bodyProfile.map((pt) => pt[0])) * LONG_STRETCH + 0.04) * CAR_SCALE;
    this.playerColor = initialColor || foundSpec.defaultColor;
    this.playerCar = buildDetailedCar(this.playerSpec, this.carAssets, {
      colorHex: this.playerColor,
      detailedInterior: true,
      withLights: true,
      dashboardCluster: this.dashCluster,
      rimFinish: this.playerRimFinish,
    });
    this.playerCar.group.position.set(152, 0, -880);
    this.playerCar.setEnvMap(this.settings.reflections ? this.envTex : null);
    this.updateDayNightCycle(this.dayPhase);
    this.scene.add(this.playerCar.group);
    this.audio.setEngineType(this.playerSpec.engineType);

    const rivalSpecs = [
      findCar('ferrari_sf90'),
      findCar('porsche_gt3rs'),
      findCar('mercedes_amg_gt'),
      findCar('mclaren_765lt'),
    ];
    const rivalRims: ('silver' | 'black' | 'gold')[] = ['gold', 'black', 'silver', 'gold'];
    this.rivals = rivalSpecs.map((spec, idx) => {
      const car = buildDetailedCar(spec, this.carAssets, {
        colorHex: spec.defaultColor,
        detailedInterior: false,
        withLights: false,
        rimFinish: rivalRims[idx],
      });
      car.setEnvMap(this.settings.reflections ? this.envTex : null);
      car.group.visible = false;
      this.scene.add(car.group);
      return {
        spec,
        car,
        x0: [-5.4, -2.6, 2.6, 5.4][idx],
        baseSpeed: [46, 49, 52, 55][idx],
        v: 0,
        vxOff: 0,
        spin: 0,
        heading: 0,
        steer: 0,
        pitch: 0,
        roll: 0,
      };
    });

    // Spawn 108 Realistic Egyptian Vehicles: Heavy Semi-Trucks (تريلا), Medium Cargo Trucks (نقل جامبو),
    // Cairo White/Black Taxis, Fast Police Interceptors & City Supercars/Sedans
    const trafficSpecs = [
      findCar('bmw_m4'),
      findCar('nissan_gtr'),
      findCar('toyota_supra'),
      findCar('dodge_hellcat'),
      findCar('audi_r8'),
      findCar('mercedes_amg_gt'),
    ];
    const taxiSpecs = [findCar('bmw_m4'), findCar('mercedes_amg_gt'), findCar('dodge_hellcat')];
    const policeSpecs = [
      findCar('dodge_hellcat'),
      findCar('bmw_m4'),
      findCar('mercedes_amg_gt'),
      findCar('nissan_gtr'),
    ];
    const trafficPalette = [
      '#eef2f6',
      '#1c355e',
      '#147a5c',
      '#c98a2c',
      '#8a1c2b',
      '#36414f',
      '#171a21',
      '#d6dde6',
      '#9ca3af',
      '#3f6212',
    ];
    const trafficRims: ('silver' | 'black' | 'gold')[] = ['silver', 'black', 'gold'];

    const totalTraffic = 240;
    let heavyTruckCount = 0;
    let mediumTruckCount = 0;
    let taxiCount = 0;
    for (let batchStart = 0; batchStart < totalTraffic; batchStart += 24) {
      onProgress?.(68 + Math.round((batchStart / totalTraffic) * 24), 'جاري تشغيل حركة المرور والشرطة والتاكسي والنقل الثقيل...');
      await yieldFrame();
      if (this.destroyed || isAborted?.()) return;

      const batchEnd = Math.min(totalTraffic, batchStart + 24);
      for (let i = batchStart; i < batchEnd; i++) {
        const isPolice = i % 15 === 0; // 16 Police Interceptors
        const isHeavyTruck = !isPolice && i % 5 === 1 && heavyTruckCount < 42; // 42 Heavy 40ft Semi-Trucks
        const isMediumTruck = !isPolice && !isHeavyTruck && i % 5 === 2 && mediumTruckCount < 38; // 38 Egyptian Medium Cargo Trucks
        const isTaxi = !isPolice && !isHeavyTruck && !isMediumTruck && i % 6 === 3 && taxiCount < 30; // 30 Cairo White/Black Taxis
        const isTruck = isHeavyTruck || isMediumTruck;

        const tSpec = isPolice
          ? policeSpecs[Math.floor(i / 15) % policeSpecs.length]
          : isTaxi
          ? taxiSpecs[taxiCount % taxiSpecs.length]
          : trafficSpecs[i % trafficSpecs.length];

        if (isTaxi) taxiCount++;

        const car = isHeavyTruck
          ? buildHeavyTruck(this.carAssets, heavyTruckCount++, this.anisotropy)
          : isMediumTruck
          ? buildMediumCargoTruck(this.carAssets, mediumTruckCount++, this.anisotropy)
          : buildDetailedCar(tSpec, this.carAssets, {
              colorHex: isPolice ? '#f4f7fb' : isTaxi ? '#f8fafc' : trafficPalette[i % trafficPalette.length],
              detailedInterior: false,
              withLights: false,
              rimFinish: isPolice || isTaxi ? 'black' : trafficRims[i % trafficRims.length],
              policeLivery: isPolice,
              taxiLivery: isTaxi,
            });
        car.setEnvMap(this.settings.reflections ? this.envTex : null);
        this.scene.add(car.group);

        const baseSpd = isHeavyTruck
          ? 11 + Math.random() * 5
          : isMediumTruck
          ? 13 + Math.random() * 6
          : isPolice
          ? 12 + Math.random() * 5
          : isTaxi
          ? 14 + Math.random() * 7
          : 16 + Math.random() * 10;

        this.traffic.push({
          spec: tSpec,
          car,
          sp: baseSpd,
          curSpeed: baseSpd,
          d: 1,
          roadIdx: 0,
          t: 0.5,
          laneTrack: isTruck ? 1 : ((i % 2) as 0 | 1),
          isPolice,
          isTruck,
          halfW: isHeavyTruck ? 1.27 : isMediumTruck ? 1.09 : undefined,
          halfL: isHeavyTruck ? 7.45 : isMediumTruck ? 3.45 : undefined,
          wheelR: isHeavyTruck ? 0.52 : isMediumTruck ? 0.41 : undefined,
          pursuing: false,
          heading: 0,
          targetHeading: 0,
          steer: 0,
          pitch: 0,
          roll: 0,
          braking: false,
          turnCooldown: 0,
          ready: false,
          knockVx: 0,
          knockVz: 0,
          spin: 0,
          spinVel: 0,
        });
      }
    }

    onProgress?.(95, 'جاري تحسين الإضاءة والانطلاق...');
    await yieldFrame();
    if (this.destroyed || isAborted?.()) return;

    this.setupPostProcessing();
    this.cam.position.set(152, 2.2, -874.2);
    this.cam.lookAt(152, 0.85, -886);
    this.skySystem.update(0, this.cam.position);
    this.updateDayNightCycle(this.dayPhase);
    this.sunLight.position.set(152 + this._sunDir.x * 420, Math.max(85, this._sunDir.y * 420), -880 + this._sunDir.z * 420);
    this.sunLight.target.position.set(152, 0, -880);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cam);
    }

    onProgress?.(100, 'جاهز للانطلاق!');
    this.lastFrameMs = performance.now();
    this.frameId = requestAnimationFrame(this.tick);
  }

  private buildMinimapBase() {
    const mb = this.minimapBase.getContext('2d')!;
    const worldW = WORLD_MAX_X - WORLD_MIN_X;
    const worldH = WORLD_MAX_Z - WORLD_MIN_Z;
    const mmScaleX = 140 / worldW;
    const mmScaleZ = 140 / worldH;
    const toMMX = (x: number) => (x - WORLD_MIN_X) * mmScaleX;
    const toMMZ = (z: number) => (z - WORLD_MIN_Z) * mmScaleZ;

    // Paint physical geography of all 54 African countries, surrounding oceans, islands & biomes
    const stepPx = 1;
    for (let py = 0; py < 140; py += stepPx) {
      const wz = WORLD_MIN_Z + (py + 0.5) / mmScaleZ;
      for (let px = 0; px < 140; px += stepPx) {
        const wx = WORLD_MIN_X + (px + 0.5) / mmScaleX;
        if (isWaterAt(wx, wz)) {
          mb.fillStyle = '#0a587e';
        } else if (wx > 2050 && wz < -480) {
          mb.fillStyle = '#583b27'; // Sinai Mountains
        } else if (wx > -6750 && wx < -5450 && wz > -3550 && wz < -2550) {
          mb.fillStyle = '#25522c'; // Libya Jebel Akhdar
        } else if (wx < -11200 && wz < -900) {
          mb.fillStyle = '#2b5531'; // Maghreb Atlas & Mediterranean coast
        } else if (
          (wz < -1420 && wx > -960 && wx < 1120) ||
          (wz >= -1420 && wz <= 8100 && wx > -1500 && Math.abs(wx - getNileCenterX(wz)) < 190) ||
          (wz > 8100 &&
            wz < 11800 &&
            wx > -1500 &&
            (Math.abs(wx - getBlueNileCenterX(wz)) < 170 ||
              Math.abs(wx - getWhiteNileCenterX(wz)) < 170 ||
              (wx > getWhiteNileCenterX(wz) - 60 && wx < getBlueNileCenterX(wz) + 60 && wz < 10300)))
        ) {
          mb.fillStyle = '#1b4728'; // Nile Valley & Sudan Gezira
        } else if (wz >= 7400 && wz < 16400 && wx < 2200) {
          mb.fillStyle = wz > 9600 && wx > -9200 ? '#143f24' : '#214c2a'; // Congo Rainforest & West Africa Tropics
        } else if (wx >= 2200 && wz >= 8400 && wz < 18800) {
          mb.fillStyle = Math.hypot(wx - 3480, wz - 16550) < 420 ? '#94a3b8' : '#2d4e29'; // East African Highlands & Kilimanjaro
        } else if (wx > -5800 && wx < -1100 && wz >= 18600 && wz < 24200) {
          mb.fillStyle = '#5e3722'; // Namib & Kalahari Deserts
        } else if (wz >= 16400) {
          mb.fillStyle = '#2b472a'; // Southern Africa Savanna & Cape
        } else if (wz >= 5000 && wz < 7400) {
          mb.fillStyle = '#473d23'; // Sahel Belt
        } else {
          mb.fillStyle = '#3b2e1e'; // Sahara Desert
        }
        mb.fillRect(px, py, stepPx, stepPx);
      }
    }

    // Open Egypt–Libya–Sudan Core Border Lines
    const borderY = toMMZ(BORDER_LINE_Z);
    const libyaBorderX = toMMX(EGYPT_LIBYA_BORDER_X);
    mb.save();
    mb.strokeStyle = 'rgba(250, 204, 21, 0.55)';
    mb.lineWidth = 0.8;
    mb.setLineDash([3, 3]);
    mb.beginPath();
    mb.moveTo(toMMX(-11100), borderY);
    mb.lineTo(toMMX(3500), borderY);
    mb.moveTo(libyaBorderX, toMMZ(-3600));
    mb.lineTo(libyaBorderX, borderY);
    mb.stroke();
    mb.restore();

    // Draw all Trans-African, Egyptian, Sudanese & Libyan Highways
    for (const road of EGYPT_ROADS) {
      mb.strokeStyle =
        road.kind === 'coastal'
          ? '#67e8f9'
          : road.kind === 'express'
          ? '#facc15'
          : road.kind === 'urban'
          ? '#f8fafc'
          : '#94a3b8';
      mb.lineWidth = road.kind === 'express' || road.kind === 'coastal' ? 1.05 : 0.75;
      mb.beginPath();
      mb.moveTo(toMMX(road.x1), toMMZ(road.z1));
      mb.lineTo(toMMX(road.x2), toMMZ(road.z2));
      mb.stroke();
    }

    // All 54 African Countries City & Capital Dots
    for (const gov of EGYPT_GOVERNORATES) {
      mb.fillStyle =
        gov.hubKind === 'capital'
          ? '#38bdf8'
          : gov.country === 'sudan'
          ? '#fde047'
          : gov.country === 'libya'
          ? '#4ade80'
          : gov.country === 'africa'
          ? '#fb923c'
          : '#e2e8f0';
      mb.beginPath();
      mb.arc(toMMX(gov.x), toMMZ(gov.z), gov.hubKind === 'capital' ? 1.85 : 1.05, 0, Math.PI * 2);
      mb.fill();
    }

    // Iconic Continental Landmarks triangles
    mb.fillStyle = '#eab308';
    for (const [px, pz, pr] of [
      [-1540, -20, 3.0],
      [585, 6890, 2.7],
      [-9390, -3320, 2.7],
      [-17150, -2850, 2.8],
      [-19450, 5600, 2.7],
      [-10550, 8980, 2.8],
      [3480, 16550, 3.0],
      [-4150, 25150, 3.0],
    ]) {
      const mx = toMMX(px);
      const mz = toMMZ(pz);
      mb.beginPath();
      mb.moveTo(mx, mz - pr);
      mb.lineTo(mx + pr, mz + pr * 0.8);
      mb.lineTo(mx - pr, mz + pr * 0.8);
      mb.closePath();
      mb.fill();
    }

    // Street Race markers
    mb.fillStyle = '#ffffff';
    mb.fillRect(toMMX(STREET_RACE_X) - 4, toMMZ(STREET_RACE_END_Z) - 1, 8, 2);
    mb.fillStyle = '#4ade80';
    mb.fillRect(toMMX(STREET_RACE_X) - 4, toMMZ(STREET_RACE_START_Z) - 1, 8, 2);

    // Fuel Stations (emerald) & Police Checkpoints (red/blue)
    for (const fs of this.city.fuelStations) {
      const fx = toMMX(fs.x);
      const fz = toMMZ(fs.z);
      mb.fillStyle = '#10b981';
      mb.beginPath();
      mb.arc(fx, fz, 1.4, 0, Math.PI * 2);
      mb.fill();
    }
    for (const cp of this.city.checkpoints) {
      const cx = toMMX(cp.x);
      const cz = toMMZ(cp.z);
      mb.fillStyle = '#ef4444';
      mb.fillRect(cx - 1.4, cz - 0.9, 1.4, 1.8);
      mb.fillStyle = '#3b82f6';
      mb.fillRect(cx, cz - 0.9, 1.4, 1.8);
    }
    // Traffic Congestion Zones
    for (const cz of CONGESTION_ZONES) {
      const zx = toMMX(cz.x);
      const zz = toMMZ(cz.z);
      const zr = Math.max(1.8, cz.radius * mmScaleX);
      mb.fillStyle = 'rgba(245, 158, 11, 0.28)';
      mb.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      mb.lineWidth = 0.7;
      mb.beginPath();
      mb.arc(zx, zz, zr, 0, Math.PI * 2);
      mb.fill();
      mb.stroke();
    }

    // All 11 International Airports (Runway strip markers)
    for (const ap of AIRPORTS) {
      mb.save();
      mb.translate(toMMX(ap.x), toMMZ(ap.z));
      mb.rotate(-ap.rotY);
      mb.fillStyle = '#e2e8f0';
      mb.strokeStyle = '#38bdf8';
      mb.lineWidth = 0.8;
      mb.fillRect(-0.9, -2.6, 1.8, 5.2);
      mb.strokeRect(-0.9, -2.6, 1.8, 5.2);
      mb.restore();
    }
  }

  private applyRendererQuality() {
    const q = this.settings.quality;
    const maxPr = q === 'low' ? 1 : q === 'medium' ? 1.3 : q === 'high' ? 1.75 : 2.25;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, maxPr));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.settings.shadows && q !== 'low';
    if (this.sunLight) {
      const glMaxTex = this.renderer.capabilities.maxTextureSize || 2048;
      const ultraShadow = glMaxTex >= 4096 ? 4096 : glMaxTex >= 2048 ? 2048 : 1024;
      const highShadow = glMaxTex >= 2048 ? 2048 : 1024;
      const shadowRes = this.isSoftwareGl
        ? 1024
        : q === 'ultra'
        ? ultraShadow
        : q === 'high'
        ? highShadow
        : 1024;
      if (this.sunLight.shadow.mapSize.x !== shadowRes) {
        this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }
  }

  private setupPostProcessing() {
    this.composerRT?.dispose();
    this.composer?.dispose();
    this.composerRT = null;
    this.composer = null;
    this.bloomPass = null;
    this.motionBlurPass = null;

    const q = this.settings.quality;
    if (this.isSoftwareGl || q === 'low') {
      return;
    }
    const gl = this.renderer.getContext();
    const supportsHalfFloatRT = Boolean(
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    );
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const pr = this.renderer.getPixelRatio();
    const rw = Math.max(1, Math.floor(w * pr));
    const rh = Math.max(1, Math.floor(h * pr));
    const rt = new THREE.WebGLRenderTarget(rw, rh, {
      type: supportsHalfFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: 0,
    });
    this.composerRT = rt;

    const composer = new EffectComposer(this.renderer, rt);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    composer.addPass(new RenderPass(this.scene, this.cam));

    if (q === 'high' || q === 'ultra') {
      const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), q === 'ultra' ? 0.14 : 0.10, 0.36, 0.98);
      composer.addPass(bloom);
      this.bloomPass = bloom;
    }

    const motionBlur = new ShaderPass(CinematicPostShader);
    motionBlur.enabled = true;
    motionBlur.uniforms.uAoStrength.value = this.settings.ambientOcclusion ? 1.0 : 0.0;
    motionBlur.uniforms.uColorBoost.value = 1.0;
    motionBlur.uniforms.uResolution.value.set(rw, rh);
    motionBlur.uniforms.uSharpness.value = q === 'ultra' ? 0.52 : q === 'high' ? 0.34 : 0.16;
    composer.addPass(motionBlur);
    this.motionBlurPass = motionBlur;

    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  private bakeEnvironmentMaps() {
    this.envDayTex?.dispose();
    this.envGoldenTex?.dispose();
    this.envNightTex?.dispose();
    const compactEnv = this.isSoftwareGl || this.settings.quality === 'low';
    const highResEnv = !this.isSoftwareGl && this.settings.quality === 'ultra';

    for (const tod of ['day', 'golden', 'night'] as const) {
      const refl = createReflectionEnvTexture(tod, this.anisotropy, compactEnv, highResEnv);
      const tex = this.pmrem.fromEquirectangular(refl).texture;
      refl.dispose();
      if (tod === 'day') this.envDayTex = tex;
      else if (tod === 'golden') this.envGoldenTex = tex;
      else this.envNightTex = tex;
    }
    this.activeEnvBand = '';
  }

  private updateDayNightCycle(phase: number) {
    if (!this.skySystem) return;
    const st = this.skySystem.setDayCycle(phase);
    const nb = st.nightBlend;
    const gb = st.goldenBlend * (1 - nb);
    const db = Math.max(0, 1 - nb - gb);

    this.dayCycleNightBlend = nb;
    this.dayCycleGoldenBlend = st.goldenBlend;
    this._sunDir.copy(st.sunDir);

    const setMixed = (out: THREE.Color, cDay: THREE.Color, cGold: THREE.Color, cNight: THREE.Color) => {
      out.setRGB(
        cDay.r * db + cGold.r * gb + cNight.r * nb,
        cDay.g * db + cGold.g * gb + cNight.g * nb,
        cDay.b * db + cGold.b * gb + cNight.b * nb
      );
    };

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(st.fogColor);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(st.fogColor);
      this.scene.fog.near = 520 * db + 440 * gb + 380 * nb;
      this.scene.fog.far = 5600 * db + 5000 * gb + 3600 * nb;
    }

    setMixed(this.hemiLight.color, this._cDayHemiSky, this._cGoldHemiSky, this._cNightHemiSky);
    setMixed(this.hemiLight.groundColor, this._cDayHemiGnd, this._cGoldHemiGnd, this._cNightHemiGnd);
    this.hemiLight.intensity = 0.84 * db + 0.88 * gb + 0.86 * nb;

    setMixed(this.sunLight.color, this._cDaySun, this._cGoldSun, this._cNightSun);
    this.sunLight.intensity = 1.95 * db + 2.25 * gb + 1.45 * nb;

    setMixed(this.rimLight.color, this._cDayRim, this._cGoldRim, this._cNightRim);
    this.rimLight.intensity = 0.40 * db + 0.52 * gb + 0.68 * nb;

    this.renderer.toneMappingExposure = 0.86 * db + 0.94 * gb + 1.10 * nb;

    if (this.bloomPass) {
      this.bloomPass.strength = 0.10 * db + 0.16 * gb + 0.25 * nb;
      this.bloomPass.threshold = 1.02 * db + 0.93 * gb + 0.84 * nb;
    }

    const band: 'day' | 'golden' | 'night' = nb > 0.5 ? 'night' : gb > 0.35 ? 'golden' : 'day';
    if (band !== this.activeEnvBand) {
      this.activeEnvBand = band;
      this.envTex = band === 'night' ? this.envNightTex : band === 'golden' ? this.envGoldenTex : this.envDayTex;
      this.scene.environment = this.envTex;
      const targetEnv = this.settings.reflections ? this.envTex : null;
      setSharedCarEnvMap(this.carAssets, targetEnv);
      this.playerCar?.setEnvMap(targetEnv);
      this.rivals.forEach((r) => r.car.setEnvMap(targetEnv));
      this.traffic.forEach((t) => t.car.setEnvMap(targetEnv));
    }

    this.city?.setDayNightState(nb, st.goldenBlend);

    const beamFactor = THREE.MathUtils.clamp(nb * 1.0 + st.goldenBlend * 0.42, 0, 1);
    const spotInt = 40 + nb * 420 + gb * 180;
    this.playerCar?.headSpots.forEach((s) => (s.intensity = spotInt));
    this.playerCar?.setNightBeamIntensity(beamFactor);
  }

  public updateSettings(next: GraphicsSettings) {
    const reflChanged = next.reflections !== this.settings.reflections;
    const qualityChanged = next.quality !== this.settings.quality;
    this.settings = { ...next };
    this.applyRendererQuality();
    if (qualityChanged) {
      this.setupPostProcessing();
      this.bakeEnvironmentMaps();
      this.updateDayNightCycle(this.dayPhase);
    }
    if (this.motionBlurPass) {
      this.motionBlurPass.enabled = true;
      this.motionBlurPass.uniforms.uAoStrength.value = next.ambientOcclusion ? 1.0 : 0.0;
    }
    if (reflChanged && !qualityChanged) {
      const targetEnv = next.reflections ? this.envTex : null;
      setSharedCarEnvMap(this.carAssets, targetEnv);
      this.playerCar?.setEnvMap(targetEnv);
      this.rivals.forEach((r) => r.car.setEnvMap(targetEnv));
      this.traffic.forEach((t) => t.car.setEnvMap(targetEnv));
    }
    this.onResize();
  }

  public selectCar(carId: string, colorHex?: string, rimFinish: 'silver' | 'black' | 'gold' = 'silver') {
    const spec = CARS_CATALOG.find((c) => c.id === carId) || CARS_CATALOG[0];
    const pos = this.playerCar.group.position.clone();
    const rotY = this.heading;

    this.scene.remove(this.playerCar.group);
    this.playerCar.dispose();

    this.playerSpec = spec;
    this.playerRearTipDist =
      (Math.max(...spec.bodyProfile.map((pt) => pt[0])) * LONG_STRETCH + 0.04) * CAR_SCALE;
    this.playerColor = colorHex || spec.defaultColor;
    this.playerRimFinish = rimFinish;
    this.prevAccel = 0;
    this.angularVel = 0;
    this.yawRate = 0;
    this.pitch = 0;
    this.pitchVel = 0;
    this.roll = 0;
    this.rollVel = 0;
    this.heave = 0;
    this.heaveVel = 0;
    this.reverseHoldTimer = 0;
    this.prevGear = 1;
    this.backfireTimer = 0;

    this.playerCar = buildDetailedCar(spec, this.carAssets, {
      colorHex: this.playerColor,
      detailedInterior: true,
      withLights: true,
      dashboardCluster: this.dashCluster,
      rimFinish,
    });
    this.playerCar.group.position.copy(pos);
    this.playerCar.group.rotation.y = rotY;
    this.playerCar.setEnvMap(this.settings.reflections ? this.envTex : null);
    this.updateDayNightCycle(this.dayPhase);
    this.playerCar.setInteriorView(this.camMode === 2);
    this.scene.add(this.playerCar.group);
    this.audio.setEngineType(spec.engineType);
    this.say(`تم تجهيز ${spec.arLabel}`, 2000);
  }

  public setInputs(partial: Partial<ControlInputs>) {
    Object.assign(this.inputs, partial);
  }

  public attachMinimap(canvas: HTMLCanvasElement | null) {
    this.minimapCanvas = canvas;
    this.minimapCtx = canvas ? canvas.getContext('2d') : null;
  }

  public cycleCamera() {
    this.camMode = ((this.camMode + 1) % 4) as CameraMode;
    this.snapCam = this.camMode === 2;
    this.playerCar?.setInteriorView(this.camMode === 2);
    this.say(CAMERA_LABELS[this.camMode], 1400);
  }

  public toggleMute(): boolean {
    this.audio.init();
    this.audio.setMuted(!this.audio.muted);
    return this.audio.muted;
  }

  public initAudio() {
    this.audio.init();
  }

  public teleportTo(x: number, z: number, labelAr?: string, targetHeading = 0) {
    this.raceStatus = 'free';
    this.cruiseActive = false;
    for (let i = 0; i < this.rivals.length; i++) {
      this.rivals[i].car.group.visible = false;
    }
    this.vx = 0;
    this.vz = 0;
    this.vf = 0;
    this.prevAccel = 0;
    this.angularVel = 0;
    this.yawRate = 0;
    this.pitch = 0;
    this.pitchVel = 0;
    this.roll = 0;
    this.rollVel = 0;
    this.heave = 0;
    this.heaveVel = 0;
    const startY = getRoadElevationAt(x, z, 0, undefined, Boolean(labelAr && labelAr.includes('كوبري الدائري')));
    this.visualRideY = startY;
    this.prevRideBaseY = startY;
    this.steer = 0;
    this.heading = targetHeading;
    this.camHeading = targetHeading;
    this.snapCam = true;
    this.safePx = x;
    this.safePz = z;
    this.skidMarks.clearAll();
    this.playerCar.group.position.set(x, startY, z);
    this.playerCar.group.rotation.y = targetHeading;
    this.playerCar.bodyTiltGroup.rotation.set(0, 0, 0);
    this.wantedLevel = 0;
    this.pursuitTimer = 0;
    this.pursuitCount = 0;
    this.radarSpeedKmh = 0;
    this.audio.updateSiren(false, 0);
    this.traffic.forEach((t) => {
      t.ready = false;
      t.pursuing = false;
    });
    if (labelAr) {
      this.say(`📍 ${labelAr}`, 2200);
    }
  }

  public startStreetRace() {
    this.audio.init();
    this.raceStatus = 'cd';
    this.cruiseActive = false;
    this.cd = 3.99;
    this.raceTimer = 0;
    this.heading = 0;
    this.vx = 0;
    this.vz = 0;
    this.vf = 0;
    this.prevAccel = 0;
    this.angularVel = 0;
    this.yawRate = 0;
    this.pitch = 0;
    this.pitchVel = 0;
    this.roll = 0;
    this.rollVel = 0;
    this.heave = 0;
    this.heaveVel = 0;
    this.reverseHoldTimer = 0;
    this.steer = 0;
    this.nitro = 100;
    this.fuel = 100;
    this.safePx = STREET_RACE_X;
    this.safePz = STREET_RACE_START_Z;
    this.skidMarks.clearAll();
    this.playerCar.group.position.set(STREET_RACE_X, 0, STREET_RACE_START_Z);
    this.rivals.forEach((r) => {
      r.v = 0;
      r.vxOff = 0;
      r.spin = 0;
      r.heading = 0;
      r.steer = 0;
      r.pitch = 0;
      r.roll = 0;
      r.car.group.visible = true;
      r.car.group.position.set(STREET_RACE_X + r.x0, 0, STREET_RACE_START_Z);
      r.car.group.rotation.y = 0;
      r.car.bodyTiltGroup.rotation.set(0, 0, 0);
    });
    this.camHeading = 0;
    this.snapCam = true;
  }

  public emergencyRefuel() {
    this.fuel = 100;
    this.say('⛽ تم تزويد الوقود احتياطياً — الخزان ممتلئ!', 2000);
  }

  public toggleCruiseControl() {
    if (this.raceStatus === 'cd') return;
    if (this.cruiseActive) {
      this.cruiseActive = false;
      this.say('تم إيقاف مثبت السرعة', 1400);
      return;
    }
    if (this.fuel <= 0.05) {
      this.say('⛽ لا يمكن تشغيل مثبت السرعة — نفد الوقود!', 1800);
      return;
    }
    const maxMs = this.playerSpec.maxSpeedKmh / 3.6;
    const minCruiseMs = 40 / 3.6;
    const curKmh = this.vf * 3.6;
    const lockedMs = curKmh >= 40 ? Math.min(maxMs * 0.98, this.vf) : Math.min(maxMs * 0.72, 100 / 3.6);
    this.cruiseTargetMs = Math.max(minCruiseMs, lockedMs);
    this.cruiseActive = true;
    this.say(`🚗 تم تفعيل مثبت السرعة (${Math.round(this.cruiseTargetMs * 3.6)} كم/س)`, 1900);
  }

  public say(msg: string, ms = 1800) {
    this.toastText = msg;
    this.toastUntil = performance.now() + ms;
  }

  private emitImpactSparks(x: number, y: number, z: number, count = 24) {
    let left = count;
    for (let i = 0; i < this.fxSparks.length && left > 0; i++) {
      const sp = this.fxSparks[i];
      if (sp.userData.life <= 0) {
        left--;
        sp.position.set(x + (Math.random() - 0.5) * 1.1, y + Math.random() * 0.55, z + (Math.random() - 0.5) * 1.1);
        sp.scale.setScalar(0.45 + Math.random() * 0.65);
        sp.userData.life = 0.45 + Math.random() * 0.36;
        sp.userData.vel.set((Math.random() - 0.5) * 26, 4.5 + Math.random() * 14, (Math.random() - 0.5) * 26);
        sp.visible = true;
      }
    }
  }

  private emitTireSmoke(
    x: number,
    y: number,
    z: number,
    wakeVx: number,
    wakeVz: number,
    latDirX: number,
    latDirZ: number,
    intensity = 0.8
  ) {
    for (let i = 0; i < this.fxSmoke.length; i++) {
      const sm = this.fxSmoke[i];
      if (sm.userData.life <= 0) {
        sm.position.set(x + (Math.random() - 0.5) * 0.24, y + 0.16, z + (Math.random() - 0.5) * 0.24);
        sm.userData.baseScale = 0.78 + intensity * 0.55 + Math.random() * 0.42;
        sm.userData.rotSpeed = (Math.random() - 0.5) * 2.2;
        sm.userData.maxOpacity = 0.26 + intensity * 0.24;
        const smMat = sm.material as THREE.SpriteMaterial;
        smMat.rotation = Math.random() * Math.PI * 2;
        smMat.color.setHex(intensity > 0.72 ? 0xe4e9f0 : 0xc8d0da);
        sm.scale.setScalar(sm.userData.baseScale);
        sm.userData.life = 0.82 + Math.random() * 0.44;
        const outPush = 1.1 + intensity * 1.45;
        sm.userData.vel.set(
          wakeVx * 0.24 + latDirX * outPush + (Math.random() - 0.5) * 1.8,
          1.35 + intensity * 1.25 + Math.random() * 0.9,
          wakeVz * 0.24 + latDirZ * outPush + (Math.random() - 0.5) * 1.8
        );
        sm.visible = true;
        return;
      }
    }
  }

  private emitExhaustSmoke(
    x: number,
    y: number,
    z: number,
    ejectVx: number,
    ejectVz: number,
    intensity: number
  ) {
    for (let i = 0; i < this.fxExhaust.length; i++) {
      const ex = this.fxExhaust[i];
      if (ex.userData.life <= 0) {
        ex.position.set(x + (Math.random() - 0.5) * 0.05, y + (Math.random() - 0.5) * 0.04, z + (Math.random() - 0.5) * 0.05);
        ex.userData.baseScale = 0.19 + intensity * 0.15 + Math.random() * 0.09;
        ex.userData.rotSpeed = (Math.random() - 0.5) * 2.8;
        ex.userData.maxOpacity = 0.14 + intensity * 0.22;
        const exMat = ex.material as THREE.SpriteMaterial;
        exMat.rotation = Math.random() * Math.PI * 2;
        exMat.color.setHex(intensity > 0.65 ? 0xaab4c2 : 0xdbe3ee);
        ex.scale.setScalar(ex.userData.baseScale);
        ex.userData.life = 0.48 + intensity * 0.34 + Math.random() * 0.22;
        ex.userData.vel.set(
          ejectVx + (Math.random() - 0.5) * 0.9,
          0.65 + intensity * 0.85 + Math.random() * 0.45,
          ejectVz + (Math.random() - 0.5) * 0.9
        );
        ex.visible = true;
        return;
      }
    }
  }

  private emitWheelWake(x: number, y: number, z: number, onDirt: boolean) {
    for (let i = 0; i < this.fxWake.length; i++) {
      const wk = this.fxWake[i];
      if (wk.userData.life <= 0) {
        wk.position.set(x + (Math.random() - 0.5) * 0.2, y + 0.11, z + (Math.random() - 0.5) * 0.2);
        wk.userData.baseScale = onDirt ? 0.72 : 0.48;
        wk.scale.setScalar(wk.userData.baseScale);
        wk.userData.life = 0.34 + Math.random() * 0.16;
        wk.userData.vel.set((Math.random() - 0.5) * 1.5, 0.8 + Math.random() * 0.9, (Math.random() - 0.5) * 1.5);
        (wk.material as THREE.SpriteMaterial).color.setHex(onDirt ? 0x9b8c74 : 0xaebbc9);
        wk.visible = true;
        return;
      }
    }
  }

  private dispatchPoliceNearPlayer(countTarget: number) {
    const px = this.playerCar.group.position.x;
    const pz = this.playerCar.group.position.z;
    const fx = -Math.sin(this.heading);
    const fz = -Math.cos(this.heading);

    // Find closest road near player
    let bestRoadIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < EGYPT_ROADS.length; i++) {
      const r = EGYPT_ROADS[i];
      const d = Math.hypot((r.x1 + r.x2) * 0.5 - px, (r.z1 + r.z2) * 0.5 - pz);
      if (d < bestD) {
        bestD = d;
        bestRoadIdx = i;
      }
    }

    let activeNear = 0;
    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i];
      if (!t.isPolice) continue;
      const dist = Math.hypot(t.car.group.position.x - px, t.car.group.position.z - pz);
      if (dist < 220) activeNear++;
    }

    for (let i = 0; i < this.traffic.length && activeNear < countTarget; i++) {
      const t = this.traffic[i];
      if (!t.isPolice) continue;
      const dist = Math.hypot(t.car.group.position.x - px, t.car.group.position.z - pz);
      if (dist >= 220) {
        const behindOffset = 62 + activeNear * 18;
        const sideOffset = (activeNear % 2 === 0 ? -1 : 1) * 3.8;
        let sx = px - fx * behindOffset + Math.cos(this.heading) * sideOffset;
        let sz = pz - fz * behindOffset - Math.sin(this.heading) * sideOffset;
        if (isWaterAt(sx, sz) && getMinRoadDistance(sx, sz).dist > 4) {
          const r = EGYPT_ROADS[bestRoadIdx];
          sx = (r.x1 + r.x2) * 0.5;
          sz = (r.z1 + r.z2) * 0.5;
        }
        t.car.group.position.set(sx, 0, sz);
        t.heading = this.heading;
        t.targetHeading = this.heading;
        t.car.group.rotation.y = t.heading;
        t.curSpeed = THREE.MathUtils.clamp(Math.hypot(this.vx, this.vz) * 0.52, 14, 24);
        t.pursuing = true;
        t.ready = true;
        t.knockVx = 0;
        t.knockVz = 0;
        t.spin = 0;
        t.spinVel = 0;
        activeNear++;
      }
    }
  }

  private triggerPolicePursuit(reason: 'radar' | 'crash', speedKmh: number, sourceName?: string) {
    const now = this.elapsedSec;
    if (reason === 'radar') {
      this.wantedLevel = Math.min(3, Math.max(1, this.wantedLevel + 1));
      this.radarFlash = 1.0;
      this.radarSpeedKmh = Math.round(speedKmh);
      this.pursuitTimer = 34;
      this.audio.playRadarFlash();
      this.say(
        `📸 رادار ${sourceName || ''} التقطك (${Math.round(speedKmh)} كم/س) — الشرطة تطاردك!`,
        3000
      );
      this.dispatchPoliceNearPlayer(2 + this.wantedLevel);
    } else if (now - this.lastCrashPursuitAt > 4.5) {
      this.lastCrashPursuitAt = now;
      this.wantedLevel = Math.min(3, Math.max(1, this.wantedLevel + (this.wantedLevel === 0 ? 1 : 0)));
      this.radarSpeedKmh = Math.max(this.radarSpeedKmh, Math.round(speedKmh));
      this.pursuitTimer = Math.max(this.pursuitTimer, 28);
      this.say('🚨 مخالفة واصطدام بسرعة عالية — الشرطة تطاردك!', 2600);
      this.dispatchPoliceNearPlayer(2 + this.wantedLevel);
    }
  }

  private crash(strength = 1, hitX?: number, hitZ?: number) {
    const now = this.elapsedSec;
    this.shake = Math.max(this.shake, Math.min(1.8, strength));
    this.impactFlash = Math.max(this.impactFlash, Math.min(1.0, strength * 0.85));
    const p = this.playerCar.group.position;
    this.impactLight.position.set(hitX ?? p.x, 1.2, hitZ ?? p.z);
    this.impactLight.intensity = Math.min(28, 10 + strength * 16);
    if (now - this.lastImpactSoundTime > 0.22) {
      this.audio.playImpact(strength);
      this.lastImpactSoundTime = now;
    }
    this.emitImpactSparks(hitX ?? p.x, 0.85, hitZ ?? p.z, Math.min(28, Math.round(10 + strength * 14)));
    const sv = Math.hypot(this.vx, this.vz);
    if (strength > 1.05 && sv > 30) {
      this.triggerPolicePursuit('crash', sv * 3.6);
    } else if (strength > 0.45 && now - this.lastHitTime > 0.75) {
      this.say('💥 تصادم!', 900);
      this.lastHitTime = now;
    }
  }

  /**
   * 2D Separating Axis Theorem (SAT) overlap test between two oriented rectangles.
   * Returns exact minimum translation vector pushing box A out of box B, or null if separated.
   */
  private resolveOBB(
    ax: number,
    az: number,
    ahw: number,
    ahl: number,
    ahdg: number,
    bx: number,
    bz: number,
    bhw: number,
    bhl: number,
    bhdg: number
  ): { nx: number; nz: number; pen: number } | null {
    const afx = -Math.sin(ahdg);
    const afz = -Math.cos(ahdg);
    const arx = Math.cos(ahdg);
    const arz = -Math.sin(ahdg);

    const bfx = -Math.sin(bhdg);
    const bfz = -Math.cos(bhdg);
    const brx = Math.cos(bhdg);
    const brz = -Math.sin(bhdg);

    const dx = ax - bx;
    const dz = az - bz;

    let minPen = Infinity;
    let bestNx = 0;
    let bestNz = 0;

    const testAxis = (ux: number, uz: number) => {
      const dist = dx * ux + dz * uz;
      const projA = Math.abs(arx * ux + arz * uz) * ahw + Math.abs(afx * ux + afz * uz) * ahl;
      const projB = Math.abs(brx * ux + brz * uz) * bhw + Math.abs(bfx * ux + bfz * uz) * bhl;
      const overlap = projA + projB - Math.abs(dist);
      if (overlap <= 0) return false;
      if (overlap < minPen) {
        minPen = overlap;
        const s = dist >= 0 ? 1 : -1;
        bestNx = ux * s;
        bestNz = uz * s;
      }
      return true;
    };

    if (!testAxis(arx, arz)) return null;
    if (!testAxis(afx, afz)) return null;
    if (!testAxis(brx, brz)) return null;
    if (!testAxis(bfx, bfz)) return null;

    return { nx: bestNx, nz: bestNz, pen: minPen };
  }

  private placeTraffic(t: TrafficEntity) {
    const p = this.playerCar.group.position;
    const candidates: number[] = [];
    const ringCandidates: number[] = [];
    const congestionCandidates: number[] = [];
    for (let i = 0; i < EGYPT_ROADS.length; i++) {
      const r = EGYPT_ROADS[i];
      const segDist = distToSegment(p.x, p.z, r.x1, r.z1, r.x2, r.z2);
      if (segDist < 1200) {
        candidates.push(i);
        if (
          r.id.startsWith('ring_') ||
          r.id === 'cairo_downtown_ns_e' ||
          r.id === 'cairo_downtown_ew_n' ||
          r.id === 'cairo_airport_link' ||
          r.id === 'cairo_giza_axis'
        ) {
          ringCandidates.push(i);
        }
        for (let ci = 0; ci < CONGESTION_ZONES.length; ci++) {
          const cz = CONGESTION_ZONES[ci];
          if (distToSegment(cz.x, cz.z, r.x1, r.z1, r.x2, r.z2) <= cz.radius + 90) {
            congestionCandidates.push(i);
            break;
          }
        }
      }
    }
    let bx = 0;
    let bz = 0;
    let chosenIdx = candidates.length
      ? candidates[Math.floor(Math.random() * candidates.length)]
      : Math.floor(Math.random() * EGYPT_ROADS.length);
    let chosenD: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    let chosenT = 0.5;
    let chosenFx = 0;
    let chosenFz = -1;

    let chosenRoadId = EGYPT_ROADS[chosenIdx].id;
    for (let attempt = 0; attempt < 10; attempt++) {
      const useCongestionPool = !t.isTruck && congestionCandidates.length > 0 && Math.random() < 0.4;
      const useRingPool = !useCongestionPool && ringCandidates.length > 0 && Math.random() < 0.52;
      const pool = useCongestionPool ? congestionCandidates : useRingPool ? ringCandidates : candidates;
      const roadIdx = pool.length
        ? pool[Math.floor(Math.random() * pool.length)]
        : Math.floor(Math.random() * EGYPT_ROADS.length);
      const road = EGYPT_ROADS[roadIdx];
      const g = ROAD_GRAPH[roadIdx];
      const d: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
      const dxR = road.x2 - road.x1;
      const dzR = road.z2 - road.z1;
      const lenSq = dxR * dxR + dzR * dzR;
      let tVal = 0.08 + Math.random() * 0.84;
      if (g.length > 1300 && lenSq > 1) {
        const tProj = THREE.MathUtils.clamp(((p.x - road.x1) * dxR + (p.z - road.z1) * dzR) / lenSq, 0.04, 0.96);
        const span = Math.min(0.88, 1250 / g.length);
        tVal = THREE.MathUtils.clamp(tProj + (Math.random() - 0.5) * span, 0.04, 0.96);
      }
      const fx = g.ux * d;
      const fz = g.uz * d;
      const rx = -fz;
      const rz = fx;
      const laneOffset = road.width >= 30 ? (t.laneTrack === 0 ? road.width * 0.165 : road.width * 0.31) : (t.laneTrack === 0 ? road.width * 0.175 : road.width * 0.33);
      const cx = road.x1 + dxR * tVal + rx * laneOffset;
      const cz = road.z1 + dzR * tVal + rz * laneOffset;
      chosenIdx = roadIdx;
      chosenRoadId = road.id;
      chosenD = d;
      chosenT = tVal;
      chosenFx = fx;
      chosenFz = fz;
      bx = cx;
      bz = cz;
      const distP = Math.hypot(cx - p.x, cz - p.z);
      if (distP > 55 && distP < 880) {
        let crowded = false;
        const minGap = t.isTruck ? 22 : 12;
        for (let oi = 0; oi < this.traffic.length; oi++) {
          const ot = this.traffic[oi];
          if (ot === t || !ot.ready) continue;
          const ox = ot.car.group.position.x;
          const oz = ot.car.group.position.z;
          if (Math.hypot(cx - ox, cz - oz) < minGap) {
            crowded = true;
            break;
          }
        }
        if (!crowded) break;
      }
    }

    t.roadIdx = chosenIdx;
    t.d = chosenD;
    t.t = chosenT;
    const spawnY = getRoadElevationAt(bx, bz, 0, chosenRoadId);
    t.car.group.position.set(bx, spawnY, bz);
    t.heading = Math.atan2(-chosenFx, -chosenFz);
    t.targetHeading = t.heading;
    t.car.group.rotation.y = t.heading;
    const spawnZone = getCongestionAt(bx, bz);
    t.curSpeed = spawnZone ? Math.min(t.sp, spawnZone.maxSpeedMs) : t.sp;
    t.steer = 0;
    t.pitch = 0;
    t.roll = 0;
    t.braking = false;
    t.turnCooldown = 1.4;
    t.knockVx = 0;
    t.knockVz = 0;
    t.spin = 0;
    t.spinVel = 0;
    t.ready = true;
  }

  public onResize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      const pr = this.renderer.getPixelRatio();
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      this.bloomPass?.setSize(w, h);
      if (this.motionBlurPass?.uniforms.uResolution) {
        this.motionBlurPass.uniforms.uResolution.value.set(Math.max(1, w * pr), Math.max(1, h * pr));
      }
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.destroyed || this.contextLost) return;
    const nowMs = performance.now();
    const dt = Math.min(Math.max((nowMs - this.lastFrameMs) * 0.001, 0.001), 0.05);
    this.lastFrameMs = nowMs;
    this.elapsedSec += dt;
    const now = this.elapsedSec;
    this.dayPhase = (this.dayPhase + dt / 220) % 1;
    this.updateDayNightCycle(this.dayPhase);
    const locked = this.raceStatus === 'cd';

    const rawGas = !locked && this.inputs.gas;
    const hasFuel = this.fuel > 0.05;
    const gas = rawGas && hasFuel;
    const brk = this.inputs.brake;
    const lf = this.inputs.left;
    const rg = this.inputs.right;
    const hb = this.inputs.hb;
    const nt = gas && this.inputs.nitro && this.nitro > 1;

    if (this.cruiseActive && (locked || brk || hb || !hasFuel)) {
      this.cruiseActive = false;
      if (!locked && (brk || hb)) {
        this.say('تم إيقاف مثبت السرعة بالفرامل', 1200);
      }
    }
    const cruiseEngaged = this.cruiseActive && hasFuel && !locked && !brk && !hb;
    const driveThrottle = gas || cruiseEngaged;

    if (rawGas && !hasFuel && now - this.outOfFuelWarnAt > 3.2) {
      this.outOfFuelWarnAt = now;
      this.say('⛽ نفد البنزين! اضغط تزويد فوري أو توجه لمحطة وقود', 2600);
    }

    let px = this.playerCar.group.position.x;
    let pz = this.playerCar.group.position.z;

    const fx = -Math.sin(this.heading);
    const fz = -Math.cos(this.heading);
    const rx = Math.cos(this.heading);
    const rz = -Math.sin(this.heading);

    this.vf = this.vx * fx + this.vz * fz;
    let vl = this.vx * rx + this.vz * rz;

    const { dist: initRoadDist } = getMinRoadDistance(px, pz);
    const offRoad = initRoadDist > 1.8;

    const maxMs = this.playerSpec.maxSpeedKmh / 3.6;
    const vm = nt ? maxMs * 1.12 : maxMs;
    const sv = Math.abs(this.vf);
    // Speed-proportional aerodynamic downforce + gravitational road load pressing tires into street asphalt
    const downforce = 1.0 + Math.min(0.75, (sv * sv) / 5200);
    let a = 0;

    // Fuel consumption curve (~110-140s full-throttle range across highways)
    if (!locked) {
      const burnRate = nt ? 1.55 : driveThrottle ? (gas ? 0.42 : 0.28) + (sv / maxMs) * 0.42 : 0.015;
      this.fuel = Math.max(0, this.fuel - burnRate * dt);
      if (this.fuel <= 18 && this.fuel > 0.05 && now - this.lowFuelWarnAt > 14) {
        this.lowFuelWarnAt = now;
        this.say('⛽ تنبيه: البنزين منخفض — اتجه لأقرب محطة بنزين على الطريق', 2600);
      }
    }

    // Longitudinal acceleration, Cruise Control speed lock & progressive ABS braking
    if (gas) {
      this.reverseHoldTimer = 0;
      if (this.vf < -0.5) {
        a = this.playerSpec.braking * 0.96;
      } else {
        const launchBoost = 1 + 0.14 * Math.exp(-sv / 18);
        const accelBase = nt ? this.playerSpec.accelRate * 1.38 : this.playerSpec.accelRate * launchBoost;
        a = accelBase * Math.max(0, 1 - Math.pow(Math.max(this.vf, 0) / vm, 2.25));
      }
    } else if (cruiseEngaged) {
      this.reverseHoldTimer = 0;
      const speedErr = this.cruiseTargetMs - this.vf;
      if (speedErr > -0.4) {
        const cruiseThrottle = THREE.MathUtils.clamp(0.18 + speedErr * 0.24, 0, 0.92);
        a = this.playerSpec.accelRate * cruiseThrottle * Math.max(0, 1 - Math.pow(Math.max(this.vf, 0) / vm, 2.25));
      }
    }
    if (brk) {
      if (this.vf > 0.65) {
        this.reverseHoldTimer = 0;
        // Progressive ABS threshold braking aided by aerodynamic downforce
        const absMod = 1 - Math.abs(this.steer) * 0.12;
        a =
          -this.playerSpec.braking *
          (0.9 + 0.18 * Math.min(1, sv / 22)) *
          (1 + (downforce - 1) * 0.42) *
          absMod;
      } else if (this.vf > -0.25 && !gas) {
        // Hold smoothly at 0 for a brief moment before engaging Reverse gear
        this.vf = 0;
        this.reverseHoldTimer += dt;
        if (this.reverseHoldTimer >= 0.2) {
          a = -8.5;
        }
      } else {
        a = -8.5;
      }
    } else if (!driveThrottle) {
      this.reverseHoldTimer = 0;
    }

    // Dynamic front/rear weight transfer (trail braking increases front bite, throttle squats rear)
    const frontLoad = THREE.MathUtils.clamp(0.5 - this.prevAccel * 0.012, 0.26, 0.76);
    const rearLoad = 1.0 - frontLoad;

    if (!this.inputs.wheelDragging) {
      this.inputs.wheelAngle *= Math.exp(-dt * 11.5);
    }
    const targetSteer = THREE.MathUtils.clamp((rg ? 1 : 0) - (lf ? 1 : 0) + this.inputs.wheelAngle / 80, -1, 1);
    const steerSpeed = hb ? 13.0 : 9.8;
    this.steer += (targetSteer - this.steer) * (1 - Math.exp(-dt * steerSpeed));

    const gripFactor = this.playerSpec.handling * (offRoad ? 0.85 : 1.0);
    const driftFactor = this.playerSpec.driftBias;

    // Speed-dependent Ackerman turn authority + aerodynamic downforce bite on street corners
    const speedSteerAuthority = 1 / (1 + Math.pow(sv / 46, 1.24));
    const counterSteerBonus =
      this.steer * vl < -0.5 ? 1 + Math.min(0.48, Math.abs(vl) * 0.036) : 1.0;

    // Throttle-on oversteer kick at mid speeds + front-axle load responsiveness
    const powerOversteer =
      gas && sv > 8 && sv < 40 && Math.abs(this.steer) > 0.45
        ? 1 + 0.11 * (driftFactor - 0.9)
        : 1.0;

    const targetYawRate =
      this.steer *
      2.42 *
      gripFactor *
      (0.84 + frontLoad * 0.34) *
      speedSteerAuthority *
      counterSteerBonus *
      powerOversteer *
      Math.min(1, sv / 3.4) *
      (hb ? 1.54 * driftFactor : 1) *
      (this.vf < -0.2 ? -1 : 1);

    // Crisp yaw damping plants street turns quickly while keeping physical chassis weight
    this.yawRate = THREE.MathUtils.damp(this.yawRate, targetYawRate, 19.5, dt);

    // Gravity + downforce planted lateral tire grip curve (carves street corners cleanly without floating)
    const corneringLoad = Math.abs(this.steer) * sv * 0.042;
    const throttleSlip = gas && sv < 28 && Math.abs(this.steer) > 0.55 && !hb ? 0.94 : 1.0;
    const baseGrip = hb
      ? 1.75 / driftFactor
      : Math.max(
          4.8,
          12.8 * gripFactor * downforce * throttleSlip * (0.85 + rearLoad * 0.26) -
            Math.min(3.4, corneringLoad)
        );
    const recoveryBoost = Math.abs(this.steer) < 0.18 || this.steer * vl < 0 ? 1.48 : 1.0;
    vl *= Math.exp(-baseGrip * recoveryBoost * dt);

    // Aerodynamic drag + rolling resistance + cornering scrub + handbrake rear lock drag
    const cornerScrub = Math.abs(vl) * 0.36 + Math.abs(this.yawRate) * sv * 0.036;
    a -= Math.sign(this.vf) * (0.95 + 0.0011 * this.vf * this.vf + cornerScrub + (hb ? 5.8 : 0));

    this.prevAccel = THREE.MathUtils.damp(this.prevAccel, a, 12, dt);
    this.vf += a * dt;
    if (this.vf < -12.5) this.vf = -12.5;
    if (!driveThrottle && !brk && Math.abs(this.vf) < 0.3) this.vf = 0;
    if (locked) {
      this.vf = 0;
      vl = 0;
      this.angularVel = 0;
      this.yawRate = 0;
    }

    this.nitro = nt ? Math.max(0, this.nitro - dt * 19) : Math.min(100, this.nitro + dt * 9.0);

    this.vx = fx * this.vf + rx * vl;
    this.vz = fz * this.vf + rz * vl;
    px += this.vx * dt;
    pz += this.vz * dt;

    // Rotational impulse decay from glancing collisions
    this.angularVel *= Math.exp(-dt * 7.2);
    this.heading -= (this.yawRate + this.angularVel) * dt;

    // Oriented car hull dimensions (matched accurately to scaled chassis!)
    const carHalfW = this.playerSpec.width * 0.62 * CAR_SCALE;
    const carHalfLen = 2.35 * LONG_STRETCH * CAR_SCALE;

    // Building collisions (2D SAT OBB vs building AABB across nearby grid cells)
    const cx0 = Math.floor(px / 80);
    const cz0 = Math.floor(pz / 80);
    this.seenBuildings.clear();
    for (let oxCell = -1; oxCell <= 1; oxCell++) {
      for (let ozCell = -1; ozCell <= 1; ozCell++) {
        const cellBuildings = this.city.solids[`${cx0 + oxCell},${cz0 + ozCell}`];
        if (!cellBuildings) continue;
        for (const b of cellBuildings) {
          if (this.seenBuildings.has(b)) continue;
          this.seenBuildings.add(b);
          if (Math.abs(px - b.x) > b.hw + carHalfLen + 1 || Math.abs(pz - b.z) > b.hd + carHalfLen + 1) continue;

          const hit = this.resolveOBB(px, pz, carHalfW, carHalfLen, this.heading, b.x, b.z, b.hw, b.hd, 0);
          if (hit) {
            px += hit.nx * hit.pen;
            pz += hit.nz * hit.pen;

            const vn = this.vx * hit.nx + this.vz * hit.nz;
            if (vn < 0) {
              const tx = -hit.nz;
              const tz = hit.nx;
              const vt = this.vx * tx + this.vz * tz;
              const impactMag = Math.abs(vn);
              const restitution = impactMag < 6 ? 0.08 : 0.25;
              const slideFriction = Math.max(0.56, 1 - Math.min(0.42, impactMag * 0.014));
              const newVn = -vn * restitution;
              const newVt = vt * slideFriction;

              this.vx = hit.nx * newVn + tx * newVt;
              this.vz = hit.nz * newVn + tz * newVt;

              const hitDistX = b.x - px;
              const hitDistZ = b.z - pz;
              const torqueArm = (hitDistX * hit.nz - hitDistZ * hit.nx) / Math.max(1, carHalfLen);
              this.angularVel -= THREE.MathUtils.clamp(torqueArm * impactMag * 0.09, -2.4, 2.4);

              const contactX = px - hit.nx * (carHalfW * 0.8);
              const contactZ = pz - hit.nz * (carHalfW * 0.8);
              if (impactMag > 4.2) {
                this.heaveVel -= Math.min(1.6, impactMag * 0.06);
                this.crash(Math.min(1.5, impactMag / 34 + 0.28), contactX, contactZ);
              } else if (Math.abs(vt) > 7 && now - this.lastScrapeTime > 0.09) {
                this.lastScrapeTime = now;
                this.emitImpactSparks(contactX, 0.75, contactZ, 4);
              }
            }
          }
        }
      }
    }

    // Lamp collisions (ground level only; skip while cruising overhead on كوبري الدائري)
    if (this.visualRideY < 3.2) {
      let lampRes = this.city.checkLampHit(px, pz, sv, this.vx, this.vz, (s) => this.crash(s, px, pz));
      if (!lampRes.hit && sv > 3) {
        const bumperX = px + fx * (carHalfLen * 0.55);
        const bumperZ = pz + fz * (carHalfLen * 0.55);
        lampRes = this.city.checkLampHit(bumperX, bumperZ, sv, this.vx, this.vz, (s) => this.crash(s, bumperX, bumperZ));
      }
      if (lampRes.hit) {
        this.vx = lampRes.vx;
        this.vz = lampRes.vz;
        this.heaveVel -= 0.7;
        this.say('💡 كسرت عمود إنارة!', 1500);
      }
    }

    // Elevated Ring Road Flyover Jersey Parapet Guardrails (keep cars safely inside elevated viaduct deck)
    if (this.visualRideY > 1.4) {
      for (let fi = 0; fi < RING_FLYOVERS.length; fi++) {
        const f = RING_FLYOVERS[fi];
        const fRes = evalFlyoverDeckY(f, px, pz);
        if (!fRes.onSpan || fRes.y <= 1.8) continue;
        const maxPerp = f.width * 0.5 - carHalfW - 0.9;
        if (fRes.perpDist > maxPerp) {
          const coord = f.axis === 'x' ? pz : px;
          const sign = coord >= f.fixedCoord ? 1 : -1;
          const clamped = f.fixedCoord + sign * maxPerp;
          if (f.axis === 'x') {
            pz = clamped;
            if (sign * this.vz > 0) {
              if (Math.abs(this.vz) > 5) this.emitImpactSparks(px, this.visualRideY + 0.7, pz + sign * carHalfW, 5);
              this.vz *= -0.28;
            }
          } else {
            px = clamped;
            if (sign * this.vx > 0) {
              if (Math.abs(this.vx) > 5) this.emitImpactSparks(px + sign * carHalfW, this.visualRideY + 0.7, pz, 5);
              this.vx *= -0.28;
            }
          }
        }
      }
    }

    // Continental Africa Map perimeter (all 54 African countries' borders remain completely open!)
    if (px < PLAY_MIN_X) {
      px = PLAY_MIN_X;
      if (this.vx < 0) this.vx *= -0.25;
      this.say('حدود خريطة قارة أفريقيا — المحيط الأطلسي', 900);
    } else if (px > PLAY_MAX_X) {
      px = PLAY_MAX_X;
      if (this.vx > 0) this.vx *= -0.25;
      this.say('حدود خريطة قارة أفريقيا — المحيط الهندي', 900);
    }
    if (pz < PLAY_MIN_Z) {
      pz = PLAY_MIN_Z;
      if (this.vz < 0) this.vz *= -0.25;
      this.say('حدود خريطة قارة أفريقيا — البحر المتوسط', 900);
    } else if (pz > PLAY_MAX_Z) {
      pz = PLAY_MAX_Z;
      if (this.vz > 0) this.vz *= -0.25;
      this.say('حدود خريطة قارة أفريقيا — رأس الرجاء الصالح', 900);
    }
    if (Math.abs(pz - BORDER_LINE_Z) < 28 && px > -11000 && px < 3900 && now - this.lastBorderBannerAt > 20) {
      this.lastBorderBannerAt = now;
      if (px < -4600) {
        this.say(
          this.vz >= 0
            ? '🇸🇩 مرحباً بك في جمهورية السودان — معبر الكفرة ⇄ الفاشر مفتوح!'
            : '🇱🇾 مرحباً بك في دولة ليبيا — معبر الكفرة ⇄ الفاشر مفتوح!',
          2800
        );
      } else {
        this.say(
          this.vz >= 0
            ? '🇸🇩 مرحباً بك في جمهورية السودان — المعبر الحدودي مفتوح!'
            : '🇪🇬 مرحباً بك في جمهورية مصر العربية — المعبر الحدودي مفتوح!',
          2800
        );
      }
    }
    if (Math.abs(px - EGYPT_LIBYA_BORDER_X) < 32 && pz > -3800 && pz < 1000 && now - this.lastLibyaBorderBannerAt > 20) {
      this.lastLibyaBorderBannerAt = now;
      this.say(
        this.vx <= 0
          ? '🇱🇾 مرحباً بك في دولة ليبيا — المعبر الحدودي مفتوح!'
          : '🇪🇬 مرحباً بك في جمهورية مصر العربية — معبر السلوم / سيوة مفتوح!',
        2800
      );
    }

    // Coastal Sea & Nile River Water Guard (bridges over highways stay seamlessly drivable!)
    const { dist: currRoadDist } = getMinRoadDistance(px, pz);
    const onPavedRoad = currRoadDist < 2.5;
    if (!onPavedRoad && isWaterAt(px, pz)) {
      px = this.safePx;
      pz = this.safePz;
      this.vx *= -0.3;
      this.vz *= -0.3;
      this.say('🌊 منطقة مياه — اعبر من الكوبري أو الطريق الساحلي!', 1400);
    } else if (!isWaterAt(px, pz) || onPavedRoad) {
      this.safePx = px;
      this.safePz = pz;
    }

    // Smooth Egypt Terrain + Elevated Ring Road Flyover Height & Second-Order Spring-Damper Suspension
    const flyoverY = getRoadElevationAt(px, pz, this.visualRideY);
    const rideBaseY = flyoverY > 0.05 ? flyoverY : onPavedRoad ? 0.0 : Math.max(0, getEgyptTerrainHeight(px, pz));
    if (Math.abs(rideBaseY - this.prevRideBaseY) > 0.25 && flyoverY <= 0.05) {
      const stepDelta = rideBaseY - this.prevRideBaseY;
      this.heaveVel += THREE.MathUtils.clamp(stepDelta > 0 ? -1.1 : 0.9, -1.6, 1.6);
    }
    this.prevRideBaseY = rideBaseY;
    this.visualRideY = THREE.MathUtils.damp(this.visualRideY, rideBaseY, flyoverY > 0.05 ? 28 : 18, dt);

    const roadTexture =
      sv > 4
        ? (Math.sin(now * 26 + px * 0.55 + pz * 0.55) * 0.65 + Math.sin(now * 43 + pz * 0.8) * 0.35) *
          Math.min(1, sv / 25) *
          (!onPavedRoad ? 0.022 : 0.0065)
        : 0;

    // 2nd-order damped harmonic springs for realistic body squat, brake dive, corner roll & curb bounce
    const targetPitch = THREE.MathUtils.clamp(a * 0.0028 + this.shiftKick * 0.025, -0.068, 0.068);
    const latForce = this.steer * Math.min(1, sv / 22) * 0.056 + vl * 0.0036;
    const targetRoll = THREE.MathUtils.clamp(-latForce, -0.075, 0.075);

    this.pitchVel += ((targetPitch - this.pitch) * 68 - this.pitchVel * 11.5) * dt;
    this.pitch += this.pitchVel * dt;

    this.rollVel += ((targetRoll - this.roll) * 74 - this.rollVel * 12.0) * dt;
    this.roll += this.rollVel * dt;

    this.heaveVel += (-this.heave * 115 - this.heaveVel * 13.5) * dt;
    this.heave = THREE.MathUtils.clamp(this.heave + this.heaveVel * dt, -0.14, 0.14);

    this.playerCar.group.position.set(px, this.visualRideY, pz);
    this.playerCar.group.rotation.y = this.heading;

    this.playerCar.bodyTiltGroup.rotation.x = this.pitch;
    this.playerCar.bodyTiltGroup.rotation.z = this.roll;
    this.playerCar.bodyTiltGroup.position.y = this.heave + roadTexture;

    // Lifelike 4-wheel kinematics: Ackermann steering, caster/camber lean, handbrake rear lockup,
    // ABS braking cadence, independent 4-corner curb compliance & high-speed radial spoke blur
    const wr = this.playerSpec.wheelRadius * CAR_SCALE;
    const isLaunchBurnout = gas && !locked && sv < 16 && this.vf >= -0.2;
    const rearSpinMult = isLaunchBurnout ? 1.85 : 1.0;
    const absBrakeSlip = brk && !gas && sv > 6 ? 0.82 * (0.86 + 0.14 * Math.sin(now * 58)) : 1.0;
    const cosH = Math.cos(this.heading);
    const sinH = Math.sin(this.heading);

    const pWheels = this.playerCar.wheels;
    for (let idx = 0; idx < pWheels.length; idx++) {
      const w = pWheels[idx];
      let wheelSpeed = w.isFront ? this.vf : this.vf * rearSpinMult + (isLaunchBurnout ? 6.5 : 0);
      if (!w.isFront && hb && sv > 0.8) {
        wheelSpeed = 0; // Handbrake locks the rear wheels cleanly while sliding!
      } else {
        wheelSpeed *= absBrakeSlip;
      }

      w.spinGroup.rotation.x -= (wheelSpeed * dt) / wr;

      // Speed-based radial motion blur disc (eliminates spoke strobe above ~48 km/h)
      const absWheelSpd = Math.abs(wheelSpeed);
      w.blurDisc.visible = absWheelSpd > 13.5;
      w.blurMat.opacity = THREE.MathUtils.clamp((absWheelSpd - 13.5) / 28, 0, 0.72);

      // Ackermann front wheel steering (inner wheel cuts sharper than outer wheel) + caster/camber lean
      if (w.isFront) {
        const isInner = w.side * this.steer > 0;
        const ackermann = Math.abs(this.steer) > 0.02 ? (isInner ? 1.13 : 0.87) : 1.0;
        const steerAng = -this.steer * 0.48 * ackermann;
        w.steerPivot.rotation.y = steerAng;
        w.suspPivot.rotation.z = w.side * 0.014 + steerAng * 0.14;
      } else {
        w.suspPivot.rotation.z = w.side * 0.018;
      }

      // Independent 4-corner terrain & micro-bump compliance so every tire sits flush on asphalt/desert
      const wx = px + (w.xLocal * cosH + w.zLocal * sinH) * CAR_SCALE;
      const wz = pz + (-w.xLocal * sinH + w.zLocal * cosH) * CAR_SCALE;
      const wOnRoad = getMinRoadDistance(wx, wz).dist < 2.5;
      const wFlyY = this.visualRideY > 0.25 ? getRoadElevationAt(wx, wz, this.visualRideY) : 0;
      const wheelGroundY = wFlyY > 0.05 ? wFlyY : wOnRoad ? 0.0 : Math.max(0, getEgyptTerrainHeight(wx, wz));
      const curbDelta = THREE.MathUtils.clamp((wheelGroundY - this.visualRideY) / CAR_SCALE, -0.35, 0.35);
      const cornerBump =
        sv > 4
          ? Math.sin(now * 31 + wx * 0.7 + wz * 0.65) * 0.0065 * Math.min(1, sv / 24)
          : 0;
      const cornerComp = -w.side * this.steer * Math.min(1, sv / 24) * 0.018;
      const downforceSquat = -Math.min(0.014, (sv * sv) / 280000);
      this.suspOffsets[idx] = THREE.MathUtils.damp(
        this.suspOffsets[idx],
        curbDelta + cornerBump + cornerComp + downforceSquat,
        22,
        dt
      );
      w.suspPivot.position.y = this.suspOffsets[idx];
    }

    // Animated cockpit steering wheel
    this.playerCar.steeringWheel.rotation.z = -this.steer * 1.15;

    // Taillights, Dynamic Red Ground Spill, Glowing Brake Rotors, Active Wing, Nitro & Exhaust Backfire
    const brakingNow = brk || hb;
    this.playerCar.tailMaterial.emissiveIntensity = brakingNow ? 6.2 : 1.7;
    if (this.playerCar.tailPointLight) {
      const targetTailLight = brakingNow ? 9.5 : 0.7 + this.dayCycleNightBlend * 2.1;
      this.playerCar.tailPointLight.intensity = THREE.MathUtils.damp(
        this.playerCar.tailPointLight.intensity,
        targetTailLight,
        14,
        dt
      );
    }

    const targetHeat = brakingNow && sv > 14 ? Math.min(2.6, sv / 22) : 0;
    this.brakeHeat = THREE.MathUtils.damp(this.brakeHeat, targetHeat, targetHeat > this.brakeHeat ? 6 : 2.2, dt);
    this.playerCar.rotorMaterial.emissiveIntensity = this.brakeHeat;
    if (this.playerCar.activeWing) {
      const targetWingPitch = brk && sv > 18 ? 0.34 : nt ? -0.06 : 0;
      this.playerCar.activeWing.rotation.x = THREE.MathUtils.damp(
        this.playerCar.activeWing.rotation.x,
        targetWingPitch,
        10,
        dt
      );
    }
    const pFlames = this.playerCar.flames;
    for (let fi = 0; fi < pFlames.length; fi++) {
      const f = pFlames[fi];
      f.visible = nt;
      if (nt) {
        f.scale.set(0.85 + Math.random() * 0.45, 0.75 + Math.random() * 0.9, 0.85 + Math.random() * 0.45);
      }
    }
    (this.playerCar.underglow.material as THREE.MeshBasicMaterial).opacity = nt ? 0.28 : 0;

    // Drift / Burnout / ABS Lockup Skid Marks, Billowing Tire Smoke, Exhaust Vapor & Wheel Wake
    const slipSpeed = Math.abs(vl);
    const isFrontLockup = brk && sv > 26 && Math.abs(this.steer) > 0.28;
    const isDrifting = (slipSpeed > 2.6 && sv > 7) || (hb && sv > 8) || (isLaunchBurnout && sv > 1.2);
    const hwRear = this.playerSpec.width * 0.56 * CAR_SCALE;
    const rearDist = this.playerSpec.wheelBaseRear * LONG_STRETCH * CAR_SCALE;
    const frontDist = this.playerSpec.wheelBaseFront * LONG_STRETCH * CAR_SCALE;
    const lx = px - rx * hwRear - fx * rearDist;
    const lz = pz - rz * hwRear - fz * rearDist;
    const rxp = px + rx * hwRear - fx * rearDist;
    const rzp = pz + rz * hwRear - fz * rearDist;

    if (isDrifting || isFrontLockup) {
      const inten = Math.min(
        1,
        (slipSpeed + (hb ? 6.5 : 0) + (isLaunchBurnout ? 5.5 : 0) + (isFrontLockup ? 4 : 0)) / 16
      );
      if (isDrifting) {
        this.skidMarks.emit(0, lx, lz, this.heading, inten);
        this.skidMarks.emit(1, rxp, rzp, this.heading, inten);
      } else {
        this.skidMarks.resetTrail(0);
        this.skidMarks.resetTrail(1);
      }
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.026;
        if (isDrifting) {
          this.emitTireSmoke(lx, this.visualRideY, lz, this.vx, this.vz, -rx, -rz, inten);
          this.emitTireSmoke(rxp, this.visualRideY, rzp, this.vx, this.vz, rx, rz, inten);
        }
        if (isFrontLockup) {
          const flx = px - rx * hwRear - fx * frontDist;
          const flz = pz - rz * hwRear - fz * frontDist;
          const frx = px + rx * hwRear - fx * frontDist;
          const frz = pz + rz * hwRear - fz * frontDist;
          this.emitTireSmoke(flx, this.visualRideY, flz, this.vx, this.vz, -rx, -rz, 0.38);
          this.emitTireSmoke(frx, this.visualRideY, frz, this.vx, this.vz, rx, rz, 0.38);
        }
      }
    } else {
      this.skidMarks.resetTrail(0);
      this.skidMarks.resetTrail(1);
    }

    // Realistic Exhaust Pipe Smoke (gentle idle vapor + thick launch/throttle/upshift exhaust plumes)
    this.exhaustSmokeTimer -= dt;
    const exhaustDemand =
      this.backfireTimer > 0
        ? 0.92
        : gas && !nt && sv < 38
        ? 0.72
        : gas && !nt
        ? 0.44
        : !nt && sv < 10
        ? 0.22
        : 0;
    if (exhaustDemand > 0 && this.exhaustSmokeTimer <= 0) {
      this.exhaustSmokeTimer = this.backfireTimer > 0 ? 0.025 : gas ? 0.048 : 0.14;
      const rearTipBase = this.playerRearTipDist;
      const rearTipY = this.visualRideY + 0.34 * CAR_SCALE;
      const hwPipe = this.playerSpec.width * 0.6 * CAR_SCALE;
      const pipeSpread = this.playerSpec.tripleExhaust ? 0.11 : this.playerSpec.centerExhaust ? 0.16 : 0.54;
      const ejectSpd = 2.8 + exhaustDemand * 7.5;
      const exVx = this.vx * 0.42 - fx * ejectSpd;
      const exVz = this.vz * 0.42 - fz * ejectSpd;
      const p1x = px - rx * hwPipe * pipeSpread - fx * rearTipBase;
      const p1z = pz - rz * hwPipe * pipeSpread - fz * rearTipBase;
      this.emitExhaustSmoke(p1x, rearTipY, p1z, exVx, exVz, exhaustDemand);
      if (this.playerSpec.tripleExhaust || gas || this.backfireTimer > 0) {
        const p2x = px + rx * hwPipe * pipeSpread - fx * rearTipBase;
        const p2z = pz + rz * hwPipe * pipeSpread - fz * rearTipBase;
        this.emitExhaustSmoke(p2x, rearTipY, p2z, exVx, exVz, exhaustDemand);
      }
    }

    if (sv > 20 || (!onPavedRoad && sv > 8)) {
      this.wakeTimer -= dt;
      if (this.wakeTimer <= 0) {
        this.wakeTimer = !onPavedRoad ? 0.045 : 0.065;
        this.emitWheelWake(lx, this.visualRideY, lz, !onPavedRoad);
        this.emitWheelWake(rxp, this.visualRideY, rzp, !onPavedRoad);
      }
    }

    // Update 3D Sparks, Turbulent Tire Smoke, Exhaust Vapor, Wheel Wake & Impact Flash Light
    this.impactLight.intensity = THREE.MathUtils.damp(this.impactLight.intensity, 0, 12, dt);
    this.impactFlash = THREE.MathUtils.damp(this.impactFlash, 0, 10, dt);

    for (let i = 0; i < this.fxSparks.length; i++) {
      const sp = this.fxSparks[i];
      if (sp.userData.life > 0) {
        sp.userData.life -= dt * 1.45;
        sp.userData.vel.y -= 24 * dt;
        sp.position.addScaledVector(sp.userData.vel, dt);
        if (sp.position.y < 0.08) {
          sp.position.y = 0.08;
          sp.userData.vel.y *= -0.42;
        }
        (sp.material as THREE.SpriteMaterial).opacity = Math.max(0, sp.userData.life * 1.6);
        if (sp.userData.life <= 0) sp.visible = false;
      }
    }
    for (let i = 0; i < this.fxSmoke.length; i++) {
      const sm = this.fxSmoke[i];
      if (sm.userData.life > 0) {
        sm.userData.life -= dt * 0.88;
        sm.userData.vel.x *= Math.exp(-dt * 1.5);
        sm.userData.vel.z *= Math.exp(-dt * 1.5);
        sm.position.addScaledVector(sm.userData.vel, dt);
        const smMat = sm.material as THREE.SpriteMaterial;
        smMat.rotation += sm.userData.rotSpeed * dt;
        const age = 1 - Math.max(0, sm.userData.life);
        sm.scale.setScalar(sm.userData.baseScale * (1 + age * 2.65));
        smMat.opacity = Math.max(0, Math.min(1, sm.userData.life) * (sm.userData.maxOpacity || 0.42));
        if (sm.userData.life <= 0) sm.visible = false;
      }
    }
    for (let i = 0; i < this.fxExhaust.length; i++) {
      const ex = this.fxExhaust[i];
      if (ex.userData.life > 0) {
        ex.userData.life -= dt * 1.25;
        ex.userData.vel.x *= Math.exp(-dt * 2.4);
        ex.userData.vel.z *= Math.exp(-dt * 2.4);
        ex.position.addScaledVector(ex.userData.vel, dt);
        const exMat = ex.material as THREE.SpriteMaterial;
        exMat.rotation += ex.userData.rotSpeed * dt;
        const age = 1 - Math.max(0, ex.userData.life);
        ex.scale.setScalar(ex.userData.baseScale * (1 + age * 3.1));
        exMat.opacity = Math.max(0, Math.min(1, ex.userData.life) * (ex.userData.maxOpacity || 0.24));
        if (ex.userData.life <= 0) ex.visible = false;
      }
    }
    for (let i = 0; i < this.fxWake.length; i++) {
      const wk = this.fxWake[i];
      if (wk.userData.life > 0) {
        wk.userData.life -= dt * 2.4;
        wk.position.addScaledVector(wk.userData.vel, dt);
        const age = 1 - Math.max(0, wk.userData.life);
        wk.scale.setScalar(wk.userData.baseScale * (1 + age * 1.6));
        (wk.material as THREE.SpriteMaterial).opacity = Math.max(0, wk.userData.life * 0.34);
        if (wk.userData.life <= 0) wk.visible = false;
      }
    }

    // Race logic & Rivals
    let countdownText = '';
    let placeText = 'تجول حر';
    let timerText = '';

    if (this.raceStatus === 'cd') {
      this.cd -= dt;
      countdownText = this.cd > 0 ? String(Math.ceil(this.cd)) : '';
      placeText = '5 / 5';
      if (this.cd <= 0) {
        this.raceStatus = 'go';
        this.say('🏁 انطلق!', 1100);
      }
    }

    if (this.raceStatus === 'go' || this.raceStatus === 'fin') {
      if (this.raceStatus === 'go') this.raceTimer += dt;
      const pd = STREET_RACE_START_Z - pz;
      for (let i = 0; i < this.rivals.length; i++) {
        const r = this.rivals[i];
        const d = STREET_RACE_START_Z - r.car.group.position.z;
        const tg = r.baseSpeed + THREE.MathUtils.clamp((pd - d) * 0.14, -14, 14);
        const prevV = r.v;
        r.v += (tg - r.v) * Math.min(1, dt * 0.95);
        const rAccel = (r.v - prevV) / Math.max(0.005, dt);
        r.vxOff *= Math.exp(-dt * 3.5);
        r.spin *= Math.exp(-dt * 5.0);

        const nextZ = Math.max(STREET_RACE_END_Z - 45, r.car.group.position.z - r.v * dt);
        const laneTarget = STREET_RACE_X + r.x0 + Math.sin(this.raceTimer * 0.65 + i * 1.4) * 1.35;
        const dxLane = laneTarget - r.car.group.position.x;
        const latStep = dxLane * Math.min(1, dt * 2.1) + r.vxOff * dt;
        r.car.group.position.z = nextZ;
        r.car.group.position.x += latStep;

        // Rival cars steer naturally into lane changes with body pitch & roll
        const desiredYaw = THREE.MathUtils.clamp(-dxLane * 0.08, -0.22, 0.22);
        r.heading = THREE.MathUtils.damp(r.heading, desiredYaw, 6, dt);
        r.steer = THREE.MathUtils.damp(r.steer, THREE.MathUtils.clamp(-desiredYaw * 2.2, -0.42, 0.42), 9, dt);
        r.pitch = THREE.MathUtils.damp(r.pitch, THREE.MathUtils.clamp(rAccel * 0.0022, -0.045, 0.045), 7, dt);
        r.roll = THREE.MathUtils.damp(r.roll, THREE.MathUtils.clamp(-desiredYaw * 0.18, -0.045, 0.045), 7, dt);

        r.car.group.rotation.y = r.heading + r.spin;
        r.car.bodyTiltGroup.rotation.x = r.pitch;
        r.car.bodyTiltGroup.rotation.z = r.roll;
        r.car.tailMaterial.emissiveIntensity = rAccel < -3.5 ? 5.2 : 1.7;

        // Player vs Rival OBB collision
        if (r.car.group.visible) {
          const rxp = r.car.group.position.x;
          const rzp = r.car.group.position.z;
          if (Math.abs(px - rxp) < 8 && Math.abs(pz - rzp) < 8) {
            const rhw = r.spec.width * 0.62 * CAR_SCALE;
            const rhl = 2.35 * LONG_STRETCH * CAR_SCALE;
            const hit = this.resolveOBB(px, pz, carHalfW, carHalfLen, this.heading, rxp, rzp, rhw, rhl, r.heading + r.spin);
            if (hit) {
              px += hit.nx * hit.pen * 0.55;
              pz += hit.nz * hit.pen * 0.55;
              r.car.group.position.x -= hit.nx * hit.pen * 0.45;
              r.car.group.position.z -= hit.nz * hit.pen * 0.45;

              const relVx = this.vx - r.vxOff;
              const relVz = this.vz + r.v;
              const relVn = relVx * hit.nx + relVz * hit.nz;
              if (relVn < 0) {
                const j = -(1 + 0.35) * relVn * 0.55;
                this.vx += hit.nx * j;
                this.vz += hit.nz * j;
                r.vxOff -= hit.nx * j * 0.9;
                r.v = Math.max(8, r.v + hit.nz * j * 0.6);
                r.spin += THREE.MathUtils.clamp(-hit.nx * 0.14, -0.35, 0.35);
                const rivalArm = ((rxp - px) * hit.nz - (rzp - pz) * hit.nx) / Math.max(1, carHalfLen);
                this.angularVel -= THREE.MathUtils.clamp(rivalArm * Math.abs(relVn) * 0.08, -1.6, 1.6);
                this.crash(Math.min(1.4, Math.abs(relVn) / 36 + 0.25), (px + rxp) * 0.5, (pz + rzp) * 0.5);
              }
            }
          }
        }

        const rwr = r.spec.wheelRadius * CAR_SCALE;
        const rSpd = Math.abs(r.v);
        const rWheels = r.car.wheels;
        for (let wi = 0; wi < rWheels.length; wi++) {
          const w = rWheels[wi];
          w.spinGroup.rotation.x -= (r.v * dt) / rwr;
          w.blurDisc.visible = rSpd > 13.5;
          w.blurMat.opacity = THREE.MathUtils.clamp((rSpd - 13.5) / 28, 0, 0.68);
          if (w.isFront) {
            const isInner = w.side * -r.steer > 0;
            const ackermann = Math.abs(r.steer) > 0.02 ? (isInner ? 1.12 : 0.88) : 1.0;
            w.steerPivot.rotation.y = r.steer * ackermann;
          }
        }
      }

      let aheadCount = 0;
      for (let i = 0; i < this.rivals.length; i++) {
        if (this.rivals[i].car.group.position.z < pz) aheadCount++;
      }
      const pos = 1 + aheadCount;
      placeText = `${pos} / 5`;
      timerText = `${this.raceTimer.toFixed(1)} ث`;

      if (this.raceStatus === 'go' && pz < STREET_RACE_END_Z) {
        this.raceStatus = 'fin';
        this.finTimer = 5.5;
        if (pos === 1 && (this.bestRaceTime === null || this.raceTimer < this.bestRaceTime)) {
          this.bestRaceTime = this.raceTimer;
        }
        this.say(`🏁 المركز ${pos} — ${this.raceTimer.toFixed(1)} ثانية`, 5500);
      }
      if (this.raceStatus === 'fin') {
        this.finTimer -= dt;
        if (this.finTimer <= 0) {
          this.raceStatus = 'free';
          for (let i = 0; i < this.rivals.length; i++) {
            this.rivals[i].car.group.visible = false;
          }
          placeText = 'تجول حر';
          timerText = '';
        }
      }
    }

    // Roadside Fuel Station Auto-Refuel & Egyptian Police Checkpoint Radar Monitoring
    for (let fsi = 0; fsi < this.city.fuelStations.length; fsi++) {
      const fs = this.city.fuelStations[fsi];
      const dx = px - fs.x;
      const dz = pz - fs.z;
      if (dx * dx + dz * dz < fs.radius * fs.radius) {
        if (this.fuel < 99.6 || this.nitro < 99.6) {
          this.fuel = Math.min(100, this.fuel + dt * 65);
          this.nitro = Math.min(100, this.nitro + dt * 50);
          if (now - this.lastRefuelToastAt > 2.6) {
            this.lastRefuelToastAt = now;
            this.say(`⛽ تم التزويد بالوقود والنيترو — ${fs.nameAr}`, 2200);
          }
        }
        break;
      }
    }

    this.radarFlash = THREE.MathUtils.damp(this.radarFlash, 0, 7.5, dt);

    const playerSpeedKmh = sv * 3.6;
    if (Math.abs(this.visualRideY) < 4.0) {
      for (let cpi = 0; cpi < this.city.checkpoints.length; cpi++) {
        const cp = this.city.checkpoints[cpi];
        const dx = px - cp.x;
        const dz = pz - cp.z;
        if (dx * dx + dz * dz < 38 * 38) {
          const prevHit = this.checkpointCooldowns.get(cpi) ?? -20;
          if (now - prevHit > 11) {
            this.checkpointCooldowns.set(cpi, now);
            if (playerSpeedKmh > cp.speedLimit) {
              this.triggerPolicePursuit('radar', playerSpeedKmh, cp.nameAr);
            } else {
              this.say(`🚓 ${cp.nameAr} · مرور آمن ✓`, 1900);
            }
          }
          break;
        }
      }
    }

    // Highway Graph Traffic AI, Heavy Semi-Trucks & High-Speed Police Interceptors
    let policeSlot = 0;
    let activeChasers = 0;
    let minPoliceDist = 9999;

    for (let ti = 0; ti < this.traffic.length; ti++) {
      const t = this.traffic[ti];
      if (!t.ready) this.placeTraffic(t);
      const p = t.car.group.position;
      t.turnCooldown = Math.max(0, t.turnCooldown - dt);

      const dxToPlayer = px - p.x;
      const dzToPlayer = pz - p.z;
      const distToPlayer = Math.hypot(dxToPlayer, dzToPlayer);
      if (t.isPolice) {
        policeSlot++;
        if (distToPlayer < minPoliceDist) minPoliceDist = distToPlayer;
      }

      const isActivePursuit =
        this.wantedLevel > 0 && t.isPolice && policeSlot <= 2 + this.wantedLevel;
      t.pursuing = isActivePursuit;

      let tBaseVx = 0;
      let tBaseVz = 0;

      if (isActivePursuit) {
        activeChasers++;
        // Reposition far-away cruiser onto road near player at realistic cruiser pace
        if (distToPlayer > 360) {
          const behind = 68 + activeChasers * 18;
          const sx = px - fx * behind + rx * ((activeChasers % 2 === 0 ? -1 : 1) * 3.8);
          const sz = pz - fz * behind + rz * ((activeChasers % 2 === 0 ? -1 : 1) * 3.8);
          if (!isWaterAt(sx, sz) || getMinRoadDistance(sx, sz).dist < 4) {
            p.set(sx, this.visualRideY, sz);
            t.heading = this.heading;
            t.curSpeed = THREE.MathUtils.clamp(sv * 0.52, 15, 25);
          }
        }

        // Aim slightly ahead/flank of player at measured patrol/pursuit pace
        const flankSign = policeSlot % 2 === 0 ? 1 : -1;
        const aimLead = Math.min(12, distToPlayer * 0.24);
        const aimX = px + fx * aimLead + rx * (flankSign * (distToPlayer > 12 ? 1.8 : 0.4));
        const aimZ = pz + fz * aimLead + rz * (flankSign * (distToPlayer > 12 ? 1.8 : 0.4));
        t.targetHeading = Math.atan2(-(aimX - p.x), -(aimZ - p.z));

        const hdgErr = wrapAngle(t.targetHeading - t.heading);
        const pursuitCap = Math.min(27 + this.wantedLevel * 3.0, Math.max(15, sv * 0.65 + 3.0));
        const targetPursuitSpd =
          distToPlayer < 6.0 ? Math.max(10, sv * 0.85) : pursuitCap * (Math.abs(hdgErr) > 0.7 ? 0.62 : 1.0);

        const prevSpd = t.curSpeed;
        t.curSpeed = THREE.MathUtils.damp(t.curSpeed, targetPursuitSpd, 2.2, dt);
        const tAccel = (t.curSpeed - prevSpd) / Math.max(0.005, dt);
        t.braking = tAccel < -2.4;

        const turnRate = THREE.MathUtils.clamp(hdgErr * 3.4, -1.85, 1.85) * Math.min(1, t.curSpeed / 4);
        t.heading = wrapAngle(t.heading + turnRate * dt);

        const pfx = -Math.sin(t.heading);
        const pfz = -Math.cos(t.heading);
        tBaseVx = pfx * t.curSpeed;
        tBaseVz = pfz * t.curSpeed;

        t.knockVx *= Math.exp(-dt * 2.8);
        t.knockVz *= Math.exp(-dt * 2.8);
        t.spinVel *= Math.exp(-dt * 4.2);
        t.spin += t.spinVel * dt;
        t.spin *= Math.exp(-dt * 1.8);

        p.x += (tBaseVx + t.knockVx) * dt;
        p.z += (tBaseVz + t.knockVz) * dt;
        const pFlyY = getRoadElevationAt(p.x, p.z, p.y);
        p.y = pFlyY > 0.05 ? pFlyY : getMinRoadDistance(p.x, p.z).dist < 3.5 ? 0 : Math.max(0, getEgyptTerrainHeight(p.x, p.z));

        t.steer = THREE.MathUtils.damp(t.steer, THREE.MathUtils.clamp(turnRate * 0.25, -0.45, 0.45), 11, dt);
        t.pitch = THREE.MathUtils.damp(t.pitch, THREE.MathUtils.clamp(tAccel * 0.0028, -0.048, 0.048), 8, dt);
        t.roll = THREE.MathUtils.damp(t.roll, THREE.MathUtils.clamp(-turnRate * 0.036, -0.052, 0.052), 8, dt);
      } else {
        const tfx = -Math.sin(t.heading);
        const tfz = -Math.cos(t.heading);

        // Congestion zone stop-and-go wave & realistic cruising speeds
        const cz = getCongestionAt(p.x, p.z);
        let desiredSpeed = t.sp;
        let hazard = false;
        if (cz) {
          const wave = THREE.MathUtils.clamp(0.72 + 0.34 * Math.sin(now * 0.65 + ti * 0.45), 0.28, 1.05);
          desiredSpeed = Math.min(desiredSpeed, cz.maxSpeedMs * (0.74 + (ti % 4) * 0.08) * wave);
        }

        // Scan ahead for player or slower traffic in same lane & same vertical elevation level
        if (Math.abs(this.visualRideY - p.y) < 3.2) {
          const toPlayerX = px - p.x;
          const toPlayerZ = pz - p.z;
          const playerFwd = toPlayerX * tfx + toPlayerZ * tfz;
          const playerLat = Math.abs(toPlayerX * -tfz + toPlayerZ * tfx);
          const brakeGap = cz ? (t.isTruck ? 21 : 15.5) : (t.isTruck ? 30 : 22);
          if (playerFwd > 0 && playerFwd < brakeGap && playerLat < 2.8) {
            desiredSpeed = playerFwd < 9.5 ? 0 : Math.min(desiredSpeed, Math.max(0, (playerFwd - 8.5) * 0.68));
            hazard = true;
          }
        }
        const qPlayer = (p.x - px) * (p.x - px) + (p.z - pz) * (p.z - pz);
        if (qPlayer < 520 * 520) {
          for (let oi = 0; oi < this.traffic.length; oi++) {
            if (oi === ti) continue;
            const other = this.traffic[oi].car.group.position;
            const ox = other.x - p.x;
            const oz = other.z - p.z;
            if (Math.abs(ox) > 32 || Math.abs(oz) > 32) continue;
            if (Math.abs(other.y - p.y) > 3.2) continue;
            const fwd = ox * tfx + oz * tfz;
            const safeDist = cz
              ? (t.isTruck || this.traffic[oi].isTruck ? 16 : 11.5)
              : (t.isTruck || this.traffic[oi].isTruck ? 24 : 18);
            if (fwd > 0 && fwd < safeDist && Math.abs(ox * -tfz + oz * tfx) < 2.4) {
              const minGap = t.isTruck || this.traffic[oi].isTruck ? 10.5 : 7.2;
              desiredSpeed = Math.min(desiredSpeed, fwd < minGap ? 0 : this.traffic[oi].curSpeed * 0.9);
              hazard = true;
            }
          }
        }

        const road = EGYPT_ROADS[t.roadIdx];
        const g = ROAD_GRAPH[t.roadIdx];
        t.t += (t.curSpeed * dt * t.d) / g.length;

        // Junction transition onto connected Egyptian highway
        if (t.t >= 0.99 || t.t <= 0.01) {
          const atEnd1 = t.t >= 0.99;
          const jx = atEnd1 ? road.x2 : road.x1;
          const jz = atEnd1 ? road.z2 : road.z1;
          const neighbors = atEnd1 ? g.end1Neighbors : g.end0Neighbors;
          if (neighbors.length > 0 && t.turnCooldown <= 0) {
            const nextIdx = neighbors[Math.floor(Math.random() * neighbors.length)];
            const nr = EGYPT_ROADS[nextIdx];
            const ng = ROAD_GRAPH[nextIdx];
            const dEnd0 = Math.hypot(nr.x1 - jx, nr.z1 - jz);
            const dEnd1 = Math.hypot(nr.x2 - jx, nr.z2 - jz);
            t.roadIdx = nextIdx;
            if (dEnd0 <= dEnd1) {
              t.t = 0.015;
              t.d = 1;
            } else {
              t.t = 0.985;
              t.d = -1;
            }
            t.targetHeading = Math.atan2(-(ng.ux * t.d), -(ng.uz * t.d));
            t.turnCooldown = 1.6;
          } else {
            t.t = THREE.MathUtils.clamp(t.t, 0.02, 0.98);
            t.d = (t.d === 1 ? -1 : 1) as 1 | -1;
            t.targetHeading = Math.atan2(-(g.ux * t.d), -(g.uz * t.d));
            t.turnCooldown = 1.6;
          }
        }

        const curRoad = EGYPT_ROADS[t.roadIdx];
        const curG = ROAD_GRAPH[t.roadIdx];
        const segFx = curG.ux * t.d;
        const segFz = curG.uz * t.d;
        t.targetHeading = Math.atan2(-segFx, -segFz);

        const prevSpd = t.curSpeed;
        const hdgErr = wrapAngle(t.targetHeading - t.heading);
        const turnCornerCap = Math.abs(hdgErr) > 0.25 ? Math.min(desiredSpeed, 13.5) : desiredSpeed;
        t.curSpeed = THREE.MathUtils.damp(t.curSpeed, turnCornerCap, hazard || cz ? 5.2 : 2.8, dt);
        const tAccel = (t.curSpeed - prevSpd) / Math.max(0.005, dt);
        t.braking = tAccel < -1.8 || (hazard && t.curSpeed < 3.5) || (cz !== null && t.curSpeed < cz.maxSpeedMs * 0.72);

        const turnRate = THREE.MathUtils.clamp(hdgErr * 3.8, -1.75, 1.75) * Math.min(1, t.curSpeed / 5);
        t.heading = wrapAngle(t.heading + turnRate * dt);

        // Multi-lane target coordinate across wide 44-52m Ring Road & Egyptian expressways
        const laneOffset = curRoad.width >= 30 ? (t.laneTrack === 0 ? curRoad.width * 0.165 : curRoad.width * 0.31) : (t.laneTrack === 0 ? curRoad.width * 0.175 : curRoad.width * 0.33);
        const laneTargetX = curRoad.x1 + (curRoad.x2 - curRoad.x1) * t.t + -segFz * laneOffset;
        const laneTargetZ = curRoad.z1 + (curRoad.z2 - curRoad.z1) * t.t + segFx * laneOffset;

        t.knockVx *= Math.exp(-dt * 2.5);
        t.knockVz *= Math.exp(-dt * 2.5);
        t.spinVel *= Math.exp(-dt * 3.8);
        t.spin += t.spinVel * dt;
        t.spin *= Math.exp(-dt * 1.5);

        p.x += (laneTargetX - p.x) * Math.min(1, dt * 6.5) + t.knockVx * dt;
        p.z += (laneTargetZ - p.z) * Math.min(1, dt * 6.5) + t.knockVz * dt;
        p.y = getRoadElevationAt(p.x, p.z, p.y, curRoad.id);
        tBaseVx = segFx * t.curSpeed;
        tBaseVz = segFz * t.curSpeed;

        t.steer = THREE.MathUtils.damp(t.steer, THREE.MathUtils.clamp(turnRate * 0.28, -0.42, 0.42), 10, dt);
        t.pitch = THREE.MathUtils.damp(t.pitch, THREE.MathUtils.clamp(tAccel * 0.0028, -0.045, 0.045), 8, dt);
        t.roll = THREE.MathUtils.damp(t.roll, THREE.MathUtils.clamp(-turnRate * 0.036, -0.048, 0.048), 8, dt);
      }

      const tHeading = t.heading + t.spin;
      t.car.group.rotation.y = tHeading;
      t.car.bodyTiltGroup.rotation.x = t.pitch;
      t.car.bodyTiltGroup.rotation.z = t.roll;
      t.car.tailMaterial.emissiveIntensity = t.braking ? 5.6 : 1.5;

      if (t.car.policeLights) {
        const strobeRate = isActivePursuit ? 18 : 11;
        const strobe = Math.sin(now * strobeRate + ti * 1.3) > 0;
        t.car.policeLights.red.emissiveIntensity = strobe ? 7.5 : 0.35;
        t.car.policeLights.blue.emissiveIntensity = strobe ? 0.35 : 7.5;
        const haloStrength = isActivePursuit ? 0.96 : 0.38;
        (t.car.policeLights.redHalo.material as THREE.SpriteMaterial).opacity = strobe ? haloStrength : 0.06;
        (t.car.policeLights.blueHalo.material as THREE.SpriteMaterial).opacity = strobe ? 0.06 : haloStrength;
        const ww = isActivePursuit ? 0.72 : 0.0;
        (t.car.policeLights.wigwagL.material as THREE.SpriteMaterial).opacity = strobe ? ww : 0;
        (t.car.policeLights.wigwagR.material as THREE.SpriteMaterial).opacity = strobe ? 0 : ww;
      }

      const dx = p.x - px;
      const dz = p.z - pz;
      const q = dx * dx + dz * dz;
      const maxRangeSq = isActivePursuit ? 1600 * 1600 : 1200 * 1200;
      t.car.group.visible = q < (t.isTruck ? 860 * 860 : 680 * 680) || isActivePursuit;
      if (
        q > maxRangeSq ||
        p.x < PLAY_MIN_X ||
        p.x > PLAY_MAX_X ||
        p.z < PLAY_MIN_Z ||
        p.z > PLAY_MAX_Z
      ) {
        this.placeTraffic(t);
      } else if (Math.abs(this.visualRideY - p.y) < 3.2 && q < (t.isTruck ? 180 : 64)) {
        const thw = t.halfW ?? t.spec.width * 0.62 * CAR_SCALE;
        const thl = t.halfL ?? 2.35 * LONG_STRETCH * CAR_SCALE;
        const hit = this.resolveOBB(px, pz, carHalfW, carHalfLen, this.heading, p.x, p.z, thw, thl, tHeading);
        if (hit) {
          const pPush = t.isTruck ? 0.85 : 0.6;
          px += hit.nx * hit.pen * pPush;
          pz += hit.nz * hit.pen * pPush;
          p.x -= hit.nx * hit.pen * (1 - pPush);
          p.z -= hit.nz * hit.pen * (1 - pPush);

          const tvx = tBaseVx + t.knockVx;
          const tvz = tBaseVz + t.knockVz;
          const relVx = this.vx - tvx;
          const relVz = this.vz - tvz;
          const relVn = relVx * hit.nx + relVz * hit.nz;

          if (relVn < 0) {
            const mPlayer = this.playerSpec.massKg;
            const mTraffic = t.isTruck ? 14500 : t.spec.massKg;
            const invMassSum = 1 / mPlayer + 1 / mTraffic;
            const restitution = 0.34;
            const impulse = (-(1 + restitution) * relVn) / invMassSum;

            this.vx += (impulse / mPlayer) * hit.nx;
            this.vz += (impulse / mPlayer) * hit.nz;
            this.vx *= 0.88;
            this.vz *= 0.88;

            t.knockVx -= (impulse / mTraffic) * hit.nx;
            t.knockVz -= (impulse / mTraffic) * hit.nz;

            const impactSpeed = Math.abs(relVn);
            const crossArm = ((p.x - px) * hit.nz - (p.z - pz) * hit.nx) / Math.max(1, carHalfLen);
            this.angularVel -= THREE.MathUtils.clamp(crossArm * impactSpeed * 0.08, -2.2, 2.2);
            t.spinVel += THREE.MathUtils.clamp(crossArm * impactSpeed * (t.isTruck ? 0.04 : 0.14), -4.0, 4.0);

            if (impactSpeed > 3.2) {
              this.heaveVel -= Math.min(1.4, impactSpeed * 0.05);
              this.crash(Math.min(1.5, impactSpeed / 32 + 0.25), (px + p.x) * 0.5, (pz + p.z) * 0.5);
              if (t.isPolice || impactSpeed > 18) {
                this.triggerPolicePursuit('crash', playerSpeedKmh);
              }
            }
          }
        }
      }
      if (t.car.group.visible && q <= 220 * 220) {
        const twr = t.wheelR ?? t.spec.wheelRadius * CAR_SCALE;
        const tSpd = Math.abs(t.curSpeed);
        const tWheels = t.car.wheels;
        for (let wi = 0; wi < tWheels.length; wi++) {
          const w = tWheels[wi];
          w.spinGroup.rotation.x -= (t.curSpeed * dt) / twr;
          w.blurDisc.visible = tSpd > 13.5;
          w.blurMat.opacity = THREE.MathUtils.clamp((tSpd - 13.5) / 28, 0, 0.65);
          if (w.isFront) {
            const isInner = w.side * -t.steer > 0;
            const ackermann = Math.abs(t.steer) > 0.02 ? (isInner ? 1.12 : 0.88) : 1.0;
            w.steerPivot.rotation.y = t.steer * ackermann;
          }
        }
      }
    }

    this.pursuitCount = activeChasers;
    if (this.wantedLevel > 0) {
      if (minPoliceDist < 240) {
        this.pursuitTimer = Math.max(this.pursuitTimer, 16);
      } else {
        this.pursuitTimer -= dt;
      }
      if (this.pursuitTimer <= 0) {
        this.wantedLevel = 0;
        this.pursuitCount = 0;
        this.radarSpeedKmh = 0;
        this.audio.updateSiren(false, 0);
        this.say('✅ تم الإفلات من مطاردة الشرطة!', 2400);
      } else {
        const proximity = THREE.MathUtils.clamp(1 - minPoliceDist / 260, 0.12, 1);
        this.audio.updateSiren(true, proximity);
      }
    } else {
      this.audio.updateSiren(false, 0);
    }

    this.playerCar.group.position.x = px;
    this.playerCar.group.position.z = pz;

    // Gears, RPM, Exhaust Backfire Pops, Live Dashboard & Audio
    const band = (maxMs / 6) * 0.96;
    const gear: string | number =
      this.vf < -0.5 ? 'R' : Math.min(6, 1 + Math.floor(Math.max(this.vf, 0) / band));
    const redline = this.playerSpec.redlineRpm;
    const gearRatio =
      gear === 'R'
        ? Math.min(1, -this.vf / 15)
        : gear === 6
        ? THREE.MathUtils.clamp((this.vf - 5 * band) / (vm - 5 * band), 0, 1)
        : (Math.max(this.vf, 0) - ((gear as number) - 1) * band) / band;
    const targetRpm = 900 + gearRatio * (redline - 1200) + (driveThrottle ? 380 : 0);
    this.rpm = THREE.MathUtils.damp(this.rpm, targetRpm, 11, dt);

    // Exhaust backfire pop on upshift or high-RPM throttle lift-off!
    const upshift = typeof gear === 'number' && typeof this.prevGear === 'number' && gear > this.prevGear && gas;
    const liftOffPop = this.prevGas && !gas && this.rpm > redline * 0.64 && sv > 14;
    if (upshift) {
      this.backfireTimer = 0.11;
      this.shiftKick = 0.45;
    } else if (liftOffPop) {
      this.backfireTimer = 0.085;
    }
    this.prevGear = gear;
    this.prevGas = gas;
    this.backfireTimer = Math.max(0, this.backfireTimer - dt);
    this.shiftKick = THREE.MathUtils.damp(this.shiftKick, 0, 9, dt);

    const bfActive = !nt && this.backfireTimer > 0;
    const bfs = this.playerCar.backfireFlashes;
    for (let bi = 0; bi < bfs.length; bi++) {
      const bf = bfs[bi];
      bf.visible = bfActive && Math.random() > 0.22;
      if (bf.visible) {
        bf.scale.set(0.8 + Math.random() * 0.6, 0.7 + Math.random() * 0.85, 0.8 + Math.random() * 0.6);
      }
    }
    if (this.playerCar.exhaustPointLight) {
      if (nt) {
        this.playerCar.exhaustPointLight.color.setHex(0x2ebdff);
        this.playerCar.exhaustPointLight.intensity = 15 + Math.random() * 6;
      } else if (bfActive) {
        this.playerCar.exhaustPointLight.color.setHex(0xff7d1e);
        this.playerCar.exhaustPointLight.intensity = 14 + Math.random() * 5;
      } else {
        this.playerCar.exhaustPointLight.intensity = THREE.MathUtils.damp(
          this.playerCar.exhaustPointLight.intensity,
          0,
          18,
          dt
        );
      }
    }

    const speedKmh = sv * 3.6;
    if (this.camMode === 2) {
      this.dashCluster.update(speedKmh, this.rpm, redline, gear);
    }
    this.audio.update(this.rpm, driveThrottle, nt, isDrifting ? Math.min(1, slipSpeed / 14) : 0);

    // City update & Texel-Snapped Sun/Rim follow (aligned with SkyCloudSystem azimuth)
    this.city.update(dt, now, this.settings.reflections && this.settings.quality !== 'low', px, pz);
    const snapX = Math.round(px * 2) * 0.5;
    const snapZ = Math.round(pz * 2) * 0.5;
    const sunDist = 420;
    this.sunLight.position.set(
      snapX + this._sunDir.x * sunDist,
      Math.max(82, this._sunDir.y * sunDist),
      snapZ + this._sunDir.z * sunDist
    );
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.rimLight.position.set(snapX - this._sunDir.x * 280, 150, snapZ + 220);
    this.rimLight.target.position.set(snapX, 0, snapZ);

    // Static high-res PMREM city & sky reflections (zero per-frame CubeCamera stutter)
    const targetEnv = this.settings.reflections ? this.envTex : null;
    if (this.playerCar.paintMaterial.envMap !== targetEnv) {
      setSharedCarEnvMap(this.carAssets, targetEnv);
      this.playerCar.setEnvMap(targetEnv);
    }

    // Camera choreography (4 modes — natural velocity-aligned lag + G-force weight + spring smoothness)
    const velHeading = sv > 5 && this.vf > 1 ? Math.atan2(-this.vx, -this.vz) : this.heading;
    const desiredCamHdg = this.heading + wrapAngle(velHeading - this.heading) * 0.38;
    const camDiff = wrapAngle(desiredCamHdg - this.camHeading);
    this.camHeading = wrapAngle(this.camHeading + camDiff * (1 - Math.exp(-dt * 5.2)));

    const sh = Math.sin(this.heading);
    const ch = Math.cos(this.heading);
    const csh = Math.sin(this.camHeading);
    const cch = Math.cos(this.camHeading);
    let targetCamX = px;
    let targetCamY = 4;
    let targetCamZ = pz;
    let lookX = px;
    let lookY = 1.2;
    let lookZ = pz;

    if (this.camMode === 0) {
      const accelPull = THREE.MathUtils.clamp(this.prevAccel * 0.022, -0.35, 0.48);
      const d = 5.1 + sv * 0.015 + this.shiftKick * 0.4 + accelPull;
      const latOffset = THREE.MathUtils.clamp(-vl * 0.025, -0.52, 0.52);
      targetCamX = px + csh * d + cch * latOffset;
      targetCamY = this.visualRideY + 1.80 + sv * 0.0035 - this.pitch * 0.9;
      targetCamZ = pz + cch * d - csh * latOffset;
      lookX = px - sh * 5.8;
      lookY = this.visualRideY + 0.88;
      lookZ = pz - ch * 5.8;
    } else if (this.camMode === 1) {
      targetCamX = px + sh * 0.82;
      targetCamY = this.visualRideY + 1.35 + this.heave * 0.45;
      targetCamZ = pz + ch * 0.82;
      lookX = px - sh * 16;
      lookY = this.visualRideY + 0.92;
      lookZ = pz - ch * 16;
    } else if (this.camMode === 2) {
      this.playerCar.cockpitAnchor.getWorldPosition(this._v3a);
      targetCamX = this._v3a.x;
      targetCamY = this._v3a.y;
      targetCamZ = this._v3a.z;
      // Clear, wide driver eye-line looking straight ahead down the road while keeping wheel, gauges & cabin framed below
      const rx = ch;
      const rz = -sh;
      lookX = targetCamX - sh * 28 + rx * 0.16;
      lookY = targetCamY - 0.38;
      lookZ = targetCamZ - ch * 28 + rz * 0.16;
    } else {
      targetCamX = px + 8.5;
      targetCamY = this.visualRideY + 4.4;
      targetCamZ = pz + 10.0;
      lookX = px;
      lookY = this.visualRideY + 0.72;
      lookZ = pz - 4;
    }

    if (this.snapCam || this.camMode === 2) {
      this.cam.position.set(targetCamX, targetCamY, targetCamZ);
      this.snapCam = false;
    } else {
      this._v3b.set(targetCamX, targetCamY, targetCamZ);
      this.cam.position.lerp(this._v3b, 1 - Math.pow(0.0012, dt));
    }

    this.shake = Math.max(0, this.shake - dt * 2.8);
    const roadBuzz = sv > 42 ? Math.sin(now * 44) * ((sv - 42) / 380) * (nt ? 2.1 : 0.8) : 0;
    const sa = this.shake * 0.42;
    if (this.camMode !== 2) {
      this.cam.position.x += (Math.random() - 0.5) * sa;
      this.cam.position.y += roadBuzz + (Math.random() - 0.5) * sa;
    }

    this.cam.lookAt(lookX, lookY, lookZ);
    if (this.camMode === 2) {
      this._q1.setFromAxisAngle(this._v3b.set(0, 0, 1), -this.roll * 0.45);
      this.cam.quaternion.multiply(this._q1);
    }

    const baseFov = this.camMode === 2 ? 74 : 62;
    const targetFov = baseFov + sv * (this.camMode === 2 ? 0.1 : 0.18) + (nt ? (this.camMode === 2 ? 5 : 9) : 0);
    if (Math.abs(targetFov - this.cam.fov) > 0.005) {
      this.cam.fov += (targetFov - this.cam.fov) * Math.min(1, dt * 4.5);
      this.cam.updateProjectionMatrix();
    }

    // Update atmospheric sky dome, drifting volumetric clouds, flying aircraft & living city
    this.skySystem.update(now, this.cam.position);
    this.worldLife?.update(dt, now, this.cam.position.x, this.cam.position.z);
    this.aviationSystem?.update(dt, now, this.cam.position.x, this.cam.position.z);

    // Consistent zero-hitch render pipeline (never switches FBOs mid-drive!)
    const usePost = !this.isSoftwareGl && this.settings.quality !== 'low' && Boolean(this.composer);

    if (usePost && this.motionBlurPass) {
      this.motionBlurPass.uniforms.uSpeedFactor.value =
        this.settings.motionBlur && sv >= 20 ? THREE.MathUtils.clamp((sv - 20) / 72, 0, 1) : 0.0;
      this.motionBlurPass.uniforms.uNitro.value = this.settings.motionBlur && nt ? 1.0 : 0.0;
      this.motionBlurPass.uniforms.uAoStrength.value = this.settings.ambientOcclusion ? 1.0 : 0.0;
      this.motionBlurPass.uniforms.uImpactFlash.value = this.impactFlash;
      this.motionBlurPass.uniforms.uRadarFlash.value = this.radarFlash;
      this.motionBlurPass.uniforms.uColorBoost.value = 1.0;

      if (this.dayCycleNightBlend < 0.72) {
        this.cam.getWorldDirection(this._v3b);
        const toSunDot = this._v3b.dot(
          this._v3a.set(
            this.sunLight.position.x - this.cam.position.x,
            this.sunLight.position.y - this.cam.position.y,
            this.sunLight.position.z - this.cam.position.z
          ).normalize()
        );
        this._v3a.copy(this.sunLight.position).project(this.cam);
        this.motionBlurPass.uniforms.uSunScreenPos.value.set(
          this._v3a.x * 0.5 + 0.5,
          this._v3a.y * 0.5 + 0.5
        );
        this.motionBlurPass.uniforms.uSunVisible.value =
          THREE.MathUtils.clamp((toSunDot - 0.55) / 0.45, 0, 1) * (1 - this.dayCycleNightBlend / 0.72);
      } else {
        this.motionBlurPass.uniforms.uSunVisible.value = 0.0;
      }
      try {
        this.composer!.render();
      } catch {
        this.composer?.dispose();
        this.composerRT?.dispose();
        this.composer = null;
        this.composerRT = null;
        this.bloomPass = null;
        this.motionBlurPass = null;
        this.renderer.render(this.scene, this.cam);
      }
    } else {
      this.renderer.render(this.scene, this.cam);
    }

    const perfNow = performance.now();

    // Draw minimap (~20fps throttle to keep CPU overhead minimal)
    if (this.minimapCtx && perfNow - this.lastMinimapDraw > 48) {
      this.lastMinimapDraw = perfNow;
      const mg = this.minimapCtx;
      const mmScaleX = 140 / (WORLD_MAX_X - WORLD_MIN_X);
      const mmScaleZ = 140 / (WORLD_MAX_Z - WORLD_MIN_Z);
      mg.drawImage(this.minimapBase, 0, 0);
      const rColors = ['#14a8ff', '#ffc22e', '#9a5cff', '#ffffff'];
      for (let idx = 0; idx < this.rivals.length; idx++) {
        const r = this.rivals[idx];
        if (r.car.group.visible) {
          mg.fillStyle = rColors[idx];
          mg.beginPath();
          mg.arc(
            (r.car.group.position.x - WORLD_MIN_X) * mmScaleX,
            (r.car.group.position.z - WORLD_MIN_Z) * mmScaleZ,
            2.6,
            0,
            7
          );
          mg.fill();
        }
      }
      mg.save();
      mg.translate((px - WORLD_MIN_X) * mmScaleX, (pz - WORLD_MIN_Z) * mmScaleZ);
      mg.rotate(-this.heading);
      mg.fillStyle = '#ff2038';
      mg.strokeStyle = '#ffffff';
      mg.beginPath();
      mg.moveTo(0, -6);
      mg.lineTo(4, 5);
      mg.lineTo(-4, 5);
      mg.closePath();
      mg.fill();
      mg.stroke();
      mg.restore();
    }

    // Emit HUD state at ~30fps to keep React lightweight
    if (perfNow - this.lastHudEmit > 33) {
      this.lastHudEmit = perfNow;
      const distName = getLocationLabelAr(px, pz, this.visualRideY);
      const czNow = getCongestionAt(px, pz);
      let speedLimitKmh = czNow ? Math.max(60, Math.round(czNow.maxSpeedMs * 3.6 + 15)) : 120;
      for (let cpi = 0; cpi < this.city.checkpoints.length; cpi++) {
        const cp = this.city.checkpoints[cpi];
        if (Math.abs(px - cp.x) < 220 && Math.abs(pz - cp.z) < 220) {
          speedLimitKmh = Math.min(speedLimitKmh, cp.speedLimit);
          break;
        }
      }
      const absActive = (brk && !gas && sv > 6) || isFrontLockup;
      const lightsOn = this.dayCycleNightBlend > 0.2 || this.dayCycleGoldenBlend > 0.55;
      const overspeedAlert = speedKmh > speedLimitKmh;
      const totalMins = Math.floor(this.dayPhase * 1440) % 1440;
      const hh = String(Math.floor(totalMins / 60)).padStart(2, '0');
      const mm = String(totalMins % 60).padStart(2, '0');
      this.onHudUpdate({
        speedKmh: Math.round(speedKmh),
        gear,
        rpm: this.rpm,
        redlineRpm: redline,
        nitro: this.nitro,
        fuel: this.fuel,
        placeText,
        timerText,
        countdownText,
        raceStatus: this.raceStatus,
        toastText: perfNow < this.toastUntil ? this.toastText : '',
        cameraLabel: CAMERA_LABELS[this.camMode],
        muted: this.audio.muted,
        isDrifting,
        isNitroActive: nt,
        speedFxOpacity: nt ? 0.85 : THREE.MathUtils.clamp((sv - 45) / 70, 0, 0.52),
        districtName: distName,
        bestRaceTime: this.bestRaceTime,
        wantedLevel: this.wantedLevel,
        pursuitCount: this.pursuitCount,
        radarSpeedKmh: this.radarSpeedKmh,
        absActive,
        lightsOn,
        overspeedAlert,
        speedLimitKmh,
        cruiseActive: this.cruiseActive,
        cruiseTargetKmh: Math.round(this.cruiseTargetMs * 3.6),
        dayClockLabel: `${hh}:${mm}`,
      });
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.audio.dispose();
    this.skySystem?.dispose();
    this.worldLife?.dispose();
    this.aviationSystem?.dispose();
    this.city?.dispose();
    this.skidMarks?.dispose();
    this.dashCluster?.dispose();
    this.playerCar?.dispose();
    this.rivals.forEach((r) => r.car.dispose());
    this.traffic.forEach((t) => t.car.dispose());
    this.fxSparks.forEach((s) => (s.material as THREE.Material).dispose());
    this.fxSmoke.forEach((s) => (s.material as THREE.Material).dispose());
    this.fxExhaust.forEach((s) => (s.material as THREE.Material).dispose());
    this.fxWake.forEach((s) => (s.material as THREE.Material).dispose());
    if (this.carAssets) {
      disposeSharedCarAssets(this.carAssets);
    }
    this.composerRT?.dispose();
    this.envDayTex?.dispose();
    this.envGoldenTex?.dispose();
    this.envNightTex?.dispose();
    this.pmrem.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
