import React, { useEffect, useState } from 'react';
import { X, Check, Gauge, Zap, Disc } from 'lucide-react';
import { CARS_CATALOG } from '../game/carsCatalog';
import { CarSpec } from '../game/types';

interface GarageModalProps {
  open: boolean;
  selectedCarId: string;
  selectedColor: string;
  selectedRim: 'silver' | 'black' | 'gold';
  onSelect: (carId: string, colorHex: string, rimFinish: 'silver' | 'black' | 'gold') => void;
  onClose: () => void;
}

type VehicleCategoryTab = 'all' | 'supercar' | 'suv' | 'coupe';

const COUPE_IDS = new Set(['bmw_m4', 'mercedes_amg_gt', 'nissan_gtr', 'toyota_supra', 'dodge_hellcat']);

function getVehicleGroup(car: CarSpec): 'supercar' | 'suv' | 'coupe' {
  if (car.garageGroup) return car.garageGroup;
  if (car.bodyStyle === 'suv' || car.bodyStyle === 'pickup') return 'suv';
  if (COUPE_IDS.has(car.id)) return 'coupe';
  return 'supercar';
}

export const GarageModal: React.FC<GarageModalProps> = ({
  open,
  selectedCarId,
  selectedColor,
  selectedRim,
  onSelect,
  onClose,
}) => {
  const [previewId, setPreviewId] = useState(selectedCarId);
  const [categoryTab, setCategoryTab] = useState<VehicleCategoryTab>('all');
  const activeSpec: CarSpec = CARS_CATALOG.find((c) => c.id === previewId) || CARS_CATALOG[0];
  const [color, setColor] = useState(
    previewId === selectedCarId ? selectedColor : activeSpec.defaultColor
  );
  const [rim, setRim] = useState<'silver' | 'black' | 'gold'>(selectedRim);

  useEffect(() => {
    if (open) {
      setPreviewId(selectedCarId);
      setColor(selectedColor);
      setRim(selectedRim);
    }
  }, [open, selectedCarId, selectedColor, selectedRim]);

  if (!open) return null;

  const filteredCars =
    categoryTab === 'all'
      ? CARS_CATALOG
      : CARS_CATALOG.filter((car) => getVehicleGroup(car) === categoryTab);

  const handleChooseCar = (car: CarSpec) => {
    setPreviewId(car.id);
    setColor(car.id === selectedCarId ? selectedColor : car.defaultColor);
  };

  const handleDrive = () => {
    onSelect(activeSpec.id, color, rim);
    onClose();
  };

  const speedPct = Math.min(100, Math.round((activeSpec.maxSpeedKmh / 450) * 100));
  const accelPct = Math.min(100, Math.round((activeSpec.accelRate / 15) * 100));
  const handlingPct = Math.min(100, Math.round((activeSpec.handling / 1.35) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="مرآب السيارات"
    >
      <div className="hud-surface w-full max-w-5xl rounded-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="text-xl font-bold text-white">معرض ومرآب السيارات العالمي</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {CARS_CATALOG.length} مركبة خارقة ودفع رباعي وبيك أب · هياكل ومقصورات ثلاثية الأبعاد · تعليق واقعي
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-xl border border-white/15 bg-white/[0.04] p-0.5 text-xs font-bold">
              {[
                { id: 'all' as const, label: `الكل (${CARS_CATALOG.length})` },
                { id: 'supercar' as const, label: 'هايبر وسوبركار' },
                { id: 'suv' as const, label: 'دفع رباعي وبيك أب' },
                { id: 'coupe' as const, label: 'كوبيه وعضلات' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryTab(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    categoryTab === tab.id
                      ? 'bg-[#0ea5e9] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-y-auto">
          {/* Car List */}
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-l border-white/10 p-4 space-y-2 overflow-y-auto max-h-[38vh] lg:max-h-[65vh]">
            {filteredCars.map((car) => {
              const isSelected = car.id === previewId;
              const isCurrent = car.id === selectedCarId;
              return (
                <button
                  key={car.id}
                  type="button"
                  onClick={() => handleChooseCar(car)}
                  className={`w-full text-right p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-[#0e324a] border-[#38bdf8] shadow-md'
                      : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-white/30"
                        style={{ backgroundColor: car.defaultColor }}
                      />
                      <span className="font-bold text-sm text-white truncate">
                        {car.brand} {car.model}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 mt-1 flex items-center gap-2">
                      <span>{car.arLabel}</span>
                      <span>·</span>
                      <span className="font-telemetry text-[#38bdf8]">{car.horsepower} HP</span>
                    </div>
                  </div>
                  {isCurrent && (
                    <span className="text-[11px] font-semibold text-emerald-400 shrink-0">
                      مختارة
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Car Specs & Customization */}
          <div className="lg:col-span-7 p-6 flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs text-[#38bdf8] font-semibold">
                    {activeSpec.brand} · {activeSpec.year} · {activeSpec.category}
                  </div>
                  <h3 className="text-2xl font-black text-white mt-1">{activeSpec.arLabel}</h3>
                  <p className="text-sm text-slate-300 mt-1">{activeSpec.engineLabel}</p>
                </div>
                <div className="text-left font-telemetry">
                  <div className="text-2xl font-bold text-[#ffd24a]">{activeSpec.horsepower}</div>
                  <div className="text-[11px] text-slate-400">حصان</div>
                </div>
              </div>

              {/* Performance Metrics */}
              <div className="mt-6 space-y-3.5">
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-300 flex items-center gap-1.5">
                      <Gauge className="w-3.5 h-3.5 text-[#38bdf8]" /> السرعة القصوى
                    </span>
                    <span className="font-telemetry text-white">{activeSpec.maxSpeedKmh} KM/H</span>
                  </div>
                  <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-l from-[#38bdf8] to-[#0284c7] rounded-full transition-all duration-300"
                      style={{ width: `${speedPct}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-300 flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-[#ffd24a]" /> التسارع
                    </span>
                    <span className="font-telemetry text-white">{accelPct}%</span>
                  </div>
                  <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-l from-[#ffd24a] to-[#f97316] rounded-full transition-all duration-300"
                      style={{ width: `${accelPct}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-300 flex items-center gap-1.5">
                      <Disc className="w-3.5 h-3.5 text-emerald-400" /> الثبات والتحكم
                    </span>
                    <span className="font-telemetry text-white">{handlingPct}%</span>
                  </div>
                  <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-l from-emerald-400 to-teal-500 rounded-full transition-all duration-300"
                      style={{ width: `${handlingPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Paint Customization */}
              <div className="mt-6">
                <div className="text-xs font-semibold text-slate-300 mb-2.5">لون الهيكل الخارجي</div>
                <div className="flex flex-wrap gap-2.5">
                  {activeSpec.palette.map((p) => {
                    const active = color.toLowerCase() === p.hex.toLowerCase();
                    return (
                      <button
                        key={p.hex}
                        type="button"
                        onClick={() => setColor(p.hex)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs transition-all cursor-pointer ${
                          active
                            ? 'border-[#38bdf8] bg-[#0e324a] text-white'
                            : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-white/40 shrink-0"
                          style={{ backgroundColor: p.hex }}
                        />
                        <span className="whitespace-nowrap">{p.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rim Finish */}
              <div className="mt-5">
                <div className="text-xs font-semibold text-slate-300 mb-2.5">طلاء الجنوط الرياضية</div>
                <div className="flex gap-2">
                  {[
                    { id: 'silver' as const, label: 'فضي معدني' },
                    { id: 'black' as const, label: 'أسود كربوني' },
                    { id: 'gold' as const, label: 'ذهبي رياضي' },
                  ].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRim(r.id)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                        rim === r.id
                          ? 'border-[#38bdf8] bg-[#0e324a] text-white'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer Action */}
            <div className="flex items-center justify-between pt-4 border-t border-white/10">
              <div className="text-xs text-slate-400">
                الوزن: <span className="font-telemetry text-slate-200">{activeSpec.massKg} KG</span>
                {' · '}
                الخط الأحمر: <span className="font-telemetry text-slate-200">{activeSpec.redlineRpm} RPM</span>
              </div>
              <button
                type="button"
                onClick={handleDrive}
                className="px-6 py-3 rounded-xl bg-[#0ea5e9] hover:bg-[#0284c7] text-white font-bold text-sm flex items-center gap-2 shadow-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                قيادة هذه السيارة الآن
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
