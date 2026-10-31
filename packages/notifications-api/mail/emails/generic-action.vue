<template>
  <NxLayout :preheader="placeholder('title')">
    <NxTypography variant="headline-small">{{ placeholder('title') }}</NxTypography>
    <NxTypography>{{ placeholder('body') }}</NxTypography>
    <NxButton :href="placeholder('link')">{{ placeholder('actionLabel') }}</NxButton>
    <Spacer height="24px" />
    <NxTypography variant="body-small">
      {{ t('generic-action.link-fallback') }}
      <NxLink :href="placeholder('link')">{{ placeholder('link') }}</NxLink>
    </NxTypography>
    <NxSeparator />
    <NxTypography variant="caption">
      {{ t('generic.footer', { brand: brand.name }) }}
      <NxLink :href="placeholder('unsubscribeUrl')">{{ t('generic.unsubscribe') }}</NxLink>
    </NxTypography>
  </NxLayout>
</template>
