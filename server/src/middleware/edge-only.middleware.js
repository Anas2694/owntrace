import AppError from '../utils/app-error.js'
import { isInnerCall } from '../services/trace-caller.service.js'
import { isEdgeProof } from '../services/edge-proof.service.js'

const runsOnLambda = () => Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME)

export default async function edgeOnly(request, _response, next) {
  if (!runsOnLambda() || request.path === '/api/health/ready' || isInnerCall(request)) return next()
  if (await isEdgeProof(request.get('x-edge-proof'), process.env.ORIGIN_PRIVATE, process.env.EDGE_PUBLIC)) return next()
  return next(new AppError('Use the OwnTrace website address.', 403, 'EDGE_REQUIRED'))
}
