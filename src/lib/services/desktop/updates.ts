import { listen } from '@tauri-apps/api/event';
import { confirm, message } from '@tauri-apps/plugin-dialog';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';

export function listenForDesktopUpdates(
	prepareRestart: () => Promise<void>,
	setStatus: (status: string) => void
) {
	let busy = false;
	let downloadedUpdate: Update | null = null;

	return listen('check-for-updates', async () => {
		if (busy) return;
		busy = true;
		let update: Update | null = null;
		try {
			if (!downloadedUpdate) {
				setStatus('Checking for updates…');
				update = await check({ timeout: 15000 });
				if (!update) {
					await message('You’re running the latest version of Bitphase.');
					return;
				}

				const download = await confirm(`Bitphase ${update.version} is available.`, {
					title: 'Update available',
					okLabel: 'Download Update',
					cancelLabel: 'Later'
				});
				if (!download) return;

				let received = 0;
				let total: number | undefined;
				setStatus('Downloading update…');
				await update.download((event) => {
					if (event.event === 'Started') total = event.data.contentLength;
					if (event.event === 'Progress' && total) {
						received += event.data.chunkLength;
						setStatus(
							`Downloading update… ${Math.min(100, Math.floor((received / total) * 100))}%`
						);
					}
				});
				downloadedUpdate = update;
			}

			setStatus('');
			const install = await confirm(
				`Bitphase ${downloadedUpdate.version} is ready. Save your project before restarting if you want to keep a project file.`,
				{
					title: 'Update downloaded',
					okLabel: 'Install and Restart',
					cancelLabel: 'Later'
				}
			);
			if (!install) return;

			setStatus('Installing update…');
			await prepareRestart();
			await downloadedUpdate.install({ restartAfterInstall: true });
			await relaunch();
		} catch (error) {
			await message(`Could not update Bitphase.\n\n${error}`, { kind: 'error' });
		} finally {
			setStatus('');
			busy = false;
			if (update && update !== downloadedUpdate) {
				await update
					.close()
					.catch((error) => console.error('Could not close the update', error));
			}
		}
	});
}
