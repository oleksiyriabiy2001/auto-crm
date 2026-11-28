import type { RouteRecordRaw } from 'vue-router'

import ForgotPasswordView from './ForgotPasswordView.vue'
import LoginView from './LoginView.vue'
import SetPasswordView from './SetPasswordView.vue'
import { i18n } from '@/i18n'

export const authRoutes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: LoginView,
    meta: { public: true, guestOnly: true, title: () => i18n.global.t('auth.login.title') },
  },
  {
    path: '/forgot-password',
    name: 'forgot-password',
    component: ForgotPasswordView,
    meta: { public: true, guestOnly: true, title: () => i18n.global.t('auth.forgot.title') },
  },
  {
    // Opened from the password reset email. Public so an expired link can
    // explain itself instead of bouncing to the login screen.
    path: '/set-password',
    name: 'set-password',
    component: SetPasswordView,
    meta: { public: true, title: () => i18n.global.t('auth.setPassword.title') },
  },
]
