import { Link } from 'react-router';

export default function Home() {
	return (
		<main>
			<h1 data-testid="home">Host home</h1>
			<Link to="/plugin/feed">Plugin feed</Link>
		</main>
	);
}
