<template>
  <img v-if="icon" class="participant-mark" :src="icon" :alt="label" :title="label">
  <span v-else-if="artists.length" class="participant-mark" role="img" :aria-label="label" :title="label">
    {{ artists.map(artist => artist.emoji || artist.name.slice(0, 1)).join('') }}
  </span>
</template>

<script setup>
import { computed } from 'vue'
import { participantIcon } from '../lib/participantIcons.js'

const props = defineProps({ artists: { type: Array, required: true }, darkPoster: Boolean })
const icon = computed(() => participantIcon(props.artists, props.darkPoster))
const label = computed(() => props.artists.map(artist => artist.name).join('、'))
</script>

<style scoped>
.participant-mark {
  display: inline-block;
  width: var(--participant-size, 24px);
  height: var(--participant-size, 24px);
  flex: none;
  object-fit: contain;
  vertical-align: middle;
  line-height: var(--participant-size, 24px);
  text-align: center;
  overflow: hidden;
}
</style>
