<script setup lang="ts">
import { type Component } from 'vue'
import WicketWizardPage from './WicketWizardPage.vue'
/** Шаги page2–page2_yard: только сценарий типа 1 (не общие для всех калиток). */
import FillSide from '../../components/wicket/type1/FillSide.vue'
import SidingFacade from '../../components/wicket/type1/SidingFacade.vue'
import SidingYard from '../../components/wicket/type1/SidingYard.vue'
import ProfnastilFacade from '../../components/wicket/type1/ProfnastilFacade.vue'
import ProfnastilYard from '../../components/wicket/type1/ProfnastilYard.vue'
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
import { type1Route } from './type1Route'

const stepComponents: Record<string, Component> = {
  page2: FillSide,
  page2_facade_siding: SidingFacade,
  page2_facade_profnastil: ProfnastilFacade,
  page2_yard_siding: SidingYard,
  page2_yard_profnastil: ProfnastilYard,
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
    :route="type1Route"
  />
</template>
