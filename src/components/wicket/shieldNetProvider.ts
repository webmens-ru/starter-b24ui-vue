export type ShieldNetProvider = 'executor' | 'customExecutor' | 'customer' | ''

export function restoreShieldNetProvider(value: unknown): ShieldNetProvider {
  return value === '' || value === 'customer' || value === 'customExecutor' || value === 'executor' ? value : 'executor'
}
