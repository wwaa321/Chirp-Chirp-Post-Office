/**
 * 迁移通知模态框
 * 用于通知用户 Gmail/Hotmail 支持已被移除
 */

import { App, Modal, setIcon } from 'obsidian';
import ChirpChirpPlugin from '../main';

export class MigrationNoticeModal extends Modal {
	private plugin: ChirpChirpPlugin;
	private oldProvider: string;
	private onConfirm: () => Promise<void>;

	constructor(app: App, plugin: ChirpChirpPlugin, oldProvider: string, onConfirm: () => Promise<void>) {
		super(app);
		this.plugin = plugin;
		this.oldProvider = oldProvider;
		this.onConfirm = onConfirm;
	}

	onOpen() {
		const { contentEl } = this;
		this.modalEl.addClass('chirp-modal-shell');
		contentEl.empty();
		contentEl.addClass('chirp-migration-modal chirp-modal-content');

		// 标题
		this.titleEl.empty();
		const titleIcon = this.titleEl.createSpan({ cls: 'chirp-modal-title-icon chirp-tone-red' });
		setIcon(titleIcon, 'alert-triangle');
		this.titleEl.appendText('邮箱服务商变更通知');

		// 说明文字
		const notice = contentEl.createDiv({ cls: 'chirp-migration-notice' });
		
		notice.createEl('p', {
			text: `检测到您之前使用的是 ${this.getProviderName(this.oldProvider)}。`
		});

		notice.createEl('p', {
			text: '为了简化插件并专注于核心功能，新版本已移除对 Gmail 和 Hotmail/Outlook 的支持。'
		});

		notice.createEl('p', {
			text: '现在支持的邮箱服务商：',
			cls: 'chirp-migration-supported-title'
		});

		// 支持的服务商列表
		const list = notice.createEl('ul', { cls: 'chirp-migration-provider-list' });
		list.createEl('li', { text: '163 邮箱' });
		list.createEl('li', { text: '126 邮箱' });
		list.createEl('li', { text: 'QQ 邮箱' });

		// 重要提示
		const important = notice.createEl('p', { cls: 'chirp-migration-important' });
		important.createEl('strong', { text: '重要：' });
		important.appendText('您的好友列表、密钥对和其他数据不会丢失，只需要重新配置邮箱即可。');

		// 按钮容器
		const buttonContainer = contentEl.createDiv({ cls: 'chirp-modal-actions' });

		// 确认按钮
		const confirmBtn = buttonContainer.createEl('button', {
			text: '重新配置邮箱',
			cls: 'chirp-btn chirp-btn-primary'
		});
		confirmBtn.onclick = async () => {
			await this.onConfirm();
			this.close();
		};

		// 稍后按钮
		const laterBtn = buttonContainer.createEl('button', {
			text: '稍后处理',
			cls: 'chirp-btn chirp-btn-ghost'
		});
		laterBtn.onclick = () => {
			this.close();
		};
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}

	/**
	 * 获取友好的服务商名称
	 */
	private getProviderName(provider: string): string {
		switch (provider) {
			case 'gmail':
				return 'Gmail';
			case 'outlook':
				return 'Outlook/Hotmail';
			default:
				return provider;
		}
	}
}
