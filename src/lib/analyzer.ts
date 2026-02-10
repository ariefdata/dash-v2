export type ReportType = 'ads_campaign' | 'sales_overview';

export interface CanonicalMetadata {
    type: ReportType;
    source: string;
    generated_at: string;
    formatter_version: string;
    cost_availability?: 'available' | 'unavailable';
    currency?: string;
}

export interface AnalysisResult {
    mode: 'SALES_MODE' | 'ADS_MODE' | 'COMBINED_MODE';
    observations: string[];
    anomalies: string[];
    nextStep: string;
    disclaimer?: string;
    limitations: string[];
}

export function performAnalysis(jsonFiles: any[]): AnalysisResult {
    if (jsonFiles.length === 0) {
        throw new Error("No files provided for analysis.");
    }

    const types = new Set<ReportType>();
    const metadataMap: Record<ReportType, CanonicalMetadata[]> = {
        ads_campaign: [],
        sales_overview: []
    };

    // 1. File Inspection
    for (const file of jsonFiles) {
        const meta = file?.meta as CanonicalMetadata;
        if (!meta || !meta.type) {
            throw new Error("Invalid file: Missing canonical metadata.");
        }
        if (meta.type !== 'ads_campaign' && meta.type !== 'sales_overview') {
            throw new Error(`Unknown report type: ${meta.type}`);
        }
        types.add(meta.type);
        metadataMap[meta.type].push(meta);
    }

    // 2. Mode Selection
    let mode: 'SALES_MODE' | 'ADS_MODE' | 'COMBINED_MODE';
    if (types.has('sales_overview') && types.has('ads_campaign')) {
        mode = 'COMBINED_MODE';
    } else if (types.has('sales_overview')) {
        mode = 'SALES_MODE';
    } else if (types.has('ads_campaign')) {
        mode = 'ADS_MODE';
    } else {
        throw new Error("Invalid report combination detected.");
    }

    const observations: string[] = [];
    const anomalies: string[] = [];
    const limitations: string[] = [];
    let nextStep = "";
    let disclaimer = "";

    // Helper to get all ads
    const allAds = jsonFiles.filter(f => f.meta.type === 'ads_campaign').flatMap(f => f.ads || []);
    // Helper to get all daily sales (flattened if multiple files)
    const allSales = jsonFiles.filter(f => f.meta.type === 'sales_overview').flatMap(f => f.daily || []);

    if (mode === 'SALES_MODE') {
        analyzeSales(allSales, observations, anomalies, limitations);
        nextStep = "Review the highest performing day's organic content if conversion rate spiked unexpectedly.";
    } else if (mode === 'ADS_MODE') {
        const costAvailable = jsonFiles.filter(f => f.meta.type === 'ads_campaign').every(f => f.meta.cost_availability === 'available');
        analyzeAds(allAds, costAvailable, observations, anomalies, limitations);
        nextStep = "Identify creatives with higher than average click rates but low conversions for landing page/offer mismatch inspection.";
    } else {
        disclaimer = "Insights below show correlation, not causation.";
        analyzeCombined(allSales, allAds, observations, anomalies, limitations);
        nextStep = "Align promotional campaign dates with sales peak periods to verify temporal consistency of traffic quality.";
    }

    return {
        mode,
        observations,
        anomalies,
        nextStep,
        disclaimer: disclaimer || undefined,
        limitations
    };
}

function analyzeSales(daily: any[], obs: string[], anom: string[], limits: string[]) {
    if (daily.length === 0) {
        limits.push("Sales data array is empty.");
        return;
    }

    // Sort by date
    const sorted = [...daily].sort((a, b) => a.date.localeCompare(b.date));

    // Trend analysis
    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    if (sorted.length > 1) {
        const revChange = last.gmv - first.gmv;
        const revPct = ((revChange / (first.gmv || 1)) * 100).toFixed(1);
        obs.push(`GMV trend showed a ${revChange >= 0 ? 'growth' : 'reduction'} of ${revPct}% from start to end of the period.`);
    }

    const topDay = [...sorted].sort((a, b) => (b.gmv || 0) - (a.gmv || 0))[0];
    obs.push(`Highest GMV of ${topDay.gmv} recorded on ${topDay.date}.`);

    // Anomalies
    const avgConv = sorted.reduce((acc, curr) => acc + (curr.conversion_rate || 0), 0) / sorted.length;
    const highConvDays = sorted.filter(d => (d.conversion_rate || 0) > avgConv * 1.5);
    if (highConvDays.length > 0) {
        anom.push(`Significant conversion rate spikes detected on: ${highConvDays.map(d => d.date).join(', ')}.`);
    }
}

function analyzeAds(ads: any[], costAvailable: boolean, obs: string[], anom: string[], limits: string[]) {
    if (ads.length === 0) {
        limits.push("Ads data array is empty.");
        return;
    }

    if (!costAvailable) {
        limits.push("Cost data is unavailable in the uploaded ads report. Spend efficiency (ROAS/CPA) cannot be analyzed.");
    }

    // Comparison
    const bestCTRAd = [...ads].sort((a, b) => (b.metrics?.click_rate || 0) - (a.metrics?.click_rate || 0))[0];
    obs.push(`Top performing creative by engagement (CTR): "${bestCTRAd.creative?.video?.title || 'Unknown'}" (ID: ${bestCTRAd.creative?.video?.id}).`);

    const bestOrderAd = [...ads].sort((a, b) => (b.metrics?.sku_orders || 0) - (a.metrics?.sku_orders || 0))[0];
    obs.push(`Highest volume creative by SKU orders: "${bestOrderAd.creative?.video?.title || 'Unknown'}" (ID: ${bestOrderAd.creative?.video?.id}).`);

    // Anomalies
    const mismatch = ads.filter(ad => (ad.metrics?.clicks || 0) > 100 && (ad.metrics?.sku_orders || 0) === 0);
    if (mismatch.length > 0) {
        anom.push(`${mismatch.length} creative(s) show high engagement (clicks > 100) but zero conversions, indicating a potential creative-to-offer mismatch.`);
    }
}

function analyzeCombined(daily: any[], ads: any[], obs: string[], anom: string[], limits: string[]) {
    if (daily.length === 0 || ads.length === 0) {
        limits.push("Insufficient data for combined analysis (need both sales and ads).");
        return;
    }

    obs.push(`Analyzing correlation between ${ads.length} ad creatives and ${daily.length} days of sales performance.`);

    // Check period alignment
    const salesDates = daily.map(d => d.date).sort();
    const adDates = ads.map(a => a.time_posted?.split('T')[0]).filter(Boolean).sort();

    if (adDates.length > 0) {
        const startMatch = adDates[0] >= salesDates[0];
        const endMatch = adDates[adDates.length - 1] <= salesDates[salesDates.length - 1];
        if (!startMatch || !endMatch) {
            limits.push("Ads and Sales data periods do not perfectly overlap. Insights are limited to shared dates.");
        }
    }

    // Basic temporal check
    const topSalesDay = [...daily].sort((a, b) => (b.gmv || 0) - (a.gmv || 0))[0];
    const adsOnSameDay = ads.filter(a => a.time_posted?.startsWith(topSalesDay.date));

    if (adsOnSameDay.length > 0) {
        obs.push(`Peak sales day (${topSalesDay.date}) coincided with ${adsOnSameDay.length} ad creative posts.`);
    } else {
        anom.push(`Peak sales day (${topSalesDay.date}) occurred with no recorded ad activity in the same 24-hour window.`);
    }
}
