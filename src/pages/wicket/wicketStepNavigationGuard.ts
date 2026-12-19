export interface WicketStepNavigationGuard {
  isCoverStripDraftValid?: () => boolean | undefined
  confirmForCalculation?: () => boolean | Promise<boolean>
  canRecoverLouverLayout?: () => boolean
  validateBeforeLeave?: (direction?: 'back' | 'forward') => boolean | Promise<boolean>
}
