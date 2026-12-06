<script setup lang="ts">
import type { Id } from '@auto-crm/core'
import { BarcodeTextSchema, ProductUnitSchema, symbologyOf } from '@auto-crm/core'
import { computed, nextTick, onMounted, reactive, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import type { ProductForm } from './products.schema'
import { invalidFields, ProductFormSchema } from './products.schema'
import AppButton from '@/shared/components/AppButton.vue'
import AppInput from '@/shared/components/AppInput.vue'
import AppSelect from '@/shared/components/AppSelect.vue'
import AppTextarea from '@/shared/components/AppTextarea.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import { useCan } from '@/shared/composables/useCan'
import { useLiveQuery } from '@/shared/composables/useLiveQuery'
import { serviceErrorMessage, unitLabel } from '@/shared/labels'
import { toMoneyText, toQuantityText } from '@/shared/number-text'
import { categoryService } from '@/shared/services/category.service'
import { productService } from '@/shared/services/product.service'

// INV-3 (create, all roles) and INV-4 (edit, admins; the route checks it).
// Barcodes are added on create; afterwards they are managed on the product page.
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const can = useCan()

const editingId = computed<Id | null>(() => (route.name === 'product-edit' ? String(route.params.id) : null))
const showCost = computed(() => can('viewReports'))
const categories = useLiveQuery(() => categoryService.list())
const options = computed(() => (categories.data.value ?? []).map((category) => ({ id: category.id, label: category.path.join(' / ') })))

const form = reactive<ProductForm>({
  name: '',
  sku: '',
  description: '',
  categoryId: null,
  unit: 'pcs',
  costPrice: '',
  salePrice: '',
  minStock: '',
  locationNote: '',
})
// Only on create: afterwards barcodes are managed on the product page. A new
// product from an unknown scan (SCN-4) starts with that barcode.
const barcodes = reactive<string[]>([typeof route.query.barcode === 'string' ? route.query.barcode : ''])

const loading = shallowRef(false)
const notFound = shallowRef(false)
const loadError = shallowRef<string | null>(null)
// The fields that failed validation, replaced on every submit.
const invalid = shallowRef<Partial<Record<string, true>>>({})
const error = shallowRef<string | null>(null)
const submitting = shallowRef(false)
const formEl = useTemplateRef<HTMLFormElement>('form')

const title = computed(() => (editingId.value ? t('products.form.editTitle') : t('products.form.createTitle')))
const submitLabel = computed(() => (editingId.value ? t('products.form.save') : t('products.form.create')))
const backTo = computed(() => (editingId.value ? { name: 'product', params: { id: editingId.value } } : { name: 'products' }))
const errors = computed(() => ({
  name: invalid.value.name ? t('products.validation.nameRequired') : null,
  minStock: invalid.value.minStock ? t('products.validation.quantity') : null,
  salePrice: invalid.value.salePrice ? t('products.validation.money') : null,
  costPrice: invalid.value.costPrice ? t('products.validation.money') : null,
}))

// The form is filled once, not live, so a sync never overwrites what the
// user is typing.
onMounted(async () => {
  if (editingId.value === null) return
  loading.value = true
  try {
    const detail = await productService.get(editingId.value)
    if (!detail) {
      notFound.value = true
      return
    }
    const { product } = detail
    Object.assign(form, {
      name: product.name,
      sku: product.sku ?? '',
      description: product.description ?? '',
      categoryId: product.categoryId,
      unit: product.unit,
      costPrice: toMoneyText(product.costPriceMinor),
      salePrice: toMoneyText(product.salePriceMinor),
      minStock: toQuantityText(product.minStock),
      locationNote: product.locationNote ?? '',
    } satisfies ProductForm)
  } catch (e) {
    loadError.value = serviceErrorMessage(e)
  } finally {
    loading.value = false
  }
})

const submit = async () => {
  error.value = null
  const parsed = ProductFormSchema.safeParse(form)
  invalid.value = parsed.success ? {} : invalidFields(parsed.error)
  if (!parsed.success) {
    // The field's label holds the error, so a screen reader reads both.
    await nextTick()
    formEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }

  submitting.value = true
  try {
    let id = editingId.value
    if (id === null) {
      const codes = barcodes.flatMap((code) => {
        const parsed = BarcodeTextSchema.safeParse(code)
        return parsed.success ? [{ barcode: parsed.data, symbology: symbologyOf(parsed.data) }] : []
      })
      id = await productService.create({ ...parsed.data, currency: 'UAH', isActive: true, barcodes: codes })
    } else {
      await productService.update(id, parsed.data)
    }
    await router.replace({ name: 'product', params: { id } })
  } catch (e) {
    error.value = serviceErrorMessage(e)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="max-w-2xl space-y-4">
    <AppButton
      variant="link"
      class="text-sm"
      :to="backTo"
    >
      {{ t('products.form.back') }}
    </AppButton>
    <h1 class="text-2xl font-semibold">
      {{ title }}
    </h1>

    <ErrorAlert v-if="notFound">
      {{ t('errors.service.notFound') }}
    </ErrorAlert>
    <ErrorAlert v-else-if="loadError">
      {{ loadError }}
    </ErrorAlert>
    <p
      v-else-if="loading"
      class="text-gray-500"
    >
      {{ t('products.list.loading') }}
    </p>

    <form
      v-else
      ref="form"
      class="space-y-4 rounded-xl bg-white p-4 ring-1 ring-gray-200"
      novalidate
      @submit.prevent="submit"
    >
      <FormField
        :label="t('products.fields.name')"
        :error="errors.name"
      >
        <AppInput
          v-model="form.name"
          class="w-full"
          :invalid="invalid.name"
        />
      </FormField>

      <div
        class="
          grid gap-4
          sm:grid-cols-2
        "
      >
        <FormField :label="t('products.fields.sku')">
          <AppInput
            v-model="form.sku"
            class="w-full"
          />
        </FormField>
        <FormField :label="t('products.fields.category')">
          <AppSelect
            v-model="form.categoryId"
            class="w-full"
          >
            <option :value="null">
              {{ t('products.fields.noCategory') }}
            </option>
            <option
              v-for="option in options"
              :key="option.id"
              :value="option.id"
            >
              {{ option.label }}
            </option>
          </AppSelect>
        </FormField>
        <FormField :label="t('products.fields.unit')">
          <AppSelect
            v-model="form.unit"
            class="w-full"
          >
            <option
              v-for="option in ProductUnitSchema.options"
              :key="option"
              :value="option"
            >
              {{ unitLabel(option) }}
            </option>
          </AppSelect>
        </FormField>
        <FormField
          :label="t('products.fields.minStock')"
          :error="errors.minStock"
        >
          <AppInput
            v-model="form.minStock"
            inputmode="decimal"
            class="w-full"
            :invalid="invalid.minStock"
          />
        </FormField>
        <FormField
          :label="t('products.fields.salePrice')"
          :error="errors.salePrice"
        >
          <AppInput
            v-model="form.salePrice"
            inputmode="decimal"
            class="w-full"
            :invalid="invalid.salePrice"
          />
        </FormField>
        <FormField
          v-if="showCost"
          :label="t('products.fields.costPrice')"
          :error="errors.costPrice"
        >
          <AppInput
            v-model="form.costPrice"
            inputmode="decimal"
            class="w-full"
            :invalid="invalid.costPrice"
          />
        </FormField>
      </div>

      <FormField :label="t('products.fields.locationNote')">
        <AppInput
          v-model="form.locationNote"
          class="w-full"
        />
      </FormField>
      <FormField :label="t('products.fields.description')">
        <AppTextarea
          v-model="form.description"
          rows="3"
          class="w-full"
        />
      </FormField>

      <fieldset
        v-if="!editingId"
        class="space-y-2"
      >
        <legend class="mb-1 text-sm font-medium">
          {{ t('products.fields.barcodes') }}
        </legend>
        <AppInput
          v-for="(_, index) in barcodes"
          :key="index"
          v-model="barcodes[index]!"
          inputmode="numeric"
          class="w-full"
          :aria-label="t('products.fields.barcode')"
        />
        <AppButton
          variant="link"
          class="text-sm"
          @click="barcodes.push('')"
        >
          + {{ t('products.form.addBarcode') }}
        </AppButton>
      </fieldset>

      <ErrorAlert v-if="error">
        {{ error }}
      </ErrorAlert>

      <AppButton
        type="submit"
        :disabled="submitting"
      >
        {{ submitLabel }}
      </AppButton>
    </form>
  </section>
</template>
