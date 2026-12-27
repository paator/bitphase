<script lang="ts">
	import { DetailsView } from '../Details';
	import type { PhoneScreenProps } from './types';

	let { session }: PhoneScreenProps = $props();
</script>

<DetailsView chipProcessors={session.chipProcessors} />
