<script setup lang="ts">
import { PaymentMethodSchema } from '@auto-crm/core'
import { useI18n } from 'vue-i18n'

import { useReceiptSlip } from '@/shared/composables/useReceiptPrint'
import { formatDateTime, formatMoney, formatQuantity } from '@/shared/utils/format'
import { paymentMethodLabel, unitLabel } from '@/shared/utils/labels'
import { useSessionStore } from '@/shared/stores/session.store'

// The slip handed to a customer (SHF-7), for an 80 mm receipt printer: the
// shop, the register, seller and time, the lines, the money and how it was
// paid or given back. Not fiscal, and it says so. Shown only on paper while
// useReceiptPrint prints it; mounted once in App.vue.
const { t } = useI18n()
const session = useSessionStore()
const slip = useReceiptSlip()

const money = (minor: number): string => formatMoney(minor, 'UAH')

const view = computed(() => {
  const value = slip.value
  if (!value) return null
  const seller = session.shop?.members.find((member) => member.userId === value.sellerId)?.displayName ?? ''
  const amounts = { cash: value.payments.cashMinor, card: value.payments.cardMinor, transfer: value.payments.transferMinor }
  return {
    ...value,
    shopName: value.shop?.displayName ?? session.shop?.tenant.name ?? '',
    title: value.kind === 'receipt' ? t('slip.receipt') : t('slip.refund'),
    seller,
    at: formatDateTime(value.occurredAt),
    items: value.lines.map((line, index) => ({
      key: `${line.productId}-${String(index)}`,
      name: line.name ?? t('slip.unknownProduct'),
      quantity: line.unit === null ? formatQuantity(line.quantity) : `${formatQuantity(line.quantity)} ${unitLabel(line.unit)}`,
      price: line.unitPriceMinor === null ? null : money(line.unitPriceMinor),
      total: line.totalMinor === null ? '—' : money(line.totalMinor),
    })),
    payments: PaymentMethodSchema.options
      .filter((method) => amounts[method] > 0)
      .map((method) => ({ method, label: paymentMethodLabel(method), amount: money(amounts[method]) })),
  }
})
</script>

<template>
  <div
    v-if="view"
    class="
      mx-auto hidden w-[72mm] bg-surface py-[3mm] text-[12px]/snug text-ink
      receipt-print:block
    "
  >
    <div class="text-center">
      <p class="text-[14px] font-bold">
        {{ view.shopName }}
      </p>
      <p v-if="view.shop?.legalName">
        {{ view.shop.legalName }}
      </p>
      <p v-if="view.shop?.address">
        {{ view.shop.address }}
      </p>
      <p v-if="view.shop?.phone">
        {{ view.shop.phone }}
      </p>
      <p v-if="view.shop?.taxId">
        {{ t('slip.taxId', { taxId: view.shop.taxId }) }}
      </p>
    </div>

    <div class="my-[2mm] border-t border-dashed border-ink" />
    <p class="font-bold">
      {{ view.title }}
    </p>
    <p v-if="view.registerName">
      {{ t('slip.register', { register: view.registerName }) }}
    </p>
    <p v-if="view.seller">
      {{ t('slip.seller', { seller: view.seller }) }}
    </p>
    <p>{{ view.at }}</p>

    <div class="my-[2mm] border-t border-dashed border-ink" />
    <div
      v-for="item in view.items"
      :key="item.key"
      class="mb-[1mm]"
    >
      <p class="wrap-anywhere">
        {{ item.name }}
      </p>
      <p class="flex justify-between gap-[2mm]">
        <span>{{ item.price === null ? item.quantity : t('slip.quantityAtPrice', { quantity: item.quantity, price: item.price }) }}</span>
        <span class="whitespace-nowrap">{{ item.total }}</span>
      </p>
    </div>

    <div class="my-[2mm] border-t border-dashed border-ink" />
    <template v-if="view.kind === 'receipt'">
      <p
        v-if="view.discountMinor > 0"
        class="flex justify-between"
      >
        <span>{{ t('slip.subtotal') }}</span>
        <span>{{ money(view.subtotalMinor) }}</span>
      </p>
      <p
        v-if="view.discountMinor > 0"
        class="flex justify-between"
      >
        <span>{{ t('slip.discount') }}</span>
        <span>−{{ money(view.discountMinor) }}</span>
      </p>
      <p class="flex justify-between text-[14px] font-bold">
        <span>{{ t('slip.due') }}</span>
        <span>{{ money(view.dueMinor) }}</span>
      </p>
    </template>
    <p
      v-else
      class="flex justify-between text-[14px] font-bold"
    >
      <span>{{ t('slip.givenBack') }}</span>
      <span>{{ money(view.dueMinor) }}</span>
    </p>
    <p
      v-for="payment in view.payments"
      :key="payment.method"
      class="flex justify-between"
    >
      <span>{{ payment.label }}</span>
      <span>{{ payment.amount }}</span>
    </p>

    <div class="my-[2mm] border-t border-dashed border-ink" />
    <p class="text-center">
      {{ t('slip.notFiscal') }}
    </p>
  </div>
</template>
