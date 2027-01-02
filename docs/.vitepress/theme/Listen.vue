<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { withBase } from 'vitepress';

defineProps<{ title: string; clips: Record<string, string> }>();

const active = ref('');
const failed = ref(false);
let audio: HTMLAudioElement | undefined;

function stop() {
	audio?.pause();
	audio = undefined;
	active.value = '';
}

async function toggle(id: string) {
	const wasPlaying = active.value === id;
	stop();
	if (wasPlaying) return;
	failed.value = false;
	const clip = new Audio(withBase('/audio/' + id + '.wav'));
	audio = clip;
	active.value = id;
	clip.onended = () => {
		if (audio === clip) stop();
	};
	const fail = () => {
		if (audio === clip) {
			failed.value = true;
			stop();
		}
	};
	clip.onerror = fail;
	try {
		await clip.play();
	} catch {
		fail();
	}
}

onBeforeUnmount(stop);
</script>

<template>
	<fieldset>
		<legend>{{ title }}</legend>
		<div>
			<button
				v-for="(label, id) in clips"
				:key="id"
				type="button"
				:aria-pressed="active === id"
				@click="toggle(id)"
			>
				<span aria-hidden="true">{{ active === id ? '■' : '▶' }}</span>
				{{ label }}
			</button>
		</div>
		<p v-if="failed" role="alert">
			Couldn’t play this clip. Try opening the docs in a browser.
		</p>
	</fieldset>
</template>

<style scoped>
fieldset {
	margin: 20px 0;
	min-width: 0;
}
legend {
	font-size: 14px;
	font-weight: 600;
}
div {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 8px;
}
button {
	min-height: 44px;
	padding: 6px 14px;
	border-radius: 8px;
	background: var(--vp-c-bg-soft);
	border: 1px solid var(--vp-c-divider);
	font-size: 14px;
}
span {
	display: inline-block;
	width: 1em;
	color: var(--vp-c-brand-1);
}
button:hover,
button[aria-pressed='true'] {
	border-color: var(--vp-c-brand-1);
	background: var(--vp-c-brand-soft);
}
button:focus-visible {
	outline: 2px solid var(--vp-c-brand-1);
	outline-offset: 2px;
}
</style>
