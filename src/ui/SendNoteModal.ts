/**
 * 发送笔记模态框
 * 手绘信纸风格的好友选择与寄出确认
 */

import { App, Modal, Notice, TFile } from 'obsidian';
import ChirpChirpPlugin from '../main';
import { Friend, ErrorType } from '../types';
import { appendChirpIcon, createChirpButton } from './icons';

export class SendNoteModal extends Modal {
	plugin: ChirpChirpPlugin;
	file: TFile;
	selectedFriendId: string | null = null;
	// 发送中标记，防止重复点击发出多封邮件
	private isSending: boolean = false;

	constructor(app: App, plugin: ChirpChirpPlugin, file: TFile) {
		super(app);
		this.plugin = plugin;
		this.file = file;
	}

	onOpen() {
		const { contentEl } = this;
		this.modalEl.addClass('chirp-modal-shell');
		contentEl.empty();
		contentEl.addClass('chirp-modal-content chirp-send-note-modal');

		// 标题
		this.titleEl.empty();
		const titleIcon = this.titleEl.createSpan({ cls: 'chirp-modal-title-icon' });
		appendChirpIcon(titleIcon, 'send');
		this.titleEl.appendText('发送笔记');

		// 笔记信息
		const noteInfo = contentEl.createDiv({ cls: 'chirp-note-info' });
		const noteIcon = noteInfo.createSpan({ cls: 'chirp-note-doc-icon' });
		appendChirpIcon(noteIcon, 'file');
		const noteText = noteInfo.createDiv({ cls: 'chirp-note-info-text' });
		noteText.createSpan({ cls: 'chirp-note-info-label', text: '要寄出的笔记' });
		noteText.createSpan({ cls: 'chirp-note-info-title', text: this.file.basename });

		// 选择收件人标题
		const sectionTitle = contentEl.createDiv({ cls: 'chirp-modal-section-title' });
		sectionTitle.createSpan({ cls: 'chirp-step-tag', text: '收信人' });
		sectionTitle.createSpan({ text: '选一位笔友' });

		// 好友选择器
		this.renderFriendList(contentEl);

		// 按钮容器
		const buttonContainer = contentEl.createDiv({ cls: 'chirp-modal-actions' });

		const cancelBtn = createChirpButton(buttonContainer, {
			text: '取消',
			cls: 'chirp-btn-ghost'
		});
		cancelBtn.onclick = () => {
			this.close();
		};

		const sendBtn = createChirpButton(buttonContainer, {
			text: '贴上邮票，寄出去',
			icon: 'send',
			cls: 'chirp-btn-primary'
		});
		sendBtn.onclick = async () => {
			// 发送过程中忽略重复点击
			if (this.isSending) return;
			await this.handleSend(sendBtn);
		};
	}

	/**
	 * 渲染好友列表
	 */
	private renderFriendList(container: HTMLElement): void {
		const friends = this.plugin.storageModule.getFriends();

		if (friends.length === 0) {
			container.createEl('p', {
				text: '还没有添加好友，请先添加好友',
				cls: 'chirp-empty-inline'
			});
			return;
		}

		// 默认选中第一位好友
		if (!this.selectedFriendId && friends.length > 0) {
			this.selectedFriendId = friends[0].id;
		}

		const selectorContainer = container.createDiv({ cls: 'chirp-friend-selector' });

		friends.forEach((friend, index) => {
			const isSelected = friend.id === this.selectedFriendId;
			const optionEl = selectorContainer.createDiv({
				cls: isSelected ? 'chirp-send-friend selected' : 'chirp-send-friend'
			});

			// 单选按钮（视觉隐藏，保持键盘可访问）
			const radio = optionEl.createEl('input', {
				type: 'radio',
				cls: 'chirp-radio-hidden',
				attr: {
					name: 'chirp-friend-selector',
					value: friend.id
				}
			});
			radio.checked = isSelected;

			// 卡通圆形头像
			const trimmed = (friend.nickname || '').trim();
			const initial = trimmed ? Array.from(trimmed)[0] : '友';
			optionEl.createSpan({
				cls: `chirp-avatar chirp-avatar-lg chirp-avatar-c${(index % 4) + 1}`,
				text: initial
			});

			// 好友信息
			const infoEl = optionEl.createDiv({ cls: 'chirp-send-friend-text' });
			infoEl.createEl('span', {
				text: friend.nickname,
				cls: 'chirp-friend-name'
			});
			infoEl.createEl('span', {
				text: friend.email,
				cls: 'chirp-friend-mail'
			});

			// 选中当前好友：点击整张卡片或单选框都可触发
			const selectFriend = () => {
				radio.checked = true;
				this.selectedFriendId = friend.id;
				selectorContainer.querySelectorAll('.chirp-send-friend').forEach(el => {
					el.removeClass('selected');
				});
				optionEl.addClass('selected');
			};
			optionEl.onclick = selectFriend;
			radio.onchange = selectFriend;
		});
	}

	/**
	 * 处理发送
	 */
	private async handleSend(sendBtn: HTMLButtonElement): Promise<void> {
		// 验证是否选择了好友
		if (!this.selectedFriendId) {
			new Notice('请选择一个好友');
			return;
		}

		// 查找选中的好友
		const friend = this.plugin.data.friends.find(f => f.id === this.selectedFriendId);
		if (!friend) {
			new Notice('好友不存在');
			return;
		}

		// 进入发送中状态：禁用按钮并置灰，防止重复发送
		this.isSending = true;
		sendBtn.disabled = true;
		sendBtn.setText('正在寄出...');

		try {
			// 发送啾啾
			await this.plugin.chirpService.sendChirp(this.file, friend);
			
			// 同步状态栏与工作台
			this.plugin.uiModule?.refreshPostOfficeView();
			// 发送成功，关闭模态窗口
			this.close();
		} catch (error: any) {
			// 错误已在 ChirpService 中处理并显示
			console.error('发送失败:', error);

			// 网络失败时服务已将该啾啾加入发送队列，刷新状态栏并关闭弹窗避免重复发送
			if (error?.type === ErrorType.NETWORK_ERROR) {
				this.plugin.uiModule?.refreshPostOfficeView();
				this.close();
				return;
			}

			// 其它错误保持模态窗口打开，恢复按钮让用户可以重试或取消
			this.isSending = false;
			sendBtn.disabled = false;
			setTimeout(() => {
				if (sendBtn.isConnected) {
					sendBtn.empty();
					appendChirpIcon(sendBtn, 'send');
					sendBtn.appendText('贴上邮票，寄出去');
				}
			}, 0);
		}
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
