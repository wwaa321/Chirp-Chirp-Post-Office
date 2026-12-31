/**
 * 手绘线条图标库
 * 全部为内联 SVG，风格统一为圆头细线条，不依赖外部图标包与 emoji
 */

export type ChirpIconName =
	| 'mail'
	| 'write'
	| 'book'
	| 'stamp'
	| 'send'
	| 'key'
	| 'plus'
	| 'edit'
	| 'trash'
	| 'refresh'
	| 'copy'
	| 'check'
	| 'x'
	| 'gear'
	| 'clock'
	| 'folder'
	| 'file'
	| 'search'
	| 'arrow'
	| 'inbox'
	| 'user'
	| 'help';

/**
 * 图标路径表（viewBox 统一为 0 0 24 24）
 */
const ICON_PATHS: Record<ChirpIconName, string> = {
	mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3.8 7.6 12 13.5l8.2-5.9"/>',
	write: '<path d="M4 20l4-1L19 8l-3-3L5 16l-1 4z"/><path d="M14 5l3 3"/>',
	book: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><circle cx="12" cy="10" r="2.2"/><path d="M8.5 16.2c.8-1.8 2-2.6 3.5-2.6s2.7.8 3.5 2.6"/>',
	stamp: '<circle cx="12" cy="12" r="8" stroke-dasharray="3 2.2"/><circle cx="12" cy="12" r="4.4"/>',
	send: '<path d="M3 11.5 21 4l-7 17-3.5-7.5L3 11.5z"/><path d="M10.5 13.5 21 4"/>',
	key: '<circle cx="8" cy="15.5" r="3.4"/><path d="M10.6 13 20 3.6"/><path d="M16.4 7.2l2.6 2.6"/><path d="M14.2 9.4l2 2"/>',
	plus: '<path d="M12 5v14M5 12h14"/>',
	edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
	trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10 11v6M14 11v6"/>',
	refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4h-4"/>',
	copy: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
	check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
	x: '<path d="M6 6l12 12M18 6L6 18"/>',
	gear: '<path d="M4 7h9M17 7h3"/><circle cx="15" cy="7" r="2"/><path d="M4 17h3M11 17h9"/><circle cx="9" cy="17" r="2"/>',
	clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>',
	folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
	file: '<path d="M6 3h8l4 4v14H6V3z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h4"/>',
	search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
	arrow: '<path d="M5 12h13"/><path d="M13 7l5 5-5 5"/>',
	inbox: '<path d="M4 13l2.5-7h11L20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5z"/><path d="M4 13h5l1 2.5h4L15 13h5"/>',
	user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1.3-3.6 3.8-5.4 7-5.4s5.7 1.8 7 5.4"/>',
	help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.3c.2-1.4 1.3-2.4 2.7-2.4 1.6 0 2.7 1 2.7 2.4 0 1.8-2.7 2-2.7 3.7"/><circle cx="12.3" cy="16.6" r="1" fill="currentColor" stroke="none"/>'
};

/**
 * 创建手绘 SVG 图标元素
 */
export function createChirpIcon(name: ChirpIconName, className: string = ''): SVGSVGElement {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('aria-hidden', 'true');
	svg.setAttribute('class', className ? `chirp-icon ${className}` : 'chirp-icon');
	svg.innerHTML = ICON_PATHS[name];
	return svg;
}

/**
 * 把图标追加到指定父元素中
 */
export function appendChirpIcon(parent: HTMLElement, name: ChirpIconName, className: string = ''): SVGSVGElement {
	const svg = createChirpIcon(name, className);
	parent.appendChild(svg);
	return svg;
}

/**
 * 清空元素并设置图标（用于按钮、标题前置图标等场景）
 */
export function setChirpIcon(el: HTMLElement, name: ChirpIconName, className: string = ''): void {
	el.empty();
	appendChirpIcon(el, name, className);
}

/**
 * 创建带前置图标的按钮
 */
export function createChirpButton(
	parent: HTMLElement,
	options: {
		text: string;
		icon?: ChirpIconName;
		cls?: string;
		type?: 'button' | 'submit';
		title?: string;
	}
): HTMLButtonElement {
	const btn = parent.createEl('button', {
		cls: options.cls ? `chirp-btn ${options.cls}` : 'chirp-btn',
		attr: {
			type: options.type || 'button',
			...(options.title ? { title: options.title } : {})
		}
	});
	if (options.icon) {
		appendChirpIcon(btn, options.icon);
	}
	btn.appendText(options.text);
	return btn;
}

/**
 * 创建手绘空状态插图（邮袋 / 信封）
 */
export function createEmptyDoodle(kind: 'mailbox' | 'letter' = 'mailbox'): SVGSVGElement {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('viewBox', '0 0 120 92');
	svg.setAttribute('aria-hidden', 'true');
	svg.setAttribute('class', 'chirp-empty-doodle');
	if (kind === 'mailbox') {
		svg.innerHTML = `
			<path d="M20 62h24l6 10h20l6-10h24" class="chirp-doodle-outline"/>
			<path d="M28 60l8-28h48l8 28v18a5 5 0 0 1-5 5H33a5 5 0 0 1-5-5V60z" class="chirp-doodle-body"/>
			<path d="M46 32V22h28v10" class="chirp-doodle-outline"/>
			<path d="M60 22v-8" class="chirp-doodle-outline"/>
			<path d="M60 14c4-5 10-6 14-4-2 4-7 6-14 4z" class="chirp-doodle-wing"/>
		`;
	} else {
		svg.innerHTML = `
			<rect x="18" y="30" width="84" height="48" rx="8" class="chirp-doodle-body"/>
			<path d="M22 36l38 28 38-28" class="chirp-doodle-outline"/>
			<rect x="80" y="38" width="12" height="14" rx="1.5" class="chirp-doodle-stamp"/>
			<path d="M12 24l8 4M16 14l7 6M104 24l-8 4" class="chirp-doodle-outline" stroke-dasharray="3 3"/>
		`;
	}
	return svg;
}
