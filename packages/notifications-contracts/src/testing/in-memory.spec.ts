import { inMemoryRecipients } from './in-memory';
import { describeRecipients } from './recipients';

describeRecipients((seed) => {
	const recipients = inMemoryRecipients();
	for (const contact of seed.contacts) recipients.add('tenant-a', contact);
	for (const contact of seed.foreign) recipients.add('tenant-b', contact);
	return { recipients, scope: { tenant: { id: 'tenant-a' } } };
});
