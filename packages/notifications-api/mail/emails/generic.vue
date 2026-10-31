<template>
  <NxLayout :preheader="placeholder('title')">
    <NxTypography variant="headline-small">{{ placeholder('title') }}</NxTypography>
    <NxTypography>{{ placeholder('body') }}</NxTypography>
    <NxSeparator />
    <NxTypography variant="caption">
      {{ t('generic.footer', { brand: brand.name }) }}
      <NxLink :href="placeholder('unsubscribeUrl')">{{ t('generic.unsubscribe') }}</NxLink>
    </NxTypography>
  </NxLayout>
</template>
