import { CLASH_MODES, RISK_LEVELS, RISK_MIN, riskLevel, type ClashMode } from '@modanet/shared';
import { useRef } from 'react';
import { ChipGroup, cx } from '../../components/ui';
import { useI18n } from '../../i18n';
import { hapticTick } from '../../lib/haptics';

/** Control de riesgo: un slider con nombres de resultado (no números) y, si hay riesgo, el tipo de choque. */
export function RiskControl({
  risk,
  onRisk,
  clash,
  onClash,
  hasAnchor,
}: {
  risk: number;
  onRisk(v: number): void;
  clash: ClashMode;
  onClash(v: ClashMode): void;
  hasAnchor: boolean;
}) {
  const { t } = useI18n();
  const level = riskLevel(risk);
  const last = useRef(level);
  const risky = risk >= RISK_MIN;

  const change = (v: number) => {
    if (riskLevel(v) !== last.current) {
      last.current = riskLevel(v);
      hapticTick();
    }
    onRisk(v);
  };

  const clashLabels = {
    auto: t('risk.clash_auto'),
    color: t('risk.clash_color'),
    context: t('risk.clash_context'),
    silhouette: t('risk.clash_silhouette'),
  } satisfies Record<ClashMode, string>;

  return (
    <section className="mb-7">
      <h2 className="text-lg font-semibold">{t('risk.title')}</h2>
      <p className="mb-3 mt-0.5 text-sm text-stone">{t('risk.hint')}</p>

      <div className="rounded-2xl border border-line bg-paper p-4">
        <div aria-live="polite" className="min-h-[3.75rem]">
          <p className={cx('text-2xl font-bold tracking-tight', risky && 'text-selvedge')}>{t(`risk.${level}`)}</p>
          <p className="mt-0.5 text-sm text-denim-soft">{t(`risk.${level}_desc`)}</p>
        </div>
        <input
          type="range"
          className="risk-range mt-3"
          min={0}
          max={100}
          step={5}
          value={risk}
          aria-label={t('risk.label')}
          aria-valuetext={t(`risk.${level}`)}
          onChange={(e) => change(Number(e.target.value))}
        />
        <div className="mt-2 flex justify-between gap-1 text-[11px] leading-tight text-stone" aria-hidden>
          {RISK_LEVELS.map((l) => (
            <span key={l} className={cx('w-1/5 first:text-left last:text-right [&:not(:first-child):not(:last-child)]:text-center', l === level && 'font-semibold text-denim')}>
              {t(`risk.${l}`)}
            </span>
          ))}
        </div>
      </div>

      {risky && (
        <div className="mt-4">
          <h3 className="mb-2 text-sm font-semibold">{t('risk.clash_title')}</h3>
          <ChipGroup
            name={t('risk.clash_title')}
            options={CLASH_MODES}
            labels={clashLabels}
            value={[clash]}
            onChange={(v) => onClash(v[0] ?? 'auto')}
          />
          <p className="mt-3 text-sm text-stone">{hasAnchor ? t('risk.anchor_fixed') : t('risk.anchor_auto')}</p>
        </div>
      )}
    </section>
  );
}
