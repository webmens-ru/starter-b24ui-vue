export interface WicketStepNavigationGuard {
  canRecoverLouverLayout?: () => boolean
  validateBeforeLeave?: (direction?: 'back' | 'forward') => boolean | Promise<boolean>
}
