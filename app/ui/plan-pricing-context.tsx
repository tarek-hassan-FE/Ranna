'use client';
import { createContext, useContext } from 'react';
import { defaultPricing, type PlanPricing } from '../../lib/plan-pricing';
const PricingContext = createContext<PlanPricing>(defaultPricing);
export const PlanPricingProvider = PricingContext.Provider;
export const usePlanPricing = () => useContext(PricingContext);
