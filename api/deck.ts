import { handleDeck } from '../server/deck/api.js';

// Vercel Node.js function for every deck game (Web-standard handlers).
export async function GET(request: Request): Promise<Response> {
  return handleDeck(request);
}

export async function POST(request: Request): Promise<Response> {
  return handleDeck(request);
}
