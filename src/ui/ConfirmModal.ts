/**
 * 确认对话框
 * 替代原生 confirm()，手绘信纸风格，与 Obsidian 界面风格统一
 */

import { App, Modal } from 'obsidian';
import { appendChirpIcon, createChirpButton } from './icons';

export class ConfirmModal extends Modal {
	private message: string;
	private onConfirm: () => void | Promise<void>;

	constructor(app: App, message: string, onConfirm: () => void | Promise<void>) {
		super(app);
		this.message = message;
		this.onConfirm = onConfirm;
	}

	onOpen() {
		const { contentEl } = this;
		this.modalEl.addClass('chirp-modal-shell');
		contentEl.empty();
		contentEl.addClass('chirp-modal-content');

		// 标题（图标 + 文字）
		this.titleEl.empty();
		const titleIcon = this.titleEl.createSpan({ cls: 'chirp-modal-title-icon chirp-tone-red' });
		appendChirpIcon(titleIcon, 'trash');
		this.titleEl.appendText('请确认');

		const body = contentEl.createDiv({ cls: 'chirp-modal-body' });
		body.createEl('p', { text: this.message, cls: 'chirp-confirm-text' });

		// 按钮容器
		const buttonContainer = contentEl.createDiv({ cls: 'chirp-modal-actions' });

		const cancelBtn = createChirpButton(buttonContainer, {
			text: '再想想',
			cls: 'chirp-btn-ghost'
		});
		cancelBtn.onclick = () => {
			this.close();
		};

		const confirmBtn = createChirpButton(buttonContainer, {
			text: '确定',
			cls: 'chirp-btn-danger'
		});
		confirmBtn.onclick = async () => {
			// 先关闭确认框，再执行后续操作
			this.close();
			try {
				await this.onConfirm();
			} catch (error) {
				console.error('确认操作执行失败:', error);
			}
		};
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
