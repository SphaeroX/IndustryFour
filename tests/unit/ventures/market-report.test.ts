import { describe, expect, it } from 'vitest';
import { marketFigures, reportDeviations, type ReportFigure } from '@industryfour/core';

// Task_22: the figures of a market report come from the tool `market_data.read`,
// never from the model. The text around them is written by the model; a check
// marks every number in it that matches none of the figures.

const reading = {
  periodStartDay: 0,
  periodDays: 30,
  uncertaintyPermille: 150,
  trendUncertaintyPermille: 20,
  products: [
    {
      key: 'normschrauben',
      demandPerDay: 48_250,
      priceLevelMinor: 1_890,
      pricePer: 1000,
      trendPermillePerYear: 35,
    },
    {
      key: 'zeichnungsteile',
      demandPerDay: 6_100,
      priceLevelMinor: 9_400,
      pricePer: 1000,
      trendPermillePerYear: -10,
    },
  ],
};

const SOURCE = 'run-1#4';

describe('figures of a market report', () => {
  it('takes demand, price level, trend and uncertainty of the product kind from the tool', () => {
    expect(marketFigures(reading, 'normschrauben', SOURCE)).toEqual([
      { metric: 'demand_per_day', value: 48_250, unit: 'Stk./Tag', source: SOURCE },
      { metric: 'price_level', value: 1_890, unit: 'ct/1000 Stk.', source: SOURCE },
      { metric: 'trend', value: 35, unit: '‰/Jahr', source: SOURCE },
      { metric: 'uncertainty', value: 150, unit: '‰', source: SOURCE },
      { metric: 'trend_uncertainty', value: 20, unit: '‰/Jahr', source: SOURCE },
    ]);
  });

  it('has no figures for a product kind the tool does not know', () => {
    expect(marketFigures(reading, 'gold', SOURCE)).toBeNull();
  });
});

describe('numbers in the text against the figures', () => {
  const figures = marketFigures(reading, 'normschrauben', SOURCE) as ReportFigure[];

  it('accepts the figures in the usual ways of writing them', () => {
    expect(
      reportDeviations(figures, {
        demand: 'Der Markt nimmt rund 48.250 Stück am Tag ab (± 15 %).',
        priceLevel: 'Üblich sind 18,90 € je 1.000 Stück, also 1890 ct.',
        trend: 'Die Nachfrage wächst um 3,5 % im Jahr (35 ‰), unsicher um ± 2 %.',
        risks: 'Zwei Wettbewerber; Saison im 2. Quartal.',
      }),
    ).toEqual([]);
  });

  it('allows a rounded figure within 2 %', () => {
    expect(reportDeviations(figures, { demand: 'Etwa 48.000 Stück am Tag.' })).toEqual([]);
  });

  it('marks a number that matches no figure, with its section', () => {
    expect(
      reportDeviations(figures, {
        demand: 'Der Markt nimmt 50.000 Stück am Tag ab.',
        trend: 'Wachstum 3,5 % im Jahr.',
        recommendationText: 'Bei einem Preis von 25,00 € lohnt es sich.',
      }),
    ).toEqual([
      { section: 'demand', text: '50.000' },
      { section: 'recommendationText', text: '25,00' },
    ]);
  });

  it('reads English numbers too', () => {
    expect(reportDeviations(figures, { demand: 'About 48,250 pieces a day.' })).toEqual([]);
  });
});
