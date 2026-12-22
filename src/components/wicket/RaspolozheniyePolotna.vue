<script setup lang="ts">
import { computed } from 'vue'
import { fillingOrientationOptions, isFillingOrientation, type FillingOrientation, type FillingOrientationSelection } from '../../app/fillingOrientations'

const props = defineProps<{ selected: FillingOrientationSelection; saving: boolean; fixed?: boolean }>()
const emit = defineEmits<{ select: [orientation: FillingOrientation] }>()

const IMG_BASE = 'https://test-lk.doorhan-krd.ru/img/wicket/type1'
const options = fillingOrientationOptions().map(option => ({ ...option,
  img: `${IMG_BASE}/${option.value === 'vertical' ? 'w_v_1.1.png' : 'w_g_1.1.png'}`,
}))
const visibleOptions = computed(() => props.fixed ? options.filter(option => option.value === props.selected) : options)
</script>

<template>
  <section>
    <h2 class="text-center text-xl font-semibold mb-3 wicket-field-heading">Расположение полотна</h2>
    <p v-if="!isFillingOrientation(selected)" role="alert">Выберите расположение полотна.</p>
    <!-- Варианты -->
    <div class="polotno-grid">
      <label
        v-for="opt in visibleOptions"
        :key="opt.value"
        class="lock-card"
      >
        <input
          :checked="selected === opt.value"
          :disabled="saving || fixed"
          type="radio"
          name="fillingOrientationCode"
          :value="opt.value"
          class="sr-only"
          @change="emit('select', opt.value)"
        />
        <div class="card-content">
          <img
            :src="opt.img"
            :alt="opt.label"
            class="w-full h-[140px] object-contain mb-2"
          />
          <span class="block text-sm font-semibold text-center">{{ opt.label }}</span>
        </div>
      </label>
    </div>
  </section>
</template>

<style scoped>
.polotno-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
  padding: 4px;
}

.lock-card {
  cursor: pointer;
  border: 2px solid #e5e7eb;
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.lock-card:hover {
  border-color: #93c5fd;
}

.lock-card:has(input[type="radio"]:checked) {
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.15);
}

.card-content {
  padding: 12px;
  background: transparent;
  transition: background 0.15s ease;
}

.lock-card:has(input[type="radio"]:checked) .card-content {
  background: #eff6ff;
}
</style>
