type WicketPriceContext = {
  orderId: number | null
  productRowId: number | null
  modelId: string | number
}

const guards = new Map<string, () => boolean>()
const contextKey = ({ orderId, productRowId, modelId }: WicketPriceContext) => JSON.stringify([orderId, productRowId, String(modelId)])

export function registerWicketPriceGuard(context: WicketPriceContext, allowed: () => boolean): () => void {
  const key = contextKey(context)
  guards.set(key, allowed)
  return () => {
    if (guards.get(key) === allowed) guards.delete(key)
  }
}

export function getWicketPriceGuard(context: WicketPriceContext): () => boolean {
  const key = contextKey(context)
  const guard = guards.get(key)
  return guard ? () => guards.get(key) === guard && guard() : () => guards.get(key)?.() ?? true
}
