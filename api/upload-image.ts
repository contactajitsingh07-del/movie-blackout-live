import { handleUpload } from '../server/upload-handler.js';

// Vercel Node.js function (Web-standard handler).
export async function POST(request: Request): Promise<Response> {
  return handleUpload(request);
}
