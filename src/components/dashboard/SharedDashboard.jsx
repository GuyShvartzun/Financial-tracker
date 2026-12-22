import React from 'react';
import MetricCards from './MetricCards';
import GrowthSummaryCards from './GrowthSummaryCards';
import EmergencyFundCard from './EmergencyFundCard';
import GoalsCard from './GoalsCard';
import DemographicBox from './DemographicBox';
import WaterfallChartModule from '../charts/WaterfallChartModule';
import { usePrivacy } from '../../context/PrivacyContext';

export default function SharedDashboard({
  roomStats,
  budgetTotals,
  goals = [],
  onUpdateGoals,
  isPrivacyMode: propPrivacy,
  roomCurrency = 'ILS',
  rates
}) {
  const { isPrivacyMode: contextPrivacy } = usePrivacy();
  const isPrivacyMode = propPrivacy ?? contextPrivacy;

  return (
    <div className="space-y-6">
      <MetricCards
        netWorth={roomStats.netWorth}
        liquid={roomStats.liquid}
        nonLiquid={roomStats.nonLiquid}
        liabilities={roomStats.liabilities}
        growthPct={roomStats.growthPct}
        isPrivacyMode={isPrivacyMode}
        currency={roomCurrency}
      />

      <GrowthSummaryCards
        avgMonthlyTotalGrowth={roomStats.avgMonthlyTotalGrowth}
        totalGrowthAmount={roomStats.totalGrowthAmount}
        avgMonthlyLiquidGrowth={roomStats.avgMonthlyLiquidGrowth}
        liquidGrowthAmount={roomStats.liquidGrowthAmount}
        isPrivacyMode={isPrivacyMode}
        currency={roomCurrency}
      />

      <GoalsCard
        goals={goals}
        onUpdateGoals={onUpdateGoals}
        metrics={{
          netWorth: roomStats.netWorth,
          liquid: roomStats.liquid,
          short: roomStats.shortTermAssets,
          nonLiquid: roomStats.nonLiquid
        }}
        growthRates={{
          avgMonthlyTotalGrowth: roomStats.avgMonthlyTotalGrowth,
          avgMonthlyLiquidGrowth: roomStats.avgMonthlyLiquidGrowth
        }}
        isPrivacyMode={isPrivacyMode}
        currency={roomCurrency}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <EmergencyFundCard
          emergencyMonths={roomStats.emergencyMonths}
          shortTermAssets={roomStats.shortTermAssets}
          monthlyExp={roomStats.monthlyExp}
          isPrivacyMode={isPrivacyMode}
          currency={roomCurrency}
        />

        <div className="lg:col-span-2">
          <WaterfallChartModule budgetTotals={budgetTotals} isPrivacyMode={isPrivacyMode} roomCurrency={roomCurrency} />
        </div>
      </div>

      <DemographicBox 
        netWorth={roomStats.netWorth} 
        liquid={roomStats.liquid} 
        nonLiquid={roomStats.nonLiquid}
        isCouple={true} 
        label="השוואה דמוגרפית לזוג מול נתוני הלמ״ס"
        isPrivacyMode={isPrivacyMode}
        roomCurrency={roomCurrency}
        rates={rates}
      />
    </div>
  );
}
