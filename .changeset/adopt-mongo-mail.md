---
'@softistx/plugin-kit': patch
'@softistx/notifications-api': patch
---

Adopt `@nxgt/mongo` 0.25.2 and `@nxgt/mail` 1.2.0: the unsubscribe token is now signed and checked by `@nxgt/mail/unsubscribe-token`, and the test host no longer casts its transaction.

`@softistx/notifications-api` now requires `@nxgt/mail` `^1.2.0` as a peer (it was `^1.0.0`), since the unsubscribe token helper lives in that release.
