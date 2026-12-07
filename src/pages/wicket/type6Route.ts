import type { WicketSharedNavState } from './wicketNavTypes'
import { defineWicketRoute } from './wicketRoute'
import { shieldSection, fillingSection, openingSection, postsSection, standardTailSections } from './wicketRouteSections'

export const type6Route = defineWicketRoute([
  openingSection(),
  postsSection(),
  shieldSection(),
  fillingSection(
    ['page2', 'page2_facade_zhalyuzi', 'page2_facade_zhalyuzi_layout'],
    from => from === 'page2' ? 'page2_facade_zhalyuzi' : from === 'page2_facade_zhalyuzi' ? 'page2_facade_zhalyuzi_layout' : undefined,
    from => from === 'page2_facade_zhalyuzi_layout' ? 'page2_facade_zhalyuzi' : from === 'page2_facade_zhalyuzi' ? 'page2' : undefined,
    () => 'page2_facade_zhalyuzi_layout',
  ),
  ...standardTailSections(),
])
export type Type6NavState = WicketSharedNavState
export const getNextPage = type6Route.next
export const getPrevPage = type6Route.prev
