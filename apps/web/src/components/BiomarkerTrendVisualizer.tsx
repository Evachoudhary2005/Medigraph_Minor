"use client";
import { useState, useMemo } from "react";
import Icon from "@/components/ui/Icon";
import { Badge, cx } from "@/components/ui";

export type BiomarkerPoint = {
  date: string;
  value?: number;
  systolic?: number;
  diastolic?: number;
  status: string;
  notes?: string;
};

export type BiomarkerCategory = {
  id: string;
  title_en: string;
  title_hi: string;
  unit: string;
  icon: string;
  points: BiomarkerPoint[];
  latest: string;
  baseline: string;
  delta: string;
  trajectory: "rising" | "falling" | "stable" | "fluctuating";
  alert_level: "urgent" | "caution" | "controlled" | "optimal";
  reference: {
    optimal_max: number;
    caution_max: number;
    danger_min: number;
    label_en: string;
    label_hi: string;
  };
  interpretation_en: string;
  interpretation_hi: string;
  recommendation_en: string;
  recommendation_hi: string;
};

type Props = {
  categories: BiomarkerCategory[];
  lang?: "en" | "hi";
  patientId?: string;
};

const CHART_WIDTH = 640;
const CHART_HEIGHT = 220;
const PADDING = { top: 25, right: 30, bottom: 35, left: 45 };
const INNER_W = CHART_WIDTH - PADDING.left - PADDING.right;
const INNER_H = CHART_HEIGHT - PADDING.top - PADDING.bottom;

export default function BiomarkerTrendVisualizer({
  categories,
  lang = "en",
}: Props) {
  const [selectedId, setSelectedId] = useState<string>(
    categories[0]?.id || "blood_pressure"
  );
  const [hoveredPoint, setHoveredPoint] = useState<{
    index: number;
    x: number;
    y: number;
    data: BiomarkerPoint;
    type?: "systolic" | "diastolic" | "single";
  } | null>(null);

  const activeCategory = useMemo(() => {
    return (
      categories.find((c) => c.id === selectedId) ||
      categories[0] ||
      null
    );
  }, [categories, selectedId]);

  const isBP = activeCategory?.id === "blood_pressure";

  const { yMin, yMax } = useMemo(() => {
    if (!activeCategory) return { yMin: 0, yMax: 1 };
    if (isBP) {
      const allVals = activeCategory.points.flatMap((p) => [
        p.systolic || 0,
        p.diastolic || 0,
      ]);
      const min = Math.min(...allVals, 60);
      const max = Math.max(...allVals, 160);
      return {
        yMin: Math.floor(min / 10) * 10 - 10,
        yMax: Math.ceil(max / 10) * 10 + 10,
      };
    }
    const allVals = activeCategory.points.map((p) => p.value || 0);
    const min = Math.min(...allVals, activeCategory.reference.optimal_max * 0.7);
    const max = Math.max(...allVals, activeCategory.reference.danger_min * 1.15);
    return {
      yMin: Math.max(0, Math.floor(min * 0.85)),
      yMax: Math.ceil(max * 1.1),
    };
  }, [activeCategory, isBP]);

  const getY = (val: number) => {
    const range = yMax - yMin || 1;
    return PADDING.top + INNER_H - ((val - yMin) / range) * INNER_H;
  };

  const getX = (index: number) => {
    const total = activeCategory?.points.length ?? 0;
    if (total <= 1) return PADDING.left + INNER_W / 2;
    return PADDING.left + (index / (total - 1)) * INNER_W;
  };

  const primaryCoords = useMemo(() => {
    if (!activeCategory) return [];
    return activeCategory.points.map((p, i) => ({
      x: getX(i),
      y: getY(isBP ? p.systolic || 0 : p.value || 0),
      point: p,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory, isBP, yMin, yMax]);

  const secondaryCoords = useMemo(() => {
    if (!activeCategory || !isBP) return [];
    return activeCategory.points.map((p, i) => ({
      x: getX(i),
      y: getY(p.diastolic || 0),
      point: p,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory, isBP, yMin, yMax]);

  if (!activeCategory || activeCategory.points.length === 0) {
    return (
      <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-surface-muted text-ink-muted">
          <Icon name="activity" className="w-5 h-5" />
        </div>
        <p className="text-sm text-ink-muted">
          {lang === "en"
            ? "No biomarker trend data available."
            : "बायोमार्कर ट्रेंड डेटा उपलब्ध नहीं है।"}
        </p>
      </div>
    );
  }

  const makeLinePath = (coords: Array<{ x: number; y: number }>) => {
    if (coords.length === 0) return "";
    return coords.reduce((acc, curr, idx) => {
      return idx === 0 ? `M ${curr.x} ${curr.y}` : `${acc} L ${curr.x} ${curr.y}`;
    }, "");
  };

  const makeAreaPath = (coords: Array<{ x: number; y: number }>) => {
    if (coords.length === 0) return "";
    const bottom = PADDING.top + INNER_H;
    const line = coords.reduce((acc, curr, idx) => {
      return idx === 0 ? `M ${curr.x} ${curr.y}` : `${acc} L ${curr.x} ${curr.y}`;
    }, "");
    return `${line} L ${coords[coords.length - 1].x} ${bottom} L ${coords[0].x} ${bottom} Z`;
  };

  const yTicks = [yMin, Math.round((yMin + yMax) / 2), yMax];
  const statusDot =
    activeCategory.alert_level === "controlled" || activeCategory.alert_level === "optimal"
      ? "bg-success"
      : activeCategory.alert_level === "caution"
      ? "bg-warning"
      : "bg-danger";

  return (
    <div className="card space-y-5 p-5">
      {/* Header + category switcher */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Icon name="activity" className="w-4 h-4 text-ink-muted" />
            {lang === "en" ? "Longitudinal biomarker trends" : "बायोमार्कर ट्रेंड विश्लेषण"}
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            {lang === "en"
              ? "Longitudinal observations with clinical threshold analysis."
              : "चिकित्सीय सीमा और परिवर्तन दर के साथ स्वास्थ्य रुझान।"}
          </p>
        </div>

        <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-line bg-surface-muted/60 p-0.5">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedId(c.id);
                setHoveredPoint(null);
              }}
              className={cx(
                "whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                activeCategory.id === c.id
                  ? "bg-surface text-accent shadow-card"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              {lang === "en" ? c.title_en : c.title_hi}
            </button>
          ))}
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-line bg-surface-muted/30 px-3.5 py-3">
          <div className="text-[11px] font-medium text-ink-muted">
            {lang === "en" ? "Latest value" : "वर्तमान मान"}
          </div>
          <div className="mt-1 text-base font-semibold text-ink num">
            {activeCategory.latest}
          </div>
        </div>

        <div className="rounded-lg border border-line bg-surface-muted/30 px-3.5 py-3">
          <div className="text-[11px] font-medium text-ink-muted">
            {lang === "en" ? "Initial baseline" : "आरंभिक आधार"}
          </div>
          <div className="mt-1 text-base font-semibold text-ink-muted num">
            {activeCategory.baseline}
          </div>
        </div>

        <div className="rounded-lg border border-line bg-surface-muted/30 px-3.5 py-3">
          <div className="text-[11px] font-medium text-ink-muted">
            {lang === "en" ? "Net change" : "कुल बदलाव"}
          </div>
          <div
            className={cx(
              "mt-1 text-base font-semibold num",
              activeCategory.trajectory === "falling"
                ? "text-success"
                : activeCategory.trajectory === "rising"
                ? "text-warning"
                : "text-ink"
            )}
          >
            {activeCategory.delta}
          </div>
        </div>

        <div className="rounded-lg border border-line bg-surface-muted/30 px-3.5 py-3">
          <div className="text-[11px] font-medium text-ink-muted">
            {lang === "en" ? "Clinical status" : "क्लिनिकल स्थिति"}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <span className={cx("h-2 w-2 rounded-full", statusDot)} />
            <span className="text-sm font-semibold capitalize text-ink">
              {activeCategory.alert_level}
            </span>
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="relative overflow-hidden rounded-lg border border-line bg-surface-muted/30 p-2 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-end gap-4 px-2 text-[11px] text-ink-muted">
          {isBP ? (
            <>
              <div className="flex items-center gap-1.5">
                <span className="h-1 w-3 rounded-full bg-accent" />
                <span>Systolic</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-1 w-3 rounded-full bg-success" />
                <span>Diastolic</span>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="h-1 w-3 rounded-full bg-accent" />
              <span>{activeCategory.title_en}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border border-success-border bg-success-soft" />
            <span>Target zone</span>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          className="h-auto w-full select-none overflow-visible"
        >
          {/* Target band */}
          {activeCategory.reference && (
            <rect
              x={PADDING.left}
              y={getY(activeCategory.reference.optimal_max)}
              width={INNER_W}
              height={Math.max(
                4,
                getY(activeCategory.reference.optimal_max * 0.7) -
                  getY(activeCategory.reference.optimal_max)
              )}
              fill="#0E7A5F"
              opacity="0.07"
            />
          )}

          {/* Danger threshold */}
          {activeCategory.reference?.danger_min && (
            <line
              x1={PADDING.left}
              y1={getY(activeCategory.reference.danger_min)}
              x2={PADDING.left + INNER_W}
              y2={getY(activeCategory.reference.danger_min)}
              stroke="#B42318"
              strokeDasharray="4 4"
              strokeWidth="1.2"
              opacity="0.55"
            />
          )}

          {/* Grid + Y ticks */}
          {yTicks.map((tick, i) => (
            <g key={i}>
              <line
                x1={PADDING.left}
                y1={getY(tick)}
                x2={PADDING.left + INNER_W}
                y2={getY(tick)}
                stroke="#E2E7EC"
                strokeDasharray="2 3"
                strokeWidth="1"
              />
              <text
                x={PADDING.left - 8}
                y={getY(tick) + 3}
                textAnchor="end"
                className="fill-[#8A94A3] font-mono text-[10px]"
              >
                {tick}
              </text>
            </g>
          ))}

          {/* Area fills */}
          {isBP ? (
            <>
              <path d={makeAreaPath(primaryCoords)} fill="#0F5E8C" opacity="0.10" />
              <path d={makeAreaPath(secondaryCoords)} fill="#0E7A5F" opacity="0.08" />
            </>
          ) : (
            <path d={makeAreaPath(primaryCoords)} fill="#0F5E8C" opacity="0.10" />
          )}

          {/* Primary line */}
          <path
            d={makeLinePath(primaryCoords)}
            fill="none"
            stroke="#0F5E8C"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Secondary line */}
          {isBP && (
            <path
              d={makeLinePath(secondaryCoords)}
              fill="none"
              stroke="#0E7A5F"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* X-axis labels */}
          {activeCategory.points.map((p, idx) => (
            <text
              key={idx}
              x={getX(idx)}
              y={PADDING.top + INNER_H + 18}
              textAnchor="middle"
              className="fill-[#8A94A3] font-mono text-[10px]"
            >
              {new Date(p.date).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })}
            </text>
          ))}

          {/* Primary markers */}
          {primaryCoords.map((coord, idx) => {
            const isHovered = hoveredPoint?.index === idx;
            return (
              <g
                key={`primary-${idx}`}
                className="cursor-pointer"
                onMouseEnter={() =>
                  setHoveredPoint({
                    index: idx,
                    x: coord.x,
                    y: coord.y,
                    data: coord.point,
                    type: isBP ? "systolic" : "single",
                  })
                }
                onMouseLeave={() => setHoveredPoint(null)}
              >
                <circle
                  cx={coord.x}
                  cy={coord.y}
                  r={isHovered ? 8 : 5}
                  fill="#0F5E8C"
                  opacity={isHovered ? 0.2 : 0}
                />
                <circle
                  cx={coord.x}
                  cy={coord.y}
                  r={isHovered ? 5 : 3.5}
                  fill="#0F5E8C"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
              </g>
            );
          })}

          {/* Secondary markers */}
          {isBP &&
            secondaryCoords.map((coord, idx) => {
              const isHovered = hoveredPoint?.index === idx;
              return (
                <g
                  key={`secondary-${idx}`}
                  className="cursor-pointer"
                  onMouseEnter={() =>
                    setHoveredPoint({
                      index: idx,
                      x: coord.x,
                      y: coord.y,
                      data: coord.point,
                      type: "diastolic",
                    })
                  }
                  onMouseLeave={() => setHoveredPoint(null)}
                >
                  <circle
                    cx={coord.x}
                    cy={coord.y}
                    r={isHovered ? 8 : 5}
                    fill="#0E7A5F"
                    opacity={isHovered ? 0.2 : 0}
                  />
                  <circle
                    cx={coord.x}
                    cy={coord.y}
                    r={isHovered ? 5 : 3.5}
                    fill="#0E7A5F"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                </g>
              );
            })}
        </svg>

        {hoveredPoint && (
          <div
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full space-y-0.5 rounded-lg bg-ink px-3 py-2 text-xs text-white shadow-raised"
            style={{
              left: `${(hoveredPoint.x / CHART_WIDTH) * 100}%`,
              top: `${Math.max(10, (hoveredPoint.y / CHART_HEIGHT) * 100 - 8)}%`,
            }}
          >
            <div className="font-mono text-[10px] text-white/60">
              {new Date(hoveredPoint.data.date).toLocaleDateString()}
            </div>
            <div className="text-sm font-semibold num">
              {isBP
                ? `${hoveredPoint.data.systolic}/${hoveredPoint.data.diastolic} mmHg`
                : `${hoveredPoint.data.value} ${activeCategory.unit}`}
            </div>
            <div className="text-[10px] font-medium text-white/75">
              {hoveredPoint.data.status}
            </div>
            {hoveredPoint.data.notes && (
              <div className="text-[10px] text-white/60">{hoveredPoint.data.notes}</div>
            )}
          </div>
        )}
      </div>

      {/* Interpretation */}
      <div className="rounded-lg border border-line bg-surface-muted/30 p-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-accent-border bg-accent-soft text-accent">
            <Icon name="info" className="w-4 h-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h4 className="text-xs font-semibold text-ink">
              {lang === "en" ? "Clinical trajectory insight" : "चिकित्सीय रुझान विश्लेषण"}
            </h4>
            <p className="mt-1 text-xs leading-5 text-ink-muted">
              {lang === "en"
                ? activeCategory.interpretation_en
                : activeCategory.interpretation_hi}
            </p>
            <div className="mt-2 flex flex-wrap items-baseline gap-1.5 text-xs">
              <span className="font-semibold text-ink">
                {lang === "en" ? "Action plan:" : "कार्य योजना:"}
              </span>
              <span className="text-ink-muted">
                {lang === "en"
                  ? activeCategory.recommendation_en
                  : activeCategory.recommendation_hi}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-[11px] text-ink-muted">
          <span>
            <span className="font-medium text-ink">
              {lang === "en" ? "Threshold guidelines: " : "मानक दिशानिर्देश: "}
            </span>
            {lang === "en"
              ? activeCategory.reference.label_en
              : activeCategory.reference.label_hi}
          </span>
          <Badge mono>Unit: {activeCategory.unit}</Badge>
        </div>
      </div>
    </div>
  );
}
