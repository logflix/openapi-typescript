<script setup>
import DefaultTheme from "vitepress/theme";

const { Layout } = DefaultTheme;
</script>

<template>
  <Layout>
    <template #layout-top
      ><a
        class="banner"
        href="https://github.com/logflix/openapi-typescript"
      >
        Logflix maintains this fork of OpenAPI TypeScript.
      </a></template
    >
  </Layout>
</template>

<style scoped>
.banner {
  background-color: var(--vp-c-bg);
  border-bottom: 1px solid var(--vp-c-divider);
  color: var(--vp-c-yellow-1);
  display: flex;
  font-size: var(--banner-font-size);
  font-weight: 500;
  gap: var(--banner-gap);
  height: var(--banner-height);
  line-height: 1;
  justify-content: center;
  text-decoration: underline;
  align-items: center;
  min-height: 1rem;
  padding-left: 1.5rem;
  padding-right: 1.5rem;
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  z-index: 100;
}
</style>

<style>
:root {
  --banner-gap: 1.5rem;
  --banner-height: 2.25rem;
  --banner-font-size: 0.875rem;
  --vp-layout-top-height: var(
    --banner-height
  ); /* Vitepress’ variable that allows for banners */
}

@media (width >= 720px) {
  :root {
    --banner-gap: 2rem;
  }
}

@media (width >= 1200px) {
  :root {
    --banner-gap: 2.5rem;
    --banner-height: 2.5rem;
    --banner-font-size: 1rem;
  }
}

/** tighten up nav a scootch */
.Layout {
  --vp-nav-height: 56px;
}
</style>
