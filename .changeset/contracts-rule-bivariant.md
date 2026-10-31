---
'@softistx/notifications-contracts': patch
---

`NotificationRule.to` and `params` use method syntax, so `rule<Payload>()` fits a `NotificationRule<unknown>[]` without a cast. Docs: `NOTIFICATION_CREATED` is reserved and will be emitted by the realtime slice.
