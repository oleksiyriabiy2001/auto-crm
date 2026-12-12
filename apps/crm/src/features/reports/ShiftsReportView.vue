<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { ArrowLeft, ChevronLeft, ChevronRight } from '@lucide/vue'
import { shiftReport } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import ShiftReportCard from './components/ShiftReportCard.vue'
import { addDays } from './days'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { formatDay, formatTime, SHOP_TIME_ZONE } from '@/shared/utils/format'
import { serviceErrorMessage } from '@/shared/utils/labels'
import { shiftService } from '@/shared/services/shift.service'
import { useSessionStore } from '@/shared/stores/session.store'

// Part A of cash registers and shifts (admins; the route checks the role):
// each register's shift on one day, computed on this device from its
// receipts. Sellers never see the cash figures.
const { t } = useI18n()
const session = useSessionStore()

const today = shiftService.today()
const day = ref(today)
const hasDay = computed(() => day.value !== '')
const data = useLiveQuery(() => shiftService.day(hasDay.value ? day.value : today), [day])

const step = (days: number) => {
  day.value = addDays(hasDay.value ? day.value : today, days)
}

const sellers = computed(() => new Map((session.shop?.members ?? []).map((member) => [member.userId, member.displayName])))
const sellerName = (id: Id): string => sellers.value.get(id) ?? t('reports.shifts.unknownSeller')
const productName = (id: Id): string => data.data.value?.productNames.get(id) ?? t('reports.shifts.unknownProduct')

const cards = computed(() => {
  const value = data.data.value
  if (!value) return []
  return value.shifts.map(({ shift, registerName }) => {
    const report = shiftReport(shift, value.receipts, value.lines, value.today, SHOP_TIME_ZONE)
    const late = new Set(report.lateReceiptIds)
    const lateTimes = value.receipts.filter((receipt) => late.has(receipt.id)).map((receipt) => formatTime(receipt.occurredAt)).sort()
    return { shift, registerName: registerName || t('reports.shifts.deletedRegister'), report, lateTimes }
  })
})

const countError = ref<string | null>(null)
const count = async (shiftId: Id, amount: number) => {
  countError.value = null
  try {
    await shiftService.closeShift(shiftId, amount)
  } catch (e) {
    countError.value = serviceErrorMessage(e)
  }
}

const loadError = computed(() => (data.error.value ? serviceErrorMessage(data.error.value) : null))
</script>

<template>
  <section class="space-y-4">
    <AppButton
      variant="link"
      class="text-sm"
      :to="{ name: 'reports' }"
    >
      <ArrowLeft :size="16" />
      {{ t('reports.daily.back') }}
    </AppButton>
    <h1 class="text-2xl font-bold tracking-tight">
      {{ t('reports.shifts.title') }}
      <span
        v-if="hasDay"
        class="font-normal text-ink-muted"
      >{{ formatDay(day) }}</span>
    </h1>

    <div class="flex flex-wrap items-end gap-3">
      <div>
        <label
          for="shifts-day"
          class="mb-1 block text-sm font-medium"
        >{{ t('reports.daily.day') }}</label>
        <div class="flex items-center gap-1">
          <AppButton
            variant="secondary"
            size="icon"
            :aria-label="t('reports.daily.previous')"
            @click="step(-1)"
          >
            <ChevronLeft />
          </AppButton>
          <AppInput
            id="shifts-day"
            v-model="day"
            type="date"
            :max="today"
          />
          <AppButton
            variant="secondary"
            size="icon"
            :aria-label="t('reports.daily.next')"
            :disabled="hasDay && day >= today"
            @click="step(1)"
          >
            <ChevronRight />
          </AppButton>
        </div>
      </div>
      <AppButton
        v-if="day !== today"
        variant="link"
        class="mb-2.5"
        @click="day = today"
      >
        {{ t('reports.daily.today') }}
      </AppButton>
    </div>

    <ErrorAlert v-if="loadError">
      {{ loadError }}
    </ErrorAlert>
    <ErrorAlert v-if="countError">
      {{ countError }}
    </ErrorAlert>
    <p
      v-if="data.data.value && cards.length === 0"
      class="rounded-lg bg-surface p-6 text-center text-ink-subtle ring-1 ring-line"
    >
      {{ t('reports.shifts.none') }}
    </p>
    <ShiftReportCard
      v-for="card in cards"
      :key="card.shift.id"
      :shift="card.shift"
      :register-name="card.registerName"
      :report="card.report"
      :product-name="productName"
      :seller-name="sellerName"
      :late-times="card.lateTimes"
      @count="(amount) => count(card.shift.id, amount)"
    />
  </section>
</template>
