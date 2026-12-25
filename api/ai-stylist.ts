import { handleAiStylist, type NodeApiRequest, type NodeApiResponse } from './_aptumApi.js';

export default async function handler(req: NodeApiRequest, res: NodeApiResponse) {
  await handleAiStylist(req, res);
}
