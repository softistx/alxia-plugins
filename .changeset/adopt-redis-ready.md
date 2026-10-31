---
'@softistx/notifications-api': patch
---

Require `@nxgt/redis` `^0.13.0`. The live subscriptions await the stream's `ready()` (the `SUBSCRIBE` is confirmed) before reading, so a change published right after subscribing is no longer missed.
