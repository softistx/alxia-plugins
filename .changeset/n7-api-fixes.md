---
'@softistx/notifications-api': patch
---

The base `generic` e-mail takes its title and body from the host's texts in the contact's locale (`<template>`, then `<type>`) before the `title` and `body` params, and a mail with no text is logged as skipped with the reason `no-text` instead of failing the event. `notify` looks an item up before creating it, so a repeat inside a subscriber's transaction is a `duplicate` and no longer aborts it. `notificationsModule` refuses two rules on one `event` and `type`, and a rule on `notifications.notification.created`. Exports the `NotificationsResolverContext` type. The base e-mail name `generic` is no longer read as a texts key, and the base templates' renderer is built once.
