import * as XLSX from 'xlsx';

// Common Normalizers
function normalizeNumber(val: any, rowIndex: number, fieldName: string): number | null {
    if (val === undefined || val === null) return null;
    const s = String(val).trim();
    if (s === "" || s === "-" || s === "—" || s === "N/A") return null;

    // Remove: commas, currency symbols (Rp, IDR), and percent sign (%)
    // We achieve this by keeping only digits, dots, and minus signs
    const clean = s
        .replace(/,/g, '')
        .replace(/Rp/gi, '')
        .replace(/IDR/gi, '')
        .replace(/%/g, '')
        .replace(/[^\d.-]/g, '')
        .trim();

    const num = parseFloat(clean);
    if (isNaN(num)) throw new Error(`Invalid numeric value at row ${rowIndex + 1} for field "${fieldName}": ${val}`);
    return num;
}

function normalizeHeader(h: any): string {
    return String(h || '')
        .replace(/\u00A0/g, " ")
        .replace(/\n|\r/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

/**
 * Normalizes date to ISO string.
 * For overview reports, we provide YYYY-MM-DD as requested.
 */
function normalizeDate(val: any, rowIndex: number, fieldName: string, justDate: boolean = false): string | null {
    if (!val) return null;
    let d: Date;

    if (typeof val === 'number') {
        const dateCode = XLSX.SSF.parse_date_code(val);
        d = new Date(dateCode.y, dateCode.m - 1, dateCode.d, dateCode.H, dateCode.M, dateCode.S);
    } else {
        d = new Date(val);
    }

    if (isNaN(d.getTime())) return null;

    if (justDate) {
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${d.getFullYear()}-${month}-${day}`;
    }

    return d.toISOString();
}

// ─────────────────────────────────────────────────────────────────────────────
// TIKTOK ADS FORMATTER
// ─────────────────────────────────────────────────────────────────────────────

const ADS_REQUIRED_HEADERS = [
    'Campaign name', 'Campaign ID', 'Product ID', 'Creative type', 'Video title', 'Video ID',
    'TikTok account', 'Time posted', 'Status', 'Authorization type', 'Cost', 'SKU orders',
    'Cost per order', 'Gross revenue', 'ROI', 'Product ad impressions', 'Product ad clicks',
    'Product ad click rate', 'Ad conversion rate', '2-second ad video view rate',
    '6-second ad video view rate', '25% ad video view rate', '50% ad video view rate',
    '75% ad video view rate', '100% ad video view rate', 'Currency'
];

function parseCost(val: any, rowIndex: number): number {
    if (val === undefined || val === null) return 0;
    const s = String(val).trim();
    if (s === "" || s === "-" || s === "—") return 0;
    const clean = s.replace(/,/g, '').replace(/Rp/gi, '').replace(/IDR/gi, '').replace(/[^\d.]/g, '').trim();
    const num = parseFloat(clean);
    if (isNaN(num)) throw new Error(`Critical Error: Could not parse Cost at row ${rowIndex + 1}. Value: "${val}"`);
    return num;
}

export function formatTikTokAds(buffer: ArrayBuffer) {
    const workbook = XLSX.read(buffer, { type: 'array' });
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];

    if (rawRows.length === 0) throw new Error('The file is empty.');

    const normalizedHeaders = rawRows[0].map(normalizeHeader);
    const missingHeaders = ADS_REQUIRED_HEADERS.filter(h => !normalizedHeaders.includes(h));
    if (missingHeaders.length > 0) throw new Error(`Missing required headers: ${missingHeaders.join(', ')}`);

    const data = rawRows.slice(1).map((row) => {
        const obj: any = {};
        normalizedHeaders.forEach((header, i) => obj[header] = row[i]);
        return obj;
    });

    if (data.length === 0) {
        return {
            meta: {
                source: "tiktok_ads",
                type: "ads_campaign",
                generated_at: new Date().toISOString(),
                formatter_version: "v0.1",
                cost_availability: "unavailable"
            },
            ads: []
        };
    }

    const isCostProvided = data.some(row => {
        const s = String(row['Cost'] || '').trim();
        return s !== "" && s !== "-" && s !== "—" && s !== "N/A";
    });

    const ads = data.map((row, index) => ({
        campaign: {
            id: String(row['Campaign ID'] || ''),
            name: String(row['Campaign name'] || ''),
            status: String(row['Status'] || '')
        },
        creative: {
            type: String(row['Creative type'] || ''),
            video: { id: String(row['Video ID'] || ''), title: String(row['Video title'] || '') }
        },
        account: String(row['TikTok account'] || ''),
        product_id: String(row['Product ID'] || ''),
        authorization_type: String(row['Authorization type'] || ''),
        time_posted: normalizeDate(row['Time posted'], index, 'Time posted'),
        metrics: {
            cost: isCostProvided ? parseCost(row['Cost'], index) : null,
            sku_orders: normalizeNumber(row['SKU orders'], index, 'SKU orders'),
            cost_per_order: normalizeNumber(row['Cost per order'], index, 'Cost per order'),
            gross_revenue: normalizeNumber(row['Gross revenue'], index, 'Gross revenue'),
            roi: normalizeNumber(row['ROI'], index, 'ROI'),
            impressions: normalizeNumber(row['Product ad impressions'], index, 'Product ad impressions'),
            clicks: normalizeNumber(row['Product ad clicks'], index, 'Product ad clicks'),
            click_rate: normalizeNumber(row['Product ad click rate'], index, 'Product ad click rate'),
            conversion_rate: normalizeNumber(row['Ad conversion rate'], index, 'Ad conversion rate'),
            video_view_rate: {
                "2s": normalizeNumber(row['2-second ad video view rate'], index, '2-second ad video view rate'),
                "6s": normalizeNumber(row['6-second ad video view rate'], index, '6-second ad video view rate'),
                "25pct": normalizeNumber(row['25% ad video view rate'], index, '25% ad video view rate'),
                "50pct": normalizeNumber(row['50% ad video view rate'], index, '50% ad video view rate'),
                "75pct": normalizeNumber(row['75% ad video view rate'], index, '75% ad video view rate'),
                "100pct": normalizeNumber(row['100% ad video view rate'], index, '100% ad video view rate')
            }
        }
    }));

    return {
        meta: {
            source: "tiktok_ads",
            type: "ads_campaign",
            currency: String(data[0]['Currency'] || 'N/A'),
            generated_at: new Date().toISOString(),
            formatter_version: "v0.1",
            metrics_note: "All metrics are raw platform values. Cost parsing must be validated before analysis.",
            cost_availability: isCostProvided ? "available" : "unavailable",
            cost_note: isCostProvided ? "Cost values are present." : "Cost is not provided."
        },
        ads
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// TIKTOK OVERVIEW FORMATTER
// ─────────────────────────────────────────────────────────────────────────────

const OVERVIEW_REQUIRED_HEADERS = [
    'Tanggal',
    'Nilai Bruto Barang Dagangan (GMV) (Rp)',
    'Pengembalian dana (Rp)',
    'Detail pendapatan bruto dengan subsidi produk platform',
    'Produk terjual',
    'Pembeli unik',
    'Tayangan halaman',
    'Kunjungan halaman Toko',
    'Pesanan SKU',
    'Pesanan',
    'Persentase konversi'
];

export function formatTikTokOverview(buffer: ArrayBuffer) {
    const workbook = XLSX.read(buffer, { type: 'array' });
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];

    if (rawRows.length === 0) throw new Error('The file is empty.');

    const normalizedHeaders = rawRows[0].map(normalizeHeader);
    const missingHeaders = OVERVIEW_REQUIRED_HEADERS.filter(h => !normalizedHeaders.includes(h));
    if (missingHeaders.length > 0) {
        throw new Error(`Missing required headers: ${missingHeaders.join(', ')}`);
    }

    const data = rawRows.slice(1).map((row) => {
        const obj: any = {};
        normalizedHeaders.forEach((header, i) => obj[header] = row[i]);
        return obj;
    });

    const daily = data.map((row, index) => ({
        date: normalizeDate(row['Tanggal'], index, 'Tanggal', true),
        gmv: normalizeNumber(row['Nilai Bruto Barang Dagangan (GMV) (Rp)'], index, 'Nilai Bruto Barang Dagangan (GMV) (Rp)'),
        refund: normalizeNumber(row['Pengembalian dana (Rp)'], index, 'Pengembalian dana (Rp)'),
        gross_revenue_with_subsidy: normalizeNumber(row['Detail pendapatan bruto dengan subsidi produk platform'], index, 'Detail pendapatan bruto dengan subsidi produk platform'),
        products_sold: normalizeNumber(row['Produk terjual'], index, 'Produk terjual'),
        unique_buyers: normalizeNumber(row['Pembeli unik'], index, 'Pembeli unik'),
        page_views: normalizeNumber(row['Tayangan halaman'], index, 'Tayangan halaman'),
        store_visits: normalizeNumber(row['Kunjungan halaman Toko'], index, 'Kunjungan halaman Toko'),
        sku_orders: normalizeNumber(row['Pesanan SKU'], index, 'Pesanan SKU'),
        orders: normalizeNumber(row['Pesanan'], index, 'Pesanan'),
        conversion_rate: normalizeNumber(row['Persentase konversi'], index, 'Persentase konversi')
    }));

    return {
        meta: {
            source: "tiktok_overview",
            type: "sales_overview",
            currency: "IDR",
            generated_at: new Date().toISOString(),
            formatter_version: "v0.1"
        },
        daily
    };
}
