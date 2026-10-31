import type { Service } from '../service';
import { mutationResolvers, type UnsubscribeApi } from './mutations';
import { queryResolvers } from './queries';
import { subscriptionResolvers } from './subscriptions';

export type { Context as NotificationsResolverContext } from './context';
export type { UnsubscribeApi } from './mutations';

export function createResolvers(service: Service, mail: UnsubscribeApi) {
	return {
		Subscription: subscriptionResolvers(service),
		Query: queryResolvers(service),
		Mutation: mutationResolvers(service, mail),
	};
}
