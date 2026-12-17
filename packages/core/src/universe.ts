export type UniverseIndex = 'SP500' | 'NDX100';

export interface UniverseTicker {
  symbol: string;
  sector: string;
  indices: UniverseIndex[];
}

const NDX100_SET = new Set<string>([
  'AAPL', 'ABNB', 'ADBE', 'ADI', 'ADP', 'ADSK', 'AEP', 'AMAT', 'AMD', 'AMGN',
  'AMZN', 'ANSS', 'APP', 'ARM', 'ASML', 'AVGO', 'AXON', 'AZN', 'BIIB', 'BKNG',
  'BKR', 'CCEP', 'CDNS', 'CDW', 'CEG', 'CHTR', 'CMCSA', 'COIN', 'COST', 'CPRT',
  'CRWD', 'CSCO', 'CSGP', 'CSX', 'CTAS', 'CTSH', 'DASH', 'DDOG', 'DXCM', 'EA',
  'EXC', 'FANG', 'FAST', 'FTNT', 'GEHC', 'GFS', 'GILD', 'GOOG', 'GOOGL', 'HON',
  'IDXX', 'INTC', 'INTU', 'ISRG', 'KDP', 'KHC', 'KLAC', 'LIN', 'LRCX', 'LULU',
  'MAR', 'MCHP', 'MDB', 'MDLZ', 'MELI', 'META', 'MNST', 'MRVL', 'MSFT', 'MSTR',
  'MU', 'NFLX', 'NVDA', 'NXPI', 'ODFL', 'ON', 'ORLY', 'PANW', 'PAYX', 'PCAR',
  'PDD', 'PEP', 'PLTR', 'PYPL', 'QCOM', 'REGN', 'ROP', 'ROST', 'SBUX', 'SHOP',
  'SNPS', 'TEAM', 'TMUS', 'TSLA', 'TTD', 'TTWO', 'TXN', 'VRSK', 'VRTX', 'WBD',
  'WDAY', 'XEL', 'ZS',
]);

// Complete S&P 500 + Nasdaq 100 liquid equity universe organized by all 11 GICS sectors (~515 unique equities)
const RAW_BY_SECTOR: Record<string, string[]> = {
  Technology: [
    'AAPL', 'MSFT', 'NVDA', 'AVGO', 'ORCL', 'CRM', 'AMD', 'ADBE', 'CSCO', 'ACN',
    'IBM', 'INTU', 'TXN', 'QCOM', 'AMAT', 'NOW', 'PANW', 'MU', 'ADI', 'LRCX',
    'KLAC', 'SNPS', 'CDNS', 'CRWD', 'PLTR', 'INTC', 'APH', 'MSI', 'NXPI', 'FTNT',
    'ADSK', 'ROP', 'MCHP', 'TEL', 'CTSH', 'IT', 'FICO', 'ANET', 'DELL', 'HPQ',
    'HPE', 'MPWR', 'ON', 'STX', 'WDC', 'NTAP', 'GDDY', 'TYL', 'PTC', 'TDY',
    'KEYS', 'TRMB', 'ZBRA', 'AKAM', 'GEN', 'JNPR', 'FFIV', 'EPAM', 'SWKS', 'QRVO',
    'ENPH', 'FSLR', 'SMCI', 'TER', 'CDW', 'JBL', 'GLW', 'GRMN', 'VRSN', 'DAY',
    'ANSS', 'WDAY', 'DDOG', 'ZS', 'TEAM', 'MDB', 'SHOP', 'ARM', 'ASML', 'MRVL',
    'GFS', 'APP', 'MSTR', 'TTD', 'NET', 'SNOW', 'HUBS', 'OKTA', 'DOCU',
  ],
  Financials: [
    'BRK-B', 'JPM', 'V', 'MA', 'BAC', 'WFC', 'GS', 'MS', 'SPGI', 'AXP',
    'BLK', 'C', 'PGR', 'SCHW', 'BX', 'KKR', 'MMC', 'CB', 'ICE', 'CME',
    'AON', 'PNC', 'USB', 'COF', 'AJG', 'FI', 'MCO', 'PYPL', 'TFC', 'TRV',
    'AFL', 'ALL', 'AIG', 'MET', 'PRU', 'BK', 'AMP', 'MSCI', 'DFS', 'FIS',
    'HIG', 'ACGL', 'WTW', 'NDAQ', 'STT', 'MTB', 'FITB', 'HBAN', 'RF', 'CFG',
    'KEY', 'SYF', 'CINF', 'RJF', 'BRO', 'WRB', 'EG', 'L', 'PFG', 'TROW',
    'NTRS', 'CBOE', 'FDS', 'MKTX', 'IVZ', 'BEN', 'GL', 'AIZ', 'ERIE', 'COIN',
    'HOOD', 'SOFI', 'APO', 'ARES', 'GPN', 'CPAY', 'JKHY', 'BR',
  ],
  'Health Care': [
    'LLY', 'UNH', 'JNJ', 'ABBV', 'MRK', 'TMO', 'ABT', 'DHR', 'PFE', 'AMGN',
    'ISRG', 'SYK', 'BSX', 'VRTX', 'GILD', 'BMY', 'ELV', 'CI', 'MDT', 'REGN',
    'ZTS', 'CVS', 'HCA', 'BDX', 'MCK', 'COR', 'EW', 'A', 'GEHC', 'IDXX',
    'IQV', 'RMD', 'DXCM', 'CNC', 'HUM', 'CAH', 'MTD', 'BIIB', 'STE', 'ZBH',
    'LH', 'DGX', 'WAT', 'HOLX', 'COO', 'BAX', 'ALGN', 'PODD', 'RVTY', 'MOH',
    'SOLV', 'VTRS', 'INCY', 'TECH', 'CRL', 'HSIC', 'DVA', 'UHS', 'MRNA', 'WST',
    'BIO', 'CTLT', 'TFX', 'XRAY', 'AZN', 'NVO',
  ],
  'Consumer Discretionary': [
    'AMZN', 'TSLA', 'HD', 'MCD', 'LOW', 'BKNG', 'TJX', 'NKE', 'SBUX', 'CMG',
    'ORLY', 'MAR', 'GM', 'F', 'AZO', 'HLT', 'ROST', 'DHI', 'LEN', 'RCL',
    'YUM', 'LULU', 'ABNB', 'DASH', 'DECK', 'GRMN', 'EBAY', 'TSCO', 'PHM', 'NVR',
    'DRI', 'ULTA', 'GPC', 'BBY', 'APTV', 'EXPE', 'CCL', 'NCLH', 'LVS', 'WYNN',
    'MGM', 'CZR', 'DPZ', 'LKQ', 'KMX', 'POOL', 'BWA', 'TPR', 'RL', 'HAS',
    'MHK', 'WHR', 'ETSY', 'WYN', 'VFC', 'PVH', 'MELI', 'PDD', 'CAVA', 'WING',
  ],
  'Communication Services': [
    'GOOGL', 'GOOG', 'META', 'NFLX', 'DIS', 'TMUS', 'CMCSA', 'VZ', 'T', 'CHTR',
    'EA', 'TTWO', 'LYV', 'OMC', 'IPG', 'WBD', 'FOXA', 'FOX', 'NWSA', 'NWS',
    'MTCH', 'PARA', 'SPOT', 'RBLX', 'PINS', 'SNAP',
  ],
  Industrials: [
    'GE', 'CAT', 'RTX', 'UBER', 'UNP', 'HON', 'ETN', 'BA', 'DE', 'LMT',
    'ADP', 'UPS', 'TT', 'PH', 'TDG', 'GD', 'CTAS', 'WM', 'ITW', 'NOC',
    'MMM', 'EMR', 'CSX', 'CARR', 'PCAR', 'NSC', 'GWW', 'URI', 'JCI', 'FDX',
    'CMI', 'PAYX', 'RSG', 'ODFL', 'CPRT', 'FAST', 'VRSK', 'AME', 'PWR', 'OTIS',
    'IR', 'GEV', 'AXON', 'ROK', 'XYL', 'DAL', 'UAL', 'LUV', 'AAL', 'EFX',
    'DOV', 'WAB', 'HUBB', 'VLTO', 'SWK', 'SNA', 'NDSN', 'PNR', 'IEX', 'MAS',
    'BLDR', 'J', 'LDOS', 'LHX', 'HII', 'TXT', 'EXPD', 'JBHT', 'CHRW', 'AOS',
    'ALLE', 'GNRC', 'PAYC', 'ROL', 'HWM', 'FTV', 'CPAY',
  ],
  'Consumer Staples': [
    'WMT', 'PG', 'COST', 'KO', 'PEP', 'PM', 'MDLZ', 'MO', 'CL', 'TGT',
    'MNST', 'KMB', 'GIS', 'KR', 'STZ', 'SYY', 'KVUE', 'KDP', 'ADM', 'HSY',
    'KHC', 'EL', 'DG', 'DLTR', 'CHD', 'CLX', 'MKC', 'K', 'TSN', 'CAG',
    'SJM', 'HRL', 'CPB', 'LW', 'BG', 'TAP', 'BF-B', 'WBA', 'CCEP',
  ],
  Energy: [
    'XOM', 'CVX', 'COP', 'EOG', 'SLB', 'MPC', 'PSX', 'WMB', 'VLO', 'OKE',
    'KMI', 'HES', 'OXY', 'BKR', 'FANG', 'TRGP', 'HAL', 'DVN', 'CTRA', 'EQT',
    'MRO', 'APA', 'TPL',
  ],
  Utilities: [
    'NEE', 'SO', 'DUK', 'CEG', 'SRE', 'AEP', 'D', 'VST', 'PEG', 'PCG',
    'EXC', 'XEL', 'ED', 'EIX', 'WEC', 'AWK', 'DTE', 'ETR', 'ES', 'FE',
    'PPL', 'AEE', 'CMS', 'CNP', 'ATO', 'NI', 'LNT', 'EVRG', 'NRG', 'PNW',
    'AES',
  ],
  'Real Estate': [
    'PLD', 'AMT', 'EQIX', 'WELL', 'SPG', 'PSA', 'DLR', 'O', 'CCI', 'CBRE',
    'VICI', 'EXR', 'AVB', 'IRM', 'CSGP', 'SBAC', 'EQR', 'WY', 'INVH', 'ARE',
    'MAA', 'ESS', 'VTR', 'KIM', 'DOC', 'HST', 'UDR', 'CPT', 'REG', 'BXP',
    'FRT',
  ],
  Materials: [
    'LIN', 'SHW', 'APD', 'ECL', 'FCX', 'NEM', 'CTVA', 'DD', 'DOW', 'NUE',
    'VMC', 'MLM', 'PPG', 'IFF', 'BALL', 'AVY', 'IP', 'PKG', 'STLD', 'LYB',
    'CF', 'MOS', 'ALB', 'CE', 'EMN', 'FMC', 'AMCR', 'SW', 'WRK',
  ],
};

function buildUniverse(): UniverseTicker[] {
  const seen = new Set<string>();
  const list: UniverseTicker[] = [];
  for (const [sector, symbols] of Object.entries(RAW_BY_SECTOR)) {
    for (const rawSym of symbols) {
      const symbol = rawSym.trim().toUpperCase();
      if (!symbol || seen.has(symbol)) continue;
      seen.add(symbol);
      const indices: UniverseIndex[] = ['SP500'];
      if (NDX100_SET.has(symbol)) {
        indices.push('NDX100');
      }
      list.push({ symbol, sector, indices });
    }
  }
  return list;
}

export const SP500_NDX100_UNIVERSE: UniverseTicker[] = buildUniverse();

export function getUniverseByType(
  universeType: 'SP500_NDX100' | 'SP500' | 'NDX100' | 'RUSSELL1000' = 'SP500_NDX100'
): UniverseTicker[] {
  if (universeType === 'NDX100') {
    return SP500_NDX100_UNIVERSE.filter((u) => u.indices.includes('NDX100'));
  }
  return SP500_NDX100_UNIVERSE;
}
