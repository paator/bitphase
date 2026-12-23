export interface RowBitmap {
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
}

export class RowBitmapCache {
	private entries = new Map<string, RowBitmap>();

	constructor(private readonly capacity: number) {}

	get(key: string): RowBitmap | undefined {
		const entry = this.entries.get(key);
		if (entry) {
			this.entries.delete(key);
			this.entries.set(key, entry);
		}
		return entry;
	}

	create(key: string, width: number, height: number): RowBitmap | null {
		const canvas = this.evictOldest() ?? document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;
		const entry = { canvas, ctx };
		this.entries.set(key, entry);
		return entry;
	}

	clear(): void {
		this.entries.clear();
	}

	private evictOldest(): HTMLCanvasElement | null {
		if (this.entries.size < this.capacity) return null;
		const [key, entry] = this.entries.entries().next().value!;
		this.entries.delete(key);
		return entry.canvas;
	}
}
