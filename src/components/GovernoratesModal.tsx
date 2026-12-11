import React, { useMemo, useState } from 'react';
import { Compass, MapPin, Navigation, Search, X } from 'lucide-react';
import { AIRPORTS, EGYPT_GOVERNORATES, GovernorateDef } from '../game/egyptData';

interface GovernoratesModalProps {
  open: boolean;
  currentDistrict: string;
  onTeleport: (x: number, z: number, labelAr: string, heading?: number) => void;
  onClose: () => void;
}

type RegionFilter =
  | 'all'
  | 'egypt'
  | 'libya'
  | 'sudan'
  | 'maghreb'
  | 'west'
  | 'central'
  | 'east'
  | 'southern';

interface RegionGroup {
  title: string;
  filterKey: Exclude<RegionFilter, 'all'>;
  accent: 'sky' | 'amber' | 'emerald' | 'orange' | 'violet';
  ids: string[];
}

const CORE_REGIONS: RegionGroup[] = [
  // Egypt Regions
  {
    title: 'مصر — القاهرة الكبرى والجيزة',
    filterKey: 'egypt',
    accent: 'sky',
    ids: ['cairo', 'giza', 'qalyubia'],
  },
  {
    title: 'مصر — الساحل الشمالي والدلتا',
    filterKey: 'egypt',
    accent: 'sky',
    ids: [
      'alexandria',
      'matrouh',
      'beheira',
      'kafr_el_sheikh',
      'gharbia',
      'monufia',
      'dakahlia',
      'damietta',
      'sharqia',
    ],
  },
  {
    title: 'مصر — قناة السويس وشبه جزيرة سيناء',
    filterKey: 'egypt',
    accent: 'sky',
    ids: ['port_said', 'ismailia', 'suez', 'north_sinai', 'south_sinai'],
  },
  {
    title: 'مصر — صعيد مصر والبحر الأحمر والواحات',
    filterKey: 'egypt',
    accent: 'sky',
    ids: [
      'fayoum',
      'beni_suef',
      'minya',
      'asyut',
      'sohag',
      'qena',
      'luxor',
      'aswan',
      'red_sea',
      'new_valley',
    ],
  },
  // Libya Regions
  {
    title: 'ليبيا — إقليم برقة والجبل الأخضر',
    filterKey: 'libya',
    accent: 'amber',
    ids: ['tubruq', 'derna', 'al_bayda', 'benghazi', 'ajdabiya'],
  },
  {
    title: 'ليبيا — إقليم طرابلس وخليج سرت وجبل نفوسة',
    filterKey: 'libya',
    accent: 'amber',
    ids: ['sirte', 'misrata', 'khoms', 'tripoli', 'zuwara', 'gharyan', 'nalut'],
  },
  {
    title: 'ليبيا — إقليم فزان والواحات والجنوب الكبير',
    filterKey: 'libya',
    accent: 'amber',
    ids: ['sebha', 'ubari', 'kufra'],
  },
  // Sudan Regions
  {
    title: 'السودان — الولاية الشمالية ونهر النيل',
    filterKey: 'sudan',
    accent: 'emerald',
    ids: ['wadi_halfa', 'dongola', 'merowe_karima', 'atbara'],
  },
  {
    title: 'السودان — شرق السودان وميناء البحر الأحمر',
    filterKey: 'sudan',
    accent: 'emerald',
    ids: ['port_sudan', 'kassala', 'gedaref'],
  },
  {
    title: 'السودان — العاصمة المثلثة والجزيرة والنيلين',
    filterKey: 'sudan',
    accent: 'emerald',
    ids: ['khartoum', 'omdurman', 'wad_madani', 'sennar', 'kosti'],
  },
  {
    title: 'السودان — إقليم كردفان ودارفور الكبرى',
    filterKey: 'sudan',
    accent: 'emerald',
    ids: ['el_obeid', 'kadugli', 'el_fasher', 'nyala', 'el_geneina'],
  },
];

interface LandmarkEntry {
  id: string;
  filterKey: Exclude<RegionFilter, 'all'>;
  nameAr: string;
  cityAr: string;
  x: number;
  z: number;
  heading: number;
}

const FEATURED_LANDMARKS: LandmarkEntry[] = [
  // Continental African Landmarks
  {
    id: 'casablanca_hassan_landmark',
    filterKey: 'maghreb',
    nameAr: 'المغرب — منارة مسجد الحسن الثاني',
    cityAr: 'الدار البيضاء — ساحل المحيط الأطلسي',
    x: -17150,
    z: -2850,
    heading: Math.PI / 2,
  },
  {
    id: 'algiers_martyrs_landmark',
    filterKey: 'maghreb',
    nameAr: 'الجزائر — مقام الشهيد وخليج الجزائر',
    cityAr: 'الجزائر العاصمة — الساحل المتوسطي',
    x: -13900,
    z: -3680,
    heading: Math.PI / 2,
  },
  {
    id: 'dakar_renaissance_landmark',
    filterKey: 'west',
    nameAr: 'السنغال — نصب النهضة الأفريقية',
    cityAr: 'داكار — أقصى غرب قارة أفريقيا',
    x: -19450,
    z: 5600,
    heading: Math.PI,
  },
  {
    id: 'lagos_lekki_landmark',
    filterKey: 'west',
    nameAr: 'نيجيريا — أبراج إيكو وجسر ليكي المعلق',
    cityAr: 'لاغوس — عاصمة الاقتصاد في غرب أفريقيا',
    x: -10550,
    z: 8980,
    heading: Math.PI / 2,
  },
  {
    id: 'kilimanjaro_safari_landmark',
    filterKey: 'east',
    nameAr: 'تنزانيا — قمة جبل كليمنجارو الثلجية',
    cityAr: 'أروشا — بوابة السفاري وسهول سيرينجيتي',
    x: 3050,
    z: 16550,
    heading: 0,
  },
  {
    id: 'madagascar_baobab_landmark',
    filterKey: 'east',
    nameAr: 'مدغشقر — ممر أشجار الباوباب العملاقة',
    cityAr: 'أنتاناناريفو — جزيرة المحيط الهندي',
    x: 7150,
    z: 20650,
    heading: 0,
  },
  {
    id: 'capetown_table_landmark',
    filterKey: 'southern',
    nameAr: 'جنوب أفريقيا — كيب تاون وجبل الطاولة',
    cityAr: 'رأس الرجاء الصالح — أقصى جنوب القارة',
    x: -4150,
    z: 25150,
    heading: 0,
  },
  // Libya & Sudan & Egypt Landmarks
  {
    id: 'border_salloum_landmark',
    filterKey: 'libya',
    nameAr: 'معبر السلوم / امساعد المفتوح',
    cityAr: 'الحدود المصرية الليبية المفتوحة — انطلق غرباً',
    x: -4590,
    z: -3460,
    heading: Math.PI / 2,
  },
  {
    id: 'tripoli_landmark',
    filterKey: 'libya',
    nameAr: 'طرابلس — السرايا الحمراء وميدان الشهداء',
    cityAr: 'عروس البحر المتوسط — العاصمة الليبية',
    x: -9980,
    z: -3540,
    heading: Math.PI / 2,
  },
  {
    id: 'leptis_magna_landmark',
    filterKey: 'libya',
    nameAr: 'آثار لبدة الكبرى الرومانية',
    cityAr: 'ليبيا — مدينة الخمس الساحلية التاريخية',
    x: -9480,
    z: -3390,
    heading: -Math.PI / 2,
  },
  {
    id: 'benghazi_landmark',
    filterKey: 'libya',
    nameAr: 'بنغازي — منارة جليانة والكورنيش',
    cityAr: 'ليبيا — عاصمة إقليم برقة',
    x: -6950,
    z: -3280,
    heading: 0,
  },
  {
    id: 'ubari_oasis_landmark',
    filterKey: 'libya',
    nameAr: 'واحة أوباري وبحيرة قبرعون',
    cityAr: 'ليبيا — صحراء فزان والكثبان الذهبية',
    x: -9480,
    z: 1740,
    heading: Math.PI / 2,
  },
  {
    id: 'border_crossing_landmark',
    filterKey: 'sudan',
    nameAr: 'معبر قسطل / وادي حلفا المفتوح',
    cityAr: 'الحدود المصرية السودانية المفتوحة — انطلق جنوباً',
    x: 240,
    z: 4820,
    heading: Math.PI,
  },
  {
    id: 'border_argeen_landmark',
    filterKey: 'sudan',
    nameAr: 'معبر أرقين — شريان الشمال',
    cityAr: 'المنفذ البري الدولي بين مصر والسودان',
    x: -140,
    z: 4820,
    heading: Math.PI,
  },
  {
    id: 'khartoum_landmark',
    filterKey: 'sudan',
    nameAr: 'الخرطوم — المقرن وبرج الفاتح',
    cityAr: 'ملتقى النيل الأبيض والأزرق',
    x: 420,
    z: 8160,
    heading: 0,
  },
  {
    id: 'meroe_pyramids_landmark',
    filterKey: 'sudan',
    nameAr: 'أهرامات مروي البجراوية',
    cityAr: 'السودان — ولاية نهر النيل التاريخية',
    x: 440,
    z: 6840,
    heading: -Math.PI / 2,
  },
  {
    id: 'portsudan_landmark',
    filterKey: 'sudan',
    nameAr: 'ميناء بورتسودان — البحر الأحمر',
    cityAr: 'عروس البحر الأحمر وميناء السودان الدولي',
    x: 3180,
    z: 7220,
    heading: Math.PI / 2,
  },
  {
    id: 'ring_flyover_landmark',
    filterKey: 'egypt',
    nameAr: 'كوبري الدائري العُلوي',
    cityAr: 'المحور المرتفع فوق القاهرة والنيل',
    x: 20,
    z: -1371,
    heading: -Math.PI / 2,
  },
  {
    id: 'pyramids_landmark',
    filterKey: 'egypt',
    nameAr: 'أهرامات الجيزة وأبو الهول',
    cityAr: 'شارع الهرم — الهضبة السياحية',
    x: -930,
    z: -475,
    heading: 2.04,
  },
  {
    id: 'karnak_landmark',
    filterKey: 'egypt',
    nameAr: 'معبد الكرنك وطريق الكباش',
    cityAr: 'الأقصر — الضفة الشرقية',
    x: 320,
    z: 3160,
    heading: -Math.PI / 2,
  },
  {
    id: 'high_dam_landmark',
    filterKey: 'egypt',
    nameAr: 'السد العالي وبحيرة ناصر',
    cityAr: 'أسوان — جنوب مصر',
    x: 240,
    z: 4240,
    heading: Math.PI,
  },
  // All 11 International Airports mapped dynamically
  ...AIRPORTS.map((ap): LandmarkEntry => {
    let filterKey: Exclude<RegionFilter, 'all'> = 'egypt';
    if (ap.country === 'libya') filterKey = 'libya';
    else if (ap.country === 'sudan') filterKey = 'sudan';
    else if (ap.id === 'casablanca_cmn' || ap.id === 'algiers_alg') filterKey = 'maghreb';
    else if (ap.id === 'lagos_los') filterKey = 'west';
    else if (ap.id === 'addis_add' || ap.id === 'nairobi_nbo') filterKey = 'east';
    else if (ap.id === 'johannesburg_jnb') filterKey = 'southern';
    return {
      id: `${ap.id}_landmark`,
      filterKey,
      nameAr: `✈️ ${ap.nameAr}`,
      cityAr: ap.subEn,
      x: ap.x + Math.cos(ap.rotY) * 34,
      z: ap.z + Math.sin(ap.rotY) * 34 + 52,
      heading: ap.rotY,
    };
  }),
];

const REGION_TABS: { id: RegionFilter; label: string }[] = [
  { id: 'all', label: 'كل القارة (54 دولة)' },
  { id: 'egypt', label: 'مصر (27)' },
  { id: 'libya', label: 'ليبيا (15)' },
  { id: 'sudan', label: 'السودان (17)' },
  { id: 'maghreb', label: 'المغرب العربي' },
  { id: 'west', label: 'غرب أفريقيا' },
  { id: 'central', label: 'وسط أفريقيا' },
  { id: 'east', label: 'شرق أفريقيا' },
  { id: 'southern', label: 'أفريقيا الجنوبية' },
];

export const GovernoratesModal: React.FC<GovernoratesModalProps> = ({
  open,
  currentDistrict,
  onTeleport,
  onClose,
}) => {
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const { govMap, allRegions } = useMemo(() => {
    const map = new Map<string, GovernorateDef>(EGYPT_GOVERNORATES.map((g) => [g.id, g]));
    const africaHubIds = (region: 'maghreb' | 'west' | 'central' | 'east' | 'southern') =>
      EGYPT_GOVERNORATES.filter((g) => g.country === 'africa' && g.africaRegion === region).map((g) => g.id);

    const regions: RegionGroup[] = [
      ...CORE_REGIONS,
      {
        title: 'المغرب العربي — تونس والجزائر والمغرب وموريتانيا',
        filterKey: 'maghreb',
        accent: 'orange',
        ids: africaHubIds('maghreb'),
      },
      {
        title: 'غرب أفريقيا وجزر الأطلسي — نيجيريا والسنغال وغانا وساحل العاج ومالي...',
        filterKey: 'west',
        accent: 'orange',
        ids: africaHubIds('west'),
      },
      {
        title: 'وسط أفريقيا وحوض الكونغو — الكونغو الديمقراطية والكاميرون والغابون وتشاد...',
        filterKey: 'central',
        accent: 'violet',
        ids: africaHubIds('central'),
      },
      {
        title: 'شرق أفريقيا والقرن الأفريقي وجزر المحيط الهندي — إثيوبيا وكينيا وتنزانيا ومدغشقر...',
        filterKey: 'east',
        accent: 'emerald',
        ids: africaHubIds('east'),
      },
      {
        title: 'أفريقيا الجنوبية — جنوب أفريقيا وأنغولا وناميبيا وبوتسوانا وزامبيا...',
        filterKey: 'southern',
        accent: 'sky',
        ids: africaHubIds('southern'),
      },
    ];
    return { govMap: map, allRegions: regions };
  }, []);

  if (!open) return null;

  const q = searchQuery.trim().toLowerCase();

  const visibleLandmarks = FEATURED_LANDMARKS.filter((lm) => {
    if (regionFilter !== 'all' && lm.filterKey !== regionFilter) return false;
    if (!q) return true;
    return lm.nameAr.toLowerCase().includes(q) || lm.cityAr.toLowerCase().includes(q);
  });

  const visibleRegions = allRegions
    .filter((r) => regionFilter === 'all' || r.filterKey === regionFilter)
    .map((r) => {
      const matchingIds = !q
        ? r.ids
        : r.ids.filter((id) => {
            const g = govMap.get(id);
            if (!g) return false;
            return (
              g.nameAr.toLowerCase().includes(q) ||
              g.cityAr.toLowerCase().includes(q) ||
              (g.countryNameAr && g.countryNameAr.toLowerCase().includes(q))
            );
          });
      return { ...r, matchingIds };
    })
    .filter((r) => r.matchingIds.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="خريطة قارة أفريقيا الكاملة — 54 دولة وحدود مفتوحة"
    >
      <div className="hud-surface w-full max-w-5xl rounded-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex flex-col gap-3 px-6 py-4 border-b border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Compass className="w-5 h-5 text-[#ffd24a]" />
              <div>
                <h2 className="text-lg font-bold text-white">خريطة قارة أفريقيا الكاملة — 54 دولة وحدود مفتوحة</h2>
                <p className="text-[11px] text-slate-300">
                  تنقل فورياً عبر 54 دولة أفريقية، محافظات مصر (27) ومدن ليبيا (15) وولايات السودان (17)، و11 مطاراً دولياً
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث عن دولة، مدينة، مطار..."
                  className="bg-white/[0.06] border border-white/15 rounded-xl pr-8 pl-3 py-1.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#38bdf8] w-48 sm:w-56"
                />
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs font-bold">
            {REGION_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRegionFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  regionFilter === tab.id
                    ? 'bg-[#0ea5e9] border-[#38bdf8] text-white'
                    : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {/* Quick Landmarks, International Airports & Open Border Gate Pins */}
          {visibleLandmarks.length > 0 && (
            <div>
              <div className="text-xs font-bold text-[#ffd24a] mb-2 flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5" />
                <span>المعالم القارية والمطارات الدولية وبوابات الحدود المفتوحة</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {visibleLandmarks.map((lm) => {
                  const cardTone =
                    lm.filterKey === 'libya' || lm.filterKey === 'maghreb'
                      ? 'border-sky-400/40 bg-sky-500/10 hover:bg-sky-500/20'
                      : lm.filterKey === 'sudan' || lm.filterKey === 'east'
                      ? 'border-emerald-400/40 bg-emerald-500/10 hover:bg-emerald-500/20'
                      : lm.filterKey === 'west' || lm.filterKey === 'southern'
                      ? 'border-orange-400/40 bg-orange-500/10 hover:bg-orange-500/20'
                      : 'border-amber-400/35 bg-amber-500/10 hover:bg-amber-500/20';
                  const titleTone =
                    lm.filterKey === 'libya' || lm.filterKey === 'maghreb'
                      ? 'text-sky-200'
                      : lm.filterKey === 'sudan' || lm.filterKey === 'east'
                      ? 'text-emerald-200'
                      : lm.filterKey === 'west' || lm.filterKey === 'southern'
                      ? 'text-orange-200'
                      : 'text-amber-200';
                  return (
                    <button
                      key={lm.id}
                      type="button"
                      onClick={() => {
                        onTeleport(lm.x, lm.z, lm.nameAr, lm.heading);
                        onClose();
                      }}
                      className={`text-right p-3 rounded-xl border transition-colors cursor-pointer ${cardTone}`}
                    >
                      <div className={`text-xs font-bold ${titleTone}`}>{lm.nameAr}</div>
                      <div className="text-[11px] text-slate-300 mt-0.5 truncate">{lm.cityAr}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* All 54 African Countries, Governorates, States & Cities */}
          {visibleRegions.map((region) => {
            const titleColor =
              region.accent === 'emerald'
                ? 'text-emerald-400'
                : region.accent === 'amber'
                ? 'text-amber-300'
                : region.accent === 'orange'
                ? 'text-orange-300'
                : region.accent === 'violet'
                ? 'text-violet-300'
                : 'text-[#38bdf8]';
            return (
              <div key={region.title}>
                <div className={`text-xs font-bold mb-2 flex items-center gap-1.5 ${titleColor}`}>
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{region.title}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {region.matchingIds.map((id) => {
                    const gov = govMap.get(id);
                    if (!gov) return null;
                    const isActive = currentDistrict.includes(gov.nameAr);
                    return (
                      <button
                        key={gov.id}
                        type="button"
                        onClick={() => {
                          const heading =
                            gov.country === 'libya'
                              ? Math.PI / 2
                              : gov.country === 'sudan'
                              ? Math.PI
                              : 0;
                          onTeleport(gov.x, gov.z, `${gov.nameAr} (${gov.cityAr})`, heading);
                          onClose();
                        }}
                        className={`text-right p-2.5 rounded-xl border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#0ea5e9]/25 border-[#38bdf8] text-white'
                            : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.1] text-slate-100'
                        }`}
                      >
                        <div className="text-xs font-bold truncate">{gov.nameAr}</div>
                        <div className="text-[10px] text-slate-300 truncate mt-0.5">{gov.cityAr}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {visibleLandmarks.length === 0 && visibleRegions.length === 0 && (
            <div className="text-center py-10 text-sm text-slate-400">
              لا توجد نتائج مطابقة للبحث في قارة أفريقيا. جرّب كتابة اسم دولة أو مدينة أخرى.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
