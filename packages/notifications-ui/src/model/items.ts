import type { NotificationItem } from '@nxgt/material/components';
import type { NotificationNode } from './types';

/** A notification as `@nxgt/material`'s `Notifications` list shows it. */
export function toItem(node: NotificationNode): NotificationItem {
	return {
		id: node.id,
		title: node.title,
		...(node.body ? { description: node.body } : {}),
		...(node.link ? { href: node.link } : {}),
		createdAt: node.createdAt,
		read: node.readAt !== null,
	};
}

/** `nodes` followed by the ones of `next` it does not already hold. */
export function appendNodes(
	nodes: readonly NotificationNode[],
	next: readonly NotificationNode[],
): NotificationNode[] {
	const seen = new Set(nodes.map((node) => node.id));
	return [...nodes, ...next.filter((node) => !seen.has(node.id))];
}

/** `node` first, unless the list already holds it. */
export function prependNode(
	nodes: readonly NotificationNode[],
	node: NotificationNode,
): NotificationNode[] {
	return nodes.some((n) => n.id === node.id) ? [...nodes] : [node, ...nodes];
}

/** The nodes with `ids` marked read at `at`, and how many of them were unread. */
export function markRead(
	nodes: readonly NotificationNode[],
	ids: ReadonlySet<string> | 'all',
	at: string,
): { nodes: NotificationNode[]; changed: number } {
	let changed = 0;
	const next = nodes.map((node) => {
		if (node.readAt !== null || (ids !== 'all' && !ids.has(node.id))) {
			return node;
		}
		changed += 1;
		return { ...node, readAt: at };
	});
	return { nodes: next, changed };
}
