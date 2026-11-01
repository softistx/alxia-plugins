export {
	CODES,
	NotificationsError,
	type NotificationsErrorCode,
} from './errors';
export {
	type MailOptions,
	type NotificationsApi,
	type NotificationsOptions,
	notificationsModule,
} from './module';
export { resolveChannels } from './preferences';
export {
	type Change,
	keyOf,
	type LiveSource,
	notificationsChannels,
	type RealtimeChannel,
} from './realtime';
export type { NotificationsResolverContext } from './resolvers';
export { DEFAULT_ROLES, type RoleTiers } from './roles';
export {
	type MailJob,
	type MailsQueue,
	type MailTemplate,
	type MailTemplateContext,
	mailJob,
	sendMailJob,
} from './rules/mail';
export {
	signUnsubscribeToken,
	type UnsubscribeClaims,
	verifyUnsubscribeToken,
} from './rules/token';
export type {
	FeedOptions,
	FeedPage,
	NotificationsMongo,
	NotificationView,
	NotifyInput,
	NotifyResult,
	NotifyScope,
	PreferenceView,
} from './service';
export { GENERIC_TEMPLATE, type Texts } from './texts';
