export type CarBrand =
  | 'Lamborghini'
  | 'Ferrari'
  | 'Porsche'
  | 'BMW'
  | 'Mercedes'
  | 'Audi'
  | 'Nissan'
  | 'Toyota'
  | 'Dodge'
  | 'McLaren'
  | 'Bugatti'
  | 'Koenigsegg'
  | 'Ford';

export type EngineType = 'v12' | 'w16' | 'v10' | 'v8_fp' | 'v8_sc' | 'flat6' | 'i6_tt' | 'v6_tt';

export type RimStyle = 'y_spoke' | 'multi_mesh' | 'five_spoke' | 'turbine' | 'deep_muscle';

export type HeadlightStyle = 'ferrari_458' | 'y_led' | 'sleek_blade' | 'round_porsche' | 'bmw_angel' | 'merc_angry' | 'audi_laser' | 'gtr_slash' | 'supra_tri' | 'dodge_quad' | 'mclaren_eye';

export type TaillightStyle = 'single_rings' | 'y_bar' | 'quad_rings' | 'full_bar' | 'l_blades' | 'slit_bar' | 'gtr_rings' | 'supra_curve' | 'dodge_racetrack' | 'mclaren_arc';

export type WingStyle = 'gt_swan' | 'active_wedge' | 'ducktail' | 'muscle_lip' | 'none' | 'gt3_wing';

export interface CarSpec {
  id: string;
  brand: CarBrand;
  model: string;
  arLabel: string;
  year: number;
  category: string;
  bodyStyle?: 'coupe' | 'suv' | 'pickup';
  garageGroup?: 'supercar' | 'suv' | 'coupe';
  engineLabel: string;
  engineType: EngineType;
  horsepower: number;
  maxSpeedKmh: number;
  accelRate: number; // m/s^2 base
  handling: number; // 0.85 - 1.25
  driftBias: number; // 0.85 - 1.25
  braking: number; // m/s^2
  massKg: number;
  redlineRpm: number;
  defaultColor: string;
  palette: { name: string; hex: string }[];
  caliperColor: string;
  rimStyle: RimStyle;
  headlightStyle: HeadlightStyle;
  taillightStyle: TaillightStyle;
  wingStyle: WingStyle;
  bodyProfile: [number, number][]; // 2D side silhouette (z, y)
  cabinProfile: [number, number][];
  width: number;
  cabinWidth: number;
  wheelBaseFront: number;
  wheelBaseRear: number;
  wheelRadius: number;
  groundClearance?: number;
  sideBlades?: boolean;
  horseshoeGrille?: boolean;
  cCurveBlade?: boolean;
  roofLedBar?: boolean;
  hoodScoop?: boolean;
  panamericanaGrille?: boolean;
  kidneyGrille?: boolean;
  quadExhaust?: boolean;
  centerExhaust?: boolean;
  tripleExhaust?: boolean;
  racingStripe?: boolean;
}

export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';
export type TimeOfDay = 'golden' | 'night' | 'day';
export type CameraMode = 0 | 1 | 2 | 3; // 0: Chase, 1: Close Hood, 2: Cockpit Interior, 3: Cinematic
export type SteeringUiMode = 'buttons' | 'wheel';

export interface GraphicsSettings {
  quality: QualityPreset;
  motionBlur: boolean;
  reflections: boolean;
  ambientOcclusion: boolean;
  shadows: boolean;
  steeringUi: SteeringUiMode;
}

export type RaceStatus = 'free' | 'cd' | 'go' | 'fin';

export interface HudState {
  speedKmh: number;
  gear: string | number;
  rpm: number;
  redlineRpm: number;
  nitro: number;
  fuel: number;
  placeText: string;
  timerText: string;
  countdownText: string;
  raceStatus: RaceStatus;
  toastText: string;
  cameraLabel: string;
  muted: boolean;
  isDrifting: boolean;
  isNitroActive: boolean;
  speedFxOpacity: number;
  districtName: string;
  bestRaceTime: number | null;
  wantedLevel: number;
  pursuitCount: number;
  radarSpeedKmh: number;
  absActive: boolean;
  lightsOn: boolean;
  overspeedAlert: boolean;
  speedLimitKmh: number;
  cruiseActive: boolean;
  cruiseTargetKmh: number;
  dayClockLabel: string;
}

export interface ControlInputs {
  gas: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  hb: boolean;
  nitro: boolean;
  wheelAngle: number; // -110 to 110
  wheelDragging: boolean;
}
