<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
</script>

<main class="solo">
	<h1>{page.status === 404 ? "That page doesn't exist" : "That didn't work"}</h1>
	<p>{page.error?.message}</p>
	<a class="btn" href="/">Go to Today</a>
</main>
