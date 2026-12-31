/**
 * 添加/编辑好友模态框
 * 手绘信纸风格表单
 */

import { App, Modal, Notice } from 'obsidian';
import ChirpChirpPlugin from '../main';
import { Friend } from '../types';
import { generateId } from '../utils';
import { appendChirpIcon, createChirpButton } from './icons';

export class AddFriendModal extends Modal {
	plugin: ChirpChirpPlugin;
	onSubmit: () => void;
	friend?: Friend;
	
	private nickname: string = '';
	private email: string = '';
	private publicKey: string = '';

	constructor(app: App, plugin: ChirpChirpPlugin, onSubmit: () => void, friend?: Friend) {
		super(app);
		this.plugin = plugin;
		this.onSubmit = onSubmit;
		this.friend = friend;
		
		// 如果是编辑模式，填充现有数据
		if (friend) {
			this.nickname = friend.nickname;
			this.email = friend.email;
			this.publicKey = friend.publicKey;
		}
	}

	onOpen() {
		const { contentEl } = this;
		this.modalEl.addClass('chirp-modal-shell');
		contentEl.empty();
		contentEl.addClass('chirp-modal-content');

		// 标题
		this.titleEl.empty();
		const titleIcon = this.titleEl.createSpan({ cls: 'chirp-modal-title-icon' });
		appendChirpIcon(titleIcon, 'book');
		this.titleEl.appendText(this.friend ? '编辑笔友' : '添一位笔友');

		const body = contentEl.createDiv({ cls: 'chirp-modal-body' });

		// 昵称
		this.createInputField(body, '昵称', 'text', this.nickname, '例如：小满', (value) => {
			this.nickname = value;
		});

		// 邮箱
		this.createInputField(body, '邮箱地址', 'email', this.email, 'friend@example.com', (value) => {
			this.email = value;
		});

		// 公钥
		const keyField = body.createDiv({ cls: 'chirp-modal-field' });
		keyField.createEl('label', { text: '公钥' });
		const keyInput = keyField.createEl('textarea', {
			cls: 'chirp-textarea',
			attr: { rows: '4', placeholder: '粘贴对方给你的 PGP 公钥...' }
		});
		keyInput.value = this.publicKey;
		keyInput.oninput = () => {
			this.publicKey = keyInput.value;
		};

		// 提示
		body.createDiv({
			cls: 'chirp-modal-hint',
			text: '提示：请向好友索要公钥，并在添加时校验格式，这样寄出的信才能被对方打开。'
		});

		// 按钮
		const buttonContainer = contentEl.createDiv({ cls: 'chirp-modal-actions' });

		const cancelBtn = createChirpButton(buttonContainer, {
			text: '取消',
			cls: 'chirp-btn-ghost'
		});
		cancelBtn.onclick = () => {
			this.close();
		};

		const saveBtn = createChirpButton(buttonContainer, {
			text: this.friend ? '保存修改' : '收进邮册',
			icon: 'check',
			cls: 'chirp-btn-primary'
		});
		saveBtn.onclick = async () => {
			await this.handleSubmit(saveBtn);
		};
	}

	/**
	 * 创建带标签的输入框
	 */
	private createInputField(
		parent: HTMLElement,
		label: string,
		type: 'text' | 'email',
		value: string,
		placeholder: string,
		onChange: (value: string) => void
	): HTMLInputElement {
		const field = parent.createDiv({ cls: 'chirp-modal-field' });
		field.createEl('label', { text: label });
		const input = field.createEl('input', {
			cls: 'chirp-input',
			attr: { type, placeholder }
		});
		input.value = value;
		input.oninput = () => {
			onChange(input.value);
		};
		return input;
	}

	/**
	 * 处理提交
	 */
	private async handleSubmit(saveBtn: HTMLButtonElement): Promise<void> {
		// 验证输入
		if (!this.nickname.trim()) {
			new Notice('请输入昵称');
			return;
		}

		if (!this.email.trim()) {
			new Notice('请输入邮箱地址');
			return;
		}

		if (!this.publicKey.trim()) {
			new Notice('请输入公钥');
			return;
		}

		saveBtn.disabled = true;
		try {
			// 校验公钥格式，避免保存无效公钥直到发送时才暴露加密失败
			const isPublicKeyValid = await this.plugin.cryptoModule.validatePublicKey(this.publicKey.trim());
			if (!isPublicKeyValid) {
				new Notice('公钥格式无效，请确认复制了完整的公钥文本');
				return;
			}

			const nickname = this.nickname.trim();
			const email = this.email.trim();
			const publicKey = this.publicKey.trim();

			if (this.friend) {
				// 编辑模式
				await this.plugin.storageModule.updateFriend(this.friend.id, {
					id: this.friend.id,
					nickname,
					email,
					publicKey
				});
				new Notice(`已更新笔友 ${nickname}`);
			} else {
				// 添加模式
				await this.plugin.storageModule.addFriend({
					id: generateId(),
					nickname,
					email,
					publicKey
				});
				new Notice(`已把 ${nickname} 收进邮册`);
			}

			this.onSubmit();
			this.close();
		} catch (error: any) {
			new Notice(`操作失败: ${error?.message || '未知错误'}`);
		} finally {
			saveBtn.disabled = false;
		}
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
