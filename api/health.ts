import { handleHealth, type NodeApiRequest, type NodeApiResponse } from './_aptumApi.js';

export default function handler(req: NodeApiRequest, res: NodeApiResponse) {
  handleHealth(req, res);
}
