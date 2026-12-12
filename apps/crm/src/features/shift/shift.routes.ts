import type { RouteRecordRaw } from 'vue-router'

import ShiftView from './ShiftView.vue'
import { i18n } from '@/i18n'

export const shiftRoutes: RouteRecordRaw[] = [
  {
    path: '/shift',
    name: 'shift',
    component: ShiftView,
    meta: { capability: 'workShifts', title: () => i18n.global.t('shift.title') },
  },
]
