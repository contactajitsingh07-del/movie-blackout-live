// Platform branding. Override at build time with VITE_BRAND_NAME / VITE_BRAND_TAGLINE.
export const BRAND = {
  name: (import.meta.env.VITE_BRAND_NAME as string | undefined) || 'Upland Game Deck',
  short: (import.meta.env.VITE_BRAND_SHORT as string | undefined) || 'Upland',
  tagline: (import.meta.env.VITE_BRAND_TAGLINE as string | undefined) || 'Virtual games for team lunches and celebrations',
};
