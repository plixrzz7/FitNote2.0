import {
  handleCheckItemChart,
  type ChartApiRequest,
  type ChartApiResponse,
} from './_checkItemChart.js';

export default async function handler(req: ChartApiRequest, res: ChartApiResponse) {
  await handleCheckItemChart(req, res);
}
