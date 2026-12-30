import {
  handleCheckItemLink,
  type LinkApiRequest,
  type LinkApiResponse,
} from './_checkItemLink.js';

export default async function handler(req: LinkApiRequest, res: LinkApiResponse) {
  await handleCheckItemLink(req, res);
}
