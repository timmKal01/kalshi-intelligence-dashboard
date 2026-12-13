import type { Candle, Market, NoteRow, Snapshot, Trade } from '@/types';
import { countSnapshot } from '@/lib/kalshi/normalize';

/**
 * Demo data. It is generated, deterministic, and labelled as demo everywhere it
 * is returned. It exists so every screen can be reviewed without spending Apify
 * runs, never to pass itself off as live market data.
 */

function mulberry32(seed: number) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const round = (value: number, places = 6) => Number(value.toFixed(places));

interface SeriesSpec {
    series: string;
    category: string;
    event: string;
    question: string;
    strikes: string[];
    base: number;
    volume: number;
}

const SERIES: SeriesSpec[] = [
    {
        series: 'KXFED',
        category: 'Economics',
        event: 'KXFED-27JAN',
        question: 'Will the Fed cut rates at the January 2027 meeting?',
        strikes: ['CUT25', 'CUT50', 'HOLD', 'HIKE'],
        base: 0.62,
        volume: 4_800_000,
    },
    {
        series: 'KXCPI',
        category: 'Economics',
        event: 'KXCPI-27FEB',
        question: 'Will core CPI come in above 3.0% for February 2027?',
        strikes: ['ABOVE30', 'ABOVE32', 'BELOW28'],
        base: 0.41,
        volume: 1_950_000,
    },
    {
        series: 'KXGDP',
        category: 'Economics',
        event: 'KXGDP-27Q1',
        question: 'Will Q1 2027 GDP growth be above 2%?',
        strikes: ['ABOVE2', 'ABOVE3', 'NEGATIVE'],
        base: 0.55,
        volume: 780_000,
    },
    {
        series: 'KXBTC',
        category: 'Crypto',
        event: 'KXBTC-27JUN',
        question: 'Will Bitcoin close above $150,000 on 30 June 2027?',
        strikes: ['150K', '200K', '100K'],
        base: 0.34,
        volume: 3_400_000,
    },
    {
        series: 'KXETH',
        category: 'Crypto',
        event: 'KXETH-27MAR',
        question: 'Will Ethereum close above $6,000 on 31 March 2027?',
        strikes: ['6K', '8K', '4K'],
        base: 0.28,
        volume: 1_100_000,
    },
    {
        series: 'KXNASDAQ',
        category: 'Economics',
        event: 'KXNASDAQ-27DEC',
        question: 'Will the Nasdaq 100 finish 2027 above 30,000?',
        strikes: ['30K', '35K', '25K'],
        base: 0.47,
        volume: 620_000,
    },
    {
        series: 'KXPRES',
        category: 'Politics',
        event: 'KXPRES-28',
        question: 'Who will win the 2028 US presidential election?',
        strikes: ['DEM-A', 'DEM-B', 'GOP-A', 'GOP-B', 'IND'],
        base: 0.22,
        volume: 9_600_000,
    },
    {
        series: 'KXSENATE',
        category: 'Politics',
        event: 'KXSENATE-28',
        question: 'Which party wins control of the Senate in 2028?',
        strikes: ['DEM', 'GOP', 'SPLIT'],
        base: 0.5,
        volume: 2_200_000,
    },
    {
        series: 'KXSCOTUS',
        category: 'Politics',
        event: 'KXSCOTUS-27',
        question: 'Will a Supreme Court justice retire before 2028?',
        strikes: ['YES27', 'YES28', 'NO'],
        base: 0.19,
        volume: 410_000,
    },
    {
        series: 'KXNBA',
        category: 'Sports',
        event: 'KXNBA-27',
        question: 'Who wins the 2027 NBA championship?',
        strikes: ['BOS', 'DEN', 'OKC', 'NYK', 'LAL', 'MIL'],
        base: 0.16,
        volume: 5_200_000,
    },
    {
        series: 'KXNFL',
        category: 'Sports',
        event: 'KXSB-28',
        question: 'Who wins Super Bowl LXII?',
        strikes: ['KC', 'SF', 'BUF', 'PHI', 'BAL', 'DET'],
        base: 0.13,
        volume: 7_100_000,
    },
    {
        series: 'KXMLB',
        category: 'Sports',
        event: 'KXMLB-27',
        question: 'Who wins the 2027 World Series?',
        strikes: ['LAD', 'NYY', 'ATL', 'HOU', 'PHI', 'SD'],
        base: 0.11,
        volume: 3_050_000,
    },
    {
        series: 'KXNHL',
        category: 'Sports',
        event: 'KXNHL-27',
        question: 'Who wins the 2027 Stanley Cup?',
        strikes: ['EDM', 'FLA', 'COL', 'TOR', 'NYR', 'VGK'],
        base: 0.12,
        volume: 1_640_000,
    },
    {
        series: 'KXWXNYC',
        category: 'Weather',
        event: 'KXWXNYC-27FEB',
        question: 'Will New York see more than 10 inches of snow in February 2027?',
        strikes: ['ABOVE10', 'ABOVE20', 'BELOW5'],
        base: 0.37,
        volume: 240_000,
    },
    {
        series: 'KXHURR',
        category: 'Weather',
        event: 'KXHURR-27',
        question: 'How many named storms will the 2027 Atlantic season produce?',
        strikes: ['OVER12', 'OVER16', 'UNDER8'],
        base: 0.44,
        volume: 190_000,
    },
    {
        series: 'KXOSCAR',
        category: 'Culture',
        event: 'KXOSCAR-27',
        question: 'Which film wins Best Picture at the 2027 Oscars?',
        strikes: ['FILM-A', 'FILM-B', 'FILM-C', 'FILM-D'],
        base: 0.31,
        volume: 860_000,
    },
    {
        series: 'KXAI',
        category: 'Technology',
        event: 'KXAI-27',
        question: 'Will a US lab announce an AGI claim before 2028?',
        strikes: ['YES27', 'YES28', 'NO'],
        base: 0.12,
        volume: 520_000,
    },
    {
        series: 'KXCHIP',
        category: 'Technology',
        event: 'KXCHIP-27',
        question: 'Will chip export controls be tightened in 2027?',
        strikes: ['YES', 'NO'],
        base: 0.58,
        volume: 330_000,
    },
    {
        series: 'KXELECTION-UK',
        category: 'Politics',
        event: 'KXUK-28',
        question: 'Which party wins the next UK general election?',
        strikes: ['LAB', 'CON', 'LIB', 'OTHER'],
        base: 0.4,
        volume: 640_000,
    },
    {
        series: 'KXELECTION-BR',
        category: 'Politics',
        event: 'KXBR-28',
        question: 'Who wins the 2028 Brazilian presidential election?',
        strikes: ['CAND-A', 'CAND-B', 'CAND-C'],
        base: 0.45,
        volume: 210_000,
    },
];

const DAY = 86_400_000;

export function demoSnapshot(now = Date.now()): Snapshot {
    const random = mulberry32(20261212);
    const markets: Market[] = [];
    const trades: Trade[] = [];
    const candles: Candle[] = [];

    for (const spec of SERIES) {
        spec.strikes.forEach((strike, index) => {
            const ticker = `${spec.series}-${spec.event.split('-').at(-1)}-${strike}`;
            const drift = (random() - 0.5) * 0.22;
            const price = Math.min(0.94, Math.max(0.02, spec.base + drift - index * 0.045));
            const spread = round(0.005 + random() * 0.035, 4);
            const yesBid = round(Math.max(0.01, price - spread / 2), 4);
            const yesAsk = round(Math.min(0.99, price + spread / 2), 4);
            const volume = Math.round(spec.volume * (0.08 + random() * 0.5));
            const volume24h = Math.round(volume * (0.004 + random() * 0.05));
            const openInterest = Math.round(volume * (0.2 + random() * 0.6));
            const openedDaysAgo = Math.round(random() * 120) + 1;
            const closesInDays = Math.round(random() * 300) + 5;
            const collectedAt = new Date(now - Math.round(random() * 120_000)).toISOString();
            markets.push({
                rowType: 'market',
                source: 'demo',
                marketTicker: ticker,
                eventTicker: spec.event,
                seriesTicker: spec.series,
                title: `${spec.question} ${strike}`,
                subtitle: strike,
                category: spec.category,
                seriesTags: [],
                status: random() > 0.94 ? 'closed' : 'active',
                result: null,
                yesBid,
                yesAsk,
                noBid: round(1 - yesAsk, 4),
                noAsk: round(1 - yesBid, 4),
                lastPrice: round(Math.min(yesAsk, Math.max(yesBid, price + (random() - 0.5) * 0.01)), 4),
                impliedProbability: round(((yesBid + yesAsk) / 2) * 100, 2),
                probabilityMethod: 'yes_bid_ask_midpoint',
                spread,
                volume,
                volume24h,
                openInterest,
                liquidity:
                    index % 3 === 0
                        ? {
                              available: true,
                              measurement: 'visible_orderbook_depth',
                              yesBidLevels: 4 + Math.round(random() * 8),
                              noBidLevels: 3 + Math.round(random() * 7),
                              yesBidContracts: 400 + Math.round(random() * 3000),
                              noBidContracts: 300 + Math.round(random() * 2600),
                              yesBidNotional: 200 + Math.round(random() * 2600),
                              noBidNotional: 180 + Math.round(random() * 2200),
                          }
                        : { available: false, measurement: 'not_collected' },
                openTime: new Date(now - openedDaysAgo * DAY).toISOString(),
                closeTime: new Date(now + closesInDays * DAY).toISOString(),
                expirationTime: new Date(now + closesInDays * DAY + DAY).toISOString(),
                latestExpirationTime: new Date(now + closesInDays * DAY + DAY).toISOString(),
                rulesPrimary: `Resolves Yes if the outcome for ${strike} is confirmed by the official source. Sample text in demo mode.`,
                rulesSecondary: null,
                collectedAt,
                rawSourceUpdatedAt: collectedAt,
            });
        });
    }

    const top = [...markets].sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0)).slice(0, 8);
    for (const market of top) {
        let close = ((market.impliedProbability ?? 50) / 100) * 1;
        for (let day = 29; day >= 0; day -= 1) {
            const time = Math.floor((now - day * DAY) / 1000);
            close = Math.min(0.97, Math.max(0.02, close + (random() - 0.5) * 0.035));
            const bidClose = round(Math.max(0.01, close - 0.01), 4);
            const askClose = round(Math.min(0.99, close + 0.01), 4);
            candles.push({
                rowType: 'candle',
                source: 'demo',
                marketTicker: market.marketTicker,
                seriesTicker: market.seriesTicker,
                periodMinutes: 1440,
                endPeriodTs: time + 86400,
                time,
                price: {
                    open: round(close - 0.005, 4),
                    high: round(close + 0.02, 4),
                    low: round(close - 0.02, 4),
                    close: round(close, 4),
                    mean: round(close, 4),
                },
                yesBid: { open: bidClose, high: askClose, low: bidClose, close: bidClose },
                yesAsk: { open: askClose, high: askClose, low: bidClose, close: askClose },
                volume: Math.round((market.volume24h ?? 1000) * (0.4 + random())),
                openInterest: market.openInterest,
                collectedAt: market.collectedAt,
            });
        }
    }

    const tradeMarkets = [...markets].sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0)).slice(0, 14);
    for (let index = 0; index < 320; index += 1) {
        const market = tradeMarkets[Math.floor(random() * tradeMarkets.length)];
        const large = random() > 0.94;
        const count = Math.round(large ? 1500 + random() * 9000 : 5 + random() * 380);
        const yesPrice = round(
            Math.min(0.99, Math.max(0.01, (market.impliedProbability ?? 50) / 100 + (random() - 0.5) * 0.06)),
            4,
        );
        trades.push({
            rowType: 'trade',
            source: 'demo',
            tradeId: `demo-trade-${index}`,
            marketTicker: market.marketTicker,
            createdAt: new Date(now - Math.round(random() * 3 * DAY)).toISOString(),
            yesPrice,
            noPrice: round(1 - yesPrice, 4),
            count,
            takerSide: random() > 0.5 ? 'yes' : 'no',
            takerBookSide: random() > 0.5 ? 'bid' : 'ask',
            takerOutcomeSide: random() > 0.5 ? 'yes' : 'no',
            isBlockTrade: large && random() > 0.6,
            collectedAt: market.collectedAt,
        });
    }
    trades.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));

    const notes: NoteRow[] = [
        {
            rowType: 'note',
            note: 'Demo mode is on: these rows are generated sample data, not Kalshi prices.',
            hint: 'Set APIFY_TOKEN and APIFY_ACTOR_ID, then import a run from the Runs page to switch to live data.',
            source: 'demo',
        },
    ];

    const snapshot: Snapshot = {
        provenance: {
            mode: 'demo',
            demoReason: 'APIFY_TOKEN or APIFY_ACTOR_ID is missing, so the dashboard serves generated sample rows.',
            actorId: null,
            actorName: 'kalshi-market-intelligence (demo)',
            runId: null,
            datasetId: null,
            runStartedAt: null,
            runFinishedAt: null,
            runStatus: null,
            collectedAt: new Date(now).toISOString(),
            importedAt: new Date(now).toISOString(),
            itemCount: markets.length + trades.length + candles.length,
            fromActor: false,
        },
        counts: { markets: 0, trades: 0, candles: 0, snapshots: 0, notes: 0, errors: 0, events: 0, categories: 0 },
        markets,
        trades,
        candles,
        notes,
        errors: [],
        warnings: ['Sample data. Every number on screen is generated for interface review.'],
    };
    snapshot.counts = countSnapshot(snapshot);
    return snapshot;
}
