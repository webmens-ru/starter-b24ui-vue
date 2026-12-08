<script setup lang="ts">
import { type Component } from 'vue'
import WicketWizardPage from './WicketWizardPage.vue'
/** Шаги page2–page2_yard: только калитка типа 3 (`components/wicket/type3/`, штакетник 2-сторонний). */
import FillSide from '../../components/wicket/type3/T3FillSide.vue'
import FenceFacadeEdge from '../../components/wicket/type3/T3FenceFacadeEdge.vue'
import FenceYardEdge from '../../components/wicket/type3/T3FenceYardEdge.vue'
import FenceFacade from '../../components/wicket/type3/T3FenceFacade.vue'
import FenceFacadeLaying from '../../components/wicket/type3/T3FenceFacadeLaying.vue'
import FenceYardTrim from '../../components/wicket/type3/T3FenceYardTrim.vue'
import FenceYard from '../../components/wicket/type3/T3FenceYard.vue'
import StolbVariantOtkritiya from '../../components/wicket/StolbVariantOtkritiya.vue'
import ShieldType from '../../components/wicket/ShieldType.vue'
import Painting from '../../components/wicket/Painting.vue'
import Priming from '../../components/wicket/Priming.vue'
import RaspolozheniyePolotna from '../../components/wicket/RaspolozheniyePolotna.vue'
import RazmeryProyema from '../../components/wicket/RazmeryProyema.vue'
import IsTherelock from '../../components/wicket/IsTherelock.vue'
import LockType from '../../components/wicket/LockType.vue'
import CoverStrip from '../../components/wicket/CoverStrip.vue'
import Pen from '../../components/wicket/Pen.vue'
import PenConfiguration from '../../components/wicket/PenConfiguration.vue'
import End from '../../components/wicket/End.vue'
import { type3Route } from './type3Route'

const stepComponents: Record<string, Component> = {
  page2: FillSide,
  page2_facade_fence: FenceFacade,
  page2_facade_fence_edge: FenceFacadeEdge,
  page2_yard_fence_edge: FenceYardEdge,
  page2_yard_fence: FenceYard,
  page2_yard_fence_trim: FenceYardTrim,
  page2_facade_fence_laying: FenceFacadeLaying,
  page5: StolbVariantOtkritiya,
  page3: ShieldType,
  page_painting: Painting,
  page_priming: Priming,
  page6: RaspolozheniyePolotna,
  page7: RazmeryProyema,
  page9: IsTherelock,
  page_lock_type: LockType,
  page10: PenConfiguration,
  page_pen_catalog: Pen,
  page_cover_strip: CoverStrip,
  page12: End,
}
</script>

<template>
  <WicketWizardPage
    :step-components="stepComponents"
    :route="type3Route"
  />
</template>
