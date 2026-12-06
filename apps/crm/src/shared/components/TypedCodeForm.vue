<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'

// A barcode typed by hand, for when there is no scanner or the label is
// damaged. It goes the same way as a scan.
defineProps<{ submitLabel: string }>()
const emit = defineEmits<{ submit: [code: string] }>()

const { t } = useI18n()
const typed = ref('')

const submit = () => {
  emit('submit', typed.value)
  typed.value = ''
}
</script>

<template>
  <form
    class="flex flex-wrap gap-2"
    @submit.prevent="submit"
  >
    <label class="min-w-48 flex-1">
      <span class="sr-only">{{ t('scan.typed') }}</span>
      <AppInput
        v-model="typed"
        inputmode="numeric"
        autocomplete="off"
        :placeholder="t('scan.typed')"
        class="w-full"
      />
    </label>
    <AppButton
      type="submit"
      variant="secondary"
    >
      {{ submitLabel }}
    </AppButton>
  </form>
</template>
