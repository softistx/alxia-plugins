import { describe, expect, test } from 'bun:test';
import { rule } from '@softistx/notifications-contracts';
import { resolveChannels } from './preferences';
import { interpolate, localeChain, renderTemplate } from './render';
import { DEFAULT_ROLES, defaultGrantsFor } from './roles';
import { inAppInput } from './rules/engine/in-app';
import { baseTexts, mergeTexts } from './texts';

describe('render', () => {
	test('interpolates params, an absent one is empty', () => {
		expect(
			interpolate('Hi {{ name }}, {{n}} left{{x}}', { name: 'Ada', n: 3 }),
		).toBe('Hi Ada, 3 left');
	});

	test('the locale chain falls back to the base language, then en', () => {
		expect(localeChain('fr-CA')).toEqual(['fr-CA', 'fr', 'en']);
		expect(localeChain('en')).toEqual(['en']);
	});

	test('renders title and body, falls back across locales, undefined without a template', () => {
		const texts = mergeTexts({
			en: { 'a.title': 'Hello {{n}}', 'a.body': 'Body {{n}}' },
			fr: { 'a.title': 'Bonjour {{n}}' },
		});
		expect(renderTemplate(texts, 'fr', 'a', { n: 1 })).toEqual({
			title: 'Bonjour 1',
			body: 'Body 1',
		});
		expect(renderTemplate(texts, 'de', 'a', { n: 1 })?.title).toBe('Hello 1');
		expect(renderTemplate(texts, 'en', 'gone', {})).toBeUndefined();
	});
});

describe('texts', () => {
	test('the host wins for a key both define', () => {
		const merged = mergeTexts({
			en: { 'notifications.errors.unknown-type': 'Mine' },
		});
		expect(merged['en']?.['notifications.errors.unknown-type']).toBe('Mine');
		expect(merged['fr']).toEqual(baseTexts['fr'] as never);
	});

	test('en and fr declare the same keys', () => {
		expect(Object.keys(baseTexts['fr'] ?? {}).sort()).toEqual(
			Object.keys(baseTexts['en'] ?? {}).sort(),
		);
	});
});

describe('resolveChannels', () => {
	const type = { key: 't', defaults: { inApp: true, email: false } };
	test('defaults without a stored choice, the choice over them with one', () => {
		expect(resolveChannels(type, undefined)).toEqual(type.defaults);
		expect(resolveChannels(type, { inApp: false, email: true })).toEqual({
			inApp: false,
			email: true,
		});
	});
	test('a mandatory type ignores the stored choice', () => {
		expect(
			resolveChannels(
				{ ...type, mandatory: true },
				{ inApp: false, email: false },
			),
		).toEqual(type.defaults);
	});
});

describe('defaultGrantsFor', () => {
	test('names the host roles of each tier', () => {
		expect(defaultGrantsFor(DEFAULT_ROLES)).toEqual({
			admin: ['notifications:read', 'notifications:manage'],
			manager: ['notifications:read'],
			member: ['notifications:read'],
		});
		const grants = defaultGrantsFor({
			admin: ['owner'],
			manager: ['staff', 'owner'],
			member: ['guardian'],
		});
		expect(Object.keys(grants).sort()).toEqual(['guardian', 'owner', 'staff']);
		expect(grants['owner']).toEqual([
			'notifications:read',
			'notifications:manage',
		]);
		expect(grants['guardian']).toEqual(['notifications:read']);
	});
});

describe('the two generics', () => {
	test('the base e-mail name `generic` is not a texts key for the in-app item', () => {
		const texts = mergeTexts({ en: { 'generic.title': 'A host key' } });
		const r = rule('host.thing.happened', {
			type: 'thing',
			template: 'generic',
			to: () => [],
		});
		const input = inAppInput(texts, r, 'u1', 'e1', { title: 'From params' });
		expect(input?.templateKey).toBeUndefined();
		expect(input?.title).toBe('From params');
	});
});
