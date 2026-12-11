import React from 'react';
import { X, Clock, Sparkles } from 'lucide-react';
import { GraphicsSettings, QualityPreset, SteeringUiMode } from '../game/types';

interface SettingsModalProps {
  open: boolean;
  settings: GraphicsSettings;
  onChange: (next: GraphicsSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onChange,
  onClose,
}) => {
  if (!open) return null;

  const setQuality = (quality: QualityPreset) => {
    const presets: Record<QualityPreset, Partial<GraphicsSettings>> = {
      low: { motionBlur: false, reflections: false, ambientOcclusion: false, shadows: false },
      medium: { motionBlur: false, reflections: true, ambientOcclusion: false, shadows: true },
      high: { motionBlur: true, reflections: true, ambientOcclusion: true, shadows: true },
      ultra: { motionBlur: true, reflections: true, ambientOcclusion: true, shadows: true },
    };
    onChange({ ...settings, quality, ...presets[quality] });
  };

  const toggle = (key: keyof GraphicsSettings) => {
    onChange({ ...settings, [key]: !settings[key] });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="إعدادات الجرافيك والتحكم"
    >
      <div className="hud-surface w-full max-w-xl rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-[#38bdf8]" />
            <h2 className="text-lg font-bold text-white">إعدادات الجرافيك والبيئة</h2>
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

        <div className="p-6 space-y-6 max-h-[78vh] overflow-y-auto">
          {/* Quality Preset */}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2.5">جودة الرسومات العامة</div>
            <div className="grid grid-cols-4 gap-2">
              {[
                { id: 'low' as const, label: 'منخفض' },
                { id: 'medium' as const, label: 'متوسط' },
                { id: 'high' as const, label: 'عالي' },
                { id: 'ultra' as const, label: '8K ULTRA' },
              ].map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setQuality(q.id)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    settings.quality === q.id
                      ? 'bg-[#0ea5e9] border-[#38bdf8] text-white'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          {/* Automatic Full Day/Night Info Banner */}
          <div className="flex items-center gap-3 p-3.5 rounded-xl border border-sky-400/20 bg-sky-500/10">
            <Clock className="w-5 h-5 text-sky-300 shrink-0" />
            <div>
              <div className="text-xs font-bold text-white">دورة اليوم الكامل التلقائية (24 ساعة)</div>
              <div className="text-[11px] text-slate-300 mt-0.5">
                يتعاقب الشروق والنهار والغروب والليل تلقائياً مع تشغيل إنارة الشوارع والمصابيح ليلاً.
              </div>
            </div>
          </div>

          {/* Individual Ultra Effects */}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2.5">التأثيرات البصرية المتقدمة</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                { key: 'reflections' as const, label: 'انعكاسات واقعية (السيارة والأسفلت)' },
                { key: 'motionBlur' as const, label: 'ضبابية الحركة (Motion Blur)' },
                { key: 'shadows' as const, label: 'ظلال ديناميكية ناعمة' },
                { key: 'ambientOcclusion' as const, label: 'إظلال محيطي (AO)' },
              ].map((item) => {
                const active = settings[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggle(item.key)}
                    className="flex items-center justify-between p-3 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-right cursor-pointer"
                  >
                    <span className="text-xs text-slate-200">{item.label}</span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                        active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {active ? 'مفعل' : 'معطل'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Touch Steering Mode */}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2.5">نمط عجلة القيادة باللمس</div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: 'buttons' as SteeringUiMode, label: 'أسهم يمين / يسار' },
                { id: 'wheel' as SteeringUiMode, label: 'عجلة قيادة تفاعلية' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChange({ ...settings, steeringUi: m.id })}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    settings.steeringUi === m.id
                      ? 'bg-[#0e324a] border-[#38bdf8] text-white'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl bg-[#0ea5e9] hover:bg-[#0284c7] text-white font-bold text-xs cursor-pointer"
          >
            تم الحفظ
          </button>
        </div>
      </div>
    </div>
  );
};
