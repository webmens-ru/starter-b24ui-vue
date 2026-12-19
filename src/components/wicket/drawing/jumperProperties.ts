import { isJumperPlacement, parsePostsSelection, type JumperPlacement } from '../../../app/api/jumperProperties'

export function isUnselectedJumperPlacement(placement: unknown): boolean {
  return placement == null || placement === ''
}

/** For preview only, an unselected position draws without a jumper. */
export function parseDrawingJumperProperties(source: {
  hasStolby?: unknown
  jumperPlacement?: unknown
  jumperPlacementProblem?: unknown
  postsPresenceProblem?: unknown
}): { hasPosts: boolean; placement: JumperPlacement } {
  const posts = parsePostsSelection(source.hasStolby, source.postsPresenceProblem)
  if (posts.hasStolby === null) throw new Error(posts.postsPresenceProblem!.message)
  const placement = isUnselectedJumperPlacement(source.jumperPlacement) ? 'none' : source.jumperPlacement
  if (!isJumperPlacement(placement) || source.jumperPlacementProblem != null) {
    throw new Error('Не настроены свойства выбранной перемычки.')
  }
  return { hasPosts: posts.hasStolby === 1, placement }
}
