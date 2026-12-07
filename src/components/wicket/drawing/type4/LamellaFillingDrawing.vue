<script setup lang="ts">
import { computed } from 'vue'
import MaterialFillingDrawing from '../fillings/MaterialFillingDrawing.vue'
import type { FillingVisualProps } from '../fillings/fillingDrawingTypes'
import { buildLamellae } from './type4Geometry'
const props = defineProps<FillingVisualProps & { lamellaWidth: unknown; profileFace?: 'concave' | 'convex'; reliefAlongMode?: 'stretch' | 'repeat'; reliefAcrossMode?: 'stretch' | 'repeat' }>()
const lamellae = computed(() => buildLamellae(props.area, props.lamellaWidth, props.direction))
</script>
<template>
  <g data-testid="type4-lamella-filling" :data-profile-face="profileFace">
    <defs v-if="profileFace">
      <linearGradient :id="`${idPrefix}-profile`" :x2="direction === 'horizontal' ? '0%' : '100%'" :y2="direction === 'horizontal' ? '100%' : '0%'">
        <stop offset="0%" stop-color="#000" :stop-opacity="profileFace === 'concave' ? 0.02 : 0.18" />
        <stop offset="50%" :stop-color="profileFace === 'concave' ? '#000' : '#fff'" :stop-opacity="profileFace === 'concave' ? 0.22 : 0.20" />
        <stop offset="100%" stop-color="#000" :stop-opacity="profileFace === 'concave' ? 0.02 : 0.18" />
      </linearGradient>
    </defs>
    <MaterialFillingDrawing v-bind="props" />
    <rect v-for="(part, index) in lamellae" :key="index" data-testid="type4-lamella" v-bind="part" :fill="profileFace ? `url(#${idPrefix}-profile)` : 'none'" stroke="#30343a" stroke-width="0.7" />
  </g>
</template>
