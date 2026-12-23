const LIGATURE_SAFE_CHAR = /[A-Za-z0-9 ]/;

export class MonospaceTextRun {
	private primary = '';
	private alternate = '';
	private x = 0;
	private y = 0;
	private color = '';
	private alpha = 1;
	private previousWasPunctuation = false;

	constructor(
		private readonly draw: (
			text: string,
			x: number,
			y: number,
			color: string,
			alpha: number
		) => void
	) {}

	add(char: string, x: number, y: number, color: string, alpha: number): void {
		if (this.primary && (color !== this.color || y !== this.y || alpha !== this.alpha)) {
			this.flush();
		}
		if (!this.primary) {
			this.x = x;
			this.y = y;
			this.color = color;
			this.alpha = alpha;
		}
		const isPunctuation = !LIGATURE_SAFE_CHAR.test(char);
		if (isPunctuation && this.previousWasPunctuation) {
			this.alternate = this.alternate.padEnd(this.primary.length) + char;
			this.primary += ' ';
			this.previousWasPunctuation = false;
		} else {
			this.primary += char;
			this.previousWasPunctuation = isPunctuation;
		}
	}

	skip(): void {
		if (!this.primary) return;
		this.primary += ' ';
		this.previousWasPunctuation = false;
	}

	flush(): void {
		if (!this.primary) return;
		this.draw(this.primary, this.x, this.y, this.color, this.alpha);
		if (this.alternate) {
			this.draw(this.alternate, this.x, this.y, this.color, this.alpha);
		}
		this.primary = '';
		this.alternate = '';
		this.previousWasPunctuation = false;
	}
}
