<template>
  <!-- An error the user should notice now; announced by screen readers. -->
  <p
    class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
    role="alert"
  >
    <slot />
  </p>
</template>
