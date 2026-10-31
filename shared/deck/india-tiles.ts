// A tile-grid map of India's states and three union territories. Each region
// is one equal tile placed roughly where it sits geographically — no borders
// are drawn, so nothing here depicts a boundary. Not to scale.

export type Region = 'North' | 'West' | 'Central' | 'East' | 'Northeast' | 'South';
export type StateTile = { code: string; name: string; col: number; row: number; region: Region };

export const INDIA_TILES: StateTile[] = [
  { code: 'JK', name: 'Jammu & Kashmir', col: 2, row: 0, region: 'North' },
  { code: 'LA', name: 'Ladakh', col: 3, row: 0, region: 'North' },
  { code: 'PB', name: 'Punjab', col: 1, row: 1, region: 'North' },
  { code: 'HP', name: 'Himachal Pradesh', col: 2, row: 1, region: 'North' },
  { code: 'UK', name: 'Uttarakhand', col: 3, row: 1, region: 'North' },
  { code: 'AR', name: 'Arunachal Pradesh', col: 8, row: 1, region: 'Northeast' },
  { code: 'RJ', name: 'Rajasthan', col: 0, row: 2, region: 'North' },
  { code: 'HR', name: 'Haryana', col: 1, row: 2, region: 'North' },
  { code: 'DL', name: 'Delhi', col: 2, row: 2, region: 'North' },
  { code: 'UP', name: 'Uttar Pradesh', col: 3, row: 2, region: 'North' },
  { code: 'BR', name: 'Bihar', col: 4, row: 2, region: 'East' },
  { code: 'SK', name: 'Sikkim', col: 5, row: 2, region: 'Northeast' },
  { code: 'AS', name: 'Assam', col: 7, row: 2, region: 'Northeast' },
  { code: 'NL', name: 'Nagaland', col: 8, row: 2, region: 'Northeast' },
  { code: 'GJ', name: 'Gujarat', col: 0, row: 3, region: 'West' },
  { code: 'MP', name: 'Madhya Pradesh', col: 2, row: 3, region: 'Central' },
  { code: 'CG', name: 'Chhattisgarh', col: 3, row: 3, region: 'Central' },
  { code: 'JH', name: 'Jharkhand', col: 4, row: 3, region: 'East' },
  { code: 'WB', name: 'West Bengal', col: 5, row: 3, region: 'East' },
  { code: 'ML', name: 'Meghalaya', col: 7, row: 3, region: 'Northeast' },
  { code: 'MN', name: 'Manipur', col: 8, row: 3, region: 'Northeast' },
  { code: 'MH', name: 'Maharashtra', col: 1, row: 4, region: 'West' },
  { code: 'TG', name: 'Telangana', col: 2, row: 4, region: 'South' },
  { code: 'OD', name: 'Odisha', col: 4, row: 4, region: 'East' },
  { code: 'TR', name: 'Tripura', col: 7, row: 4, region: 'Northeast' },
  { code: 'MZ', name: 'Mizoram', col: 8, row: 4, region: 'Northeast' },
  { code: 'GA', name: 'Goa', col: 1, row: 5, region: 'West' },
  { code: 'KA', name: 'Karnataka', col: 2, row: 5, region: 'South' },
  { code: 'AP', name: 'Andhra Pradesh', col: 3, row: 5, region: 'South' },
  { code: 'KL', name: 'Kerala', col: 1, row: 6, region: 'South' },
  { code: 'TN', name: 'Tamil Nadu', col: 2, row: 6, region: 'South' },
];

export const TILE_BY_CODE = new Map(INDIA_TILES.map((t) => [t.code, t]));
export const GRID_COLS = 9;
export const GRID_ROWS = 7;
