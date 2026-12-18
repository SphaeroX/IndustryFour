/**
 * Figures of a market report (Task_22). The numbers come from the tool
 * `market_data.read` and are stored as data with a reference to the tool call
 * (`source`); the text of the sections is written by the model. The check
 * `reportDeviations` marks every number in the text that matches none of the
 * figures, so an invented market size shows up instead of passing as fact.
 */

export const REPORT_METRICS = [
  'demand_per_day',
  'price_level',
  'trend',
  'uncertainty',
  'trend_uncertainty',
] as const;
export type ReportMetric = (typeof REPORT_METRICS)[number];

export interface ReportFigure {
  metric: ReportMetric;
  value: number;
  unit: string;
  /** The tool call the value comes from (`<run id>:<step>`, or `reading:<time>`; a reference, so it may stand in events). */
  source: string;
}

/** The part of a market reading the report needs (as `market_data.read` returns it). */
export interface MarketReading {
  periodDays: number;
  uncertaintyPermille: number;
  trendUncertaintyPermille: number;
  products: readonly {
    key: string;
    demandPerDay: number;
    priceLevelMinor: number;
    pricePer: number;
    trendPermillePerYear: number;
  }[];
}

/** The figures of one product kind from a reading; null if the kind is not in it. */
export function marketFigures(
  reading: MarketReading,
  productKind: string,
  source: string,
): ReportFigure[] | null {
  const product = reading.products.find((entry) => entry.key === productKind);
  if (!product) return null;
  return [
    { metric: 'demand_per_day', value: product.demandPerDay, unit: 'Stk./Tag', source },
    {
      metric: 'price_level',
      value: product.priceLevelMinor,
      unit: `ct/${product.pricePer} Stk.`,
      source,
    },
    { metric: 'trend', value: product.trendPermillePerYear, unit: '‰/Jahr', source },
    { metric: 'uncertainty', value: reading.uncertaintyPermille, unit: '‰', source },
    {
      metric: 'trend_uncertainty',
      value: reading.trendUncertaintyPermille,
      unit: '‰/Jahr',
      source,
    },
  ];
}

export interface ReportDeviation {
  section: string;
  /** The number as it stands in the text. */
  text: string;
}

/** Numbers up to this size are counts in the text (two risks, 2nd quarter), not figures. */
const SMALL = 10;
/** A rounded figure (»rund 48.000«) still matches within this share. */
const ROUNDING = 0.02;

/** Every way the text may write a figure: as it is, in euros, in percent, per unit. */
function allowedValues(figures: readonly ReportFigure[]): number[] {
  const values: number[] = [];
  for (const figure of figures) {
    values.push(figure.value);
    if (figure.metric === 'price_level') {
      values.push(figure.value / 100);
      const per = /^ct\/(\d+) /.exec(figure.unit);
      if (per) values.push(Number(per[1]));
    }
    if (figure.unit.startsWith('‰')) values.push(figure.value / 10);
  }
  return values;
}

/** The readings of a number token: German (1.234,5) and English (1,234.5). */
function readings(token: string): number[] {
  const german = Number(token.replace(/[.\s]/g, '').replace(',', '.'));
  const english = Number(token.replace(/[,\s]/g, ''));
  return [german, english].filter((value) => Number.isFinite(value));
}

function matches(value: number, allowed: readonly number[]): boolean {
  return allowed.some(
    (entry) =>
      Math.abs(value - entry) < 1e-9 ||
      (entry !== 0 && Math.abs(value - entry) / Math.abs(entry) <= ROUNDING),
  );
}

const NUMBER = /\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g;

/** Numbers in the sections that match none of the figures, in order of the sections. */
export function reportDeviations(
  figures: readonly ReportFigure[],
  sections: Record<string, string>,
): ReportDeviation[] {
  const allowed = allowedValues(figures);
  const deviations: ReportDeviation[] = [];
  for (const [section, text] of Object.entries(sections)) {
    for (const match of text.matchAll(NUMBER)) {
      const values = readings(match[0]);
      if (values.every((value) => Math.abs(value) <= SMALL)) continue;
      if (values.some((value) => matches(value, allowed))) continue;
      deviations.push({ section, text: match[0] });
    }
  }
  return deviations;
}
