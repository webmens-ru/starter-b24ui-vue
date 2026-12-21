import { describe, expect, it } from 'vitest'

import { resolveDrawingComponent } from './drawingRegistry'

describe('resolveDrawingComponent', () => {
  it('возвращает отдельный компонент для типа 2', () => {
    expect(resolveDrawingComponent('2')).not.toBeNull()
  })

  it('возвращает отдельный компонент для типа 1', () => {
    expect(resolveDrawingComponent('1')).not.toBeNull()
  })

  it('возвращает отдельный компонент для типа 3', () => {
    expect(resolveDrawingComponent('3')).not.toBeNull()
  })

  it.each(['10', '11', '12'])('не подставляет чертёж для недоступного типа %s', modelId => {
    expect(resolveDrawingComponent(modelId)).toBeNull()
  })
})
