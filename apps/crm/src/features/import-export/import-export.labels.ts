import type { ImportField, ImportProblem, ProductUpdate } from './import-plan'
import { i18n } from '@/i18n'

const { t } = i18n.global

// The product field a column is imported into.
export const importFieldLabel = (field: ImportField): string => {
  switch (field) {
    case 'name':
      return t('importExport.fields.name')
    case 'sku':
      return t('importExport.fields.sku')
    case 'barcodes':
      return t('importExport.fields.barcodes')
    case 'category':
      return t('importExport.fields.category')
    case 'unit':
      return t('importExport.fields.unit')
    case 'costPrice':
      return t('importExport.fields.costPrice')
    case 'salePrice':
      return t('importExport.fields.salePrice')
    case 'minStock':
      return t('importExport.fields.minStock')
    case 'locationNote':
      return t('importExport.fields.locationNote')
    case 'description':
      return t('importExport.fields.description')
    case 'quantity':
      return t('importExport.fields.quantity')
  }
}

// A changed field in the preview.
export const changeLabel = (field: keyof ProductUpdate): string => {
  switch (field) {
    case 'name':
      return t('importExport.fields.name')
    case 'sku':
      return t('importExport.fields.sku')
    case 'description':
      return t('importExport.fields.description')
    case 'category':
      return t('importExport.fields.category')
    case 'unit':
      return t('importExport.fields.unit')
    case 'costPriceMinor':
      return t('importExport.fields.costPrice')
    case 'salePriceMinor':
      return t('importExport.fields.salePrice')
    case 'minStock':
      return t('importExport.fields.minStock')
    case 'locationNote':
      return t('importExport.fields.locationNote')
  }
}

// Why a row will not be imported.
export const problemLabel = (problem: ImportProblem): string => {
  switch (problem) {
    case 'nameMissing':
      return t('importExport.problems.nameMissing')
    case 'badBarcode':
      return t('importExport.problems.badBarcode')
    case 'badUnit':
      return t('importExport.problems.badUnit')
    case 'badCost':
      return t('importExport.problems.badCost')
    case 'badPrice':
      return t('importExport.problems.badPrice')
    case 'badMinStock':
      return t('importExport.problems.badMinStock')
    case 'badQuantity':
      return t('importExport.problems.badQuantity')
    case 'skuOfDeleted':
      return t('importExport.problems.skuOfDeleted')
    case 'skuTaken':
      return t('importExport.problems.skuTaken')
    case 'barcodeTaken':
      return t('importExport.problems.barcodeTaken')
    case 'duplicateSku':
      return t('importExport.problems.duplicateSku')
    case 'duplicateBarcode':
      return t('importExport.problems.duplicateBarcode')
  }
}
