/**
 * UI 模块
 * 负责用户界面和交互入口：工作台视图、弹窗、命令与右键菜单
 */

import { Notice, TFile } from 'obsidian';
import ChirpChirpPlugin from '../main';
import { AddFriendModal } from '../ui/AddFriendModal';
import { WelcomeModal } from '../ui/WelcomeModal';
import { MigrationNoticeModal } from '../ui/MigrationNoticeModal';
import { SendNoteModal } from '../ui/SendNoteModal';
import { CHIRP_VIEW_TYPE, ChirpViewTab, PostOfficeView } from '../views/PostOfficeView';

export interface IUIModule {
	// 欢迎界面
	showWelcome(): void;
	
	// 迁移通知
	showMigrationNotice(oldProvider: string): void;
	
	// 视图入口
	openPostOfficeView(tab?: ChirpViewTab): Promise<void>;
	registerStatusBarEntry(): void;
	updateStatusBarEntry(): void;
	refreshPostOfficeView(): void;

	// 地址簿界面
	showAddressBook(): void;
	showAddFriendDialog(): void;
	
	// 发送历史界面
	showSendHistory(): void;
	
	// 队列界面
	showQueue(): void;
	
	// 通知
	showNotice(message: string): void;
	showError(message: string): void;
	
	// 命令
	registerCommands(): void;
}

export class UIModule implements IUIModule {
	private plugin: ChirpChirpPlugin;
	private statusBarEl: HTMLElement | null = null;

	constructor(plugin: ChirpChirpPlugin) {
		this.plugin = plugin;
	}

	/**
	 * 打开啾啾邮局工作台视图
	 * 已存在则复用并显示，否则在主区域新建页签
	 */
	async openPostOfficeView(tab?: ChirpViewTab): Promise<void> {
		const { workspace } = this.plugin.app;
		// 打开工作台前先记下当前正在编辑的笔记，供「写一封」默认选中
		const activeFile = workspace.getActiveFile();
		const existing = workspace.getLeavesOfType(CHIRP_VIEW_TYPE);

		let leaf = existing.length > 0 ? existing[0] : null;
		if (!leaf) {
			leaf = workspace.getLeaf('tab');
			await leaf.setViewState({
				type: CHIRP_VIEW_TYPE,
				active: true
			});
		}

		await workspace.revealLeaf(leaf);

		const view = leaf.view;
		if (view instanceof PostOfficeView) {
			if (activeFile && activeFile.extension === 'md') {
				view.updateLastActiveFile(activeFile.path);
			}
			if (tab) {
				view.switchTab(tab);
			} else {
				await view.refresh();
			}
		}
	}

	/**
	 * 注册底部状态栏入口
	 */
	registerStatusBarEntry(): void {
		this.statusBarEl = this.plugin.addStatusBarItem();
		this.statusBarEl.addClass('chirp-statusbar-entry');
		this.statusBarEl.setAttribute('role', 'button');
		this.statusBarEl.setAttribute('tabindex', '0');

		const openView = () => {
			void this.openPostOfficeView();
		};
		this.statusBarEl.onclick = openView;
		this.statusBarEl.onkeydown = (event: KeyboardEvent) => {
			if (event.key === 'Enter' || event.key === ' ') {
				event.preventDefault();
				openView();
			}
		};

		this.updateStatusBarEntry();
	}

	/**
	 * 更新底部状态栏文案（连接状态与待寄数量）
	 */
	updateStatusBarEntry(): void {
		const el = this.statusBarEl;
		if (!el) {
			return;
		}

		el.empty();
		const { provider, email, password } = this.plugin.data.auth;
		const configured = !!(provider && email && password);

		const dot = el.createSpan({ cls: 'chirp-status-dot' });
		if (!configured) {
			dot.addClass('is-warn');
		}
		el.createSpan({ cls: 'chirp-statusbar-label', text: '啾啾邮局' });

		const queueCount = this.plugin.queueModule ? this.plugin.queueModule.getQueue().length : 0;
		if (queueCount > 0) {
			el.createSpan({ cls: 'chirp-statusbar-badge', text: `${queueCount} 封待寄` });
		}

		el.setAttribute(
			'aria-label',
			configured ? '啾啾邮局：邮箱已连接，点击打开发件台' : '啾啾邮局：邮箱尚未配置，点击打开'
		);
	}

	/**
	 * 刷新工作台视图与状态栏
	 */
	refreshPostOfficeView(): void {
		const leaf = this.plugin.app.workspace.getLeavesOfType(CHIRP_VIEW_TYPE)[0];
		if (leaf && leaf.view instanceof PostOfficeView) {
			void leaf.view.refresh();
		}
		this.updateStatusBarEntry();
	}

	/**
	 * 显示欢迎页面
	 */
	showWelcome(): void {
		new WelcomeModal(this.plugin.app, this.plugin).open();
	}

	/**
	 * 显示迁移通知
	 */
	showMigrationNotice(oldProvider: string): void {
		const modal = new MigrationNoticeModal(
			this.plugin.app,
			this.plugin,
			oldProvider,
			async () => {
				// 清除旧的认证数据
				this.plugin.data.auth.provider = null;
				this.plugin.data.auth.email = '';
				this.plugin.data.auth.password = undefined;
				await this.plugin.saveSettings();
				this.updateStatusBarEntry();

				// 打开设置页面
				// @ts-ignore
				this.plugin.app.setting.open();
				// @ts-ignore
				this.plugin.app.setting.openTabById(this.plugin.manifest.id);
			}
		);
		modal.open();
	}

	/**
	 * 打开地址簿（工作台邮册页签）
	 */
	showAddressBook(): void {
		void this.openPostOfficeView('friends');
	}

	/**
	 * 显示添加好友对话框
	 */
	showAddFriendDialog(): void {
		new AddFriendModal(this.plugin.app, this.plugin, () => {
			// 添加成功后同步刷新工作台视图与状态栏
			this.refreshPostOfficeView();
		}).open();
	}

	/**
	 * 打开发送历史（工作台邮戳页签）
	 */
	showSendHistory(): void {
		void this.openPostOfficeView('history');
	}

	/**
	 * 打开发送队列（工作台待寄页签）
	 */
	showQueue(): void {
		void this.openPostOfficeView('queue');
	}

	/**
	 * 显示发送笔记模态窗口
	 */
	showSendNoteModal(file: TFile): void {
		// 前置检查：邮箱配置是否完整，避免发送时才报技术性错误
		const { provider, email, password } = this.plugin.data.auth;
		if (!provider || !email || !password) {
			new Notice('还没有完成邮箱配置，请先在插件设置中填写邮箱与授权码');
			return;
		}

		// 前置检查：是否有好友
		const friends = this.plugin.storageModule.getFriends();
		if (friends.length === 0) {
			new Notice('还没有添加好友，请先添加好友');
			return;
		}

		new SendNoteModal(this.plugin.app, this.plugin, file).open();
	}

	/**
	 * 查看我的公钥（工作台我的页签）
	 */
	showPublicKeyModal(): void {
		void this.openPostOfficeView('profile');
	}

	/**
	 * 显示通知
	 */
	showNotice(message: string): void {
		new Notice(message);
	}

	/**
	 * 显示错误
	 */
	showError(message: string): void {
		new Notice(message);
	}

	/**
	 * 注册右键菜单
	 */
	registerContextMenus(): void {
		// 注册文件菜单（文件浏览器中右键点击文件）
		this.plugin.registerEvent(
			this.plugin.app.workspace.on('file-menu', (menu, file) => {
				// 只对 Markdown 文件显示菜单项
				if (file instanceof TFile && file.extension === 'md') {
					menu.addItem(item => {
						item
							.setTitle('发送笔记')
							.setIcon('send')
							.onClick(() => {
								this.showSendNoteModal(file);
							});
					});
				}
			})
		);

		// 注册编辑器菜单（编辑器中右键点击）
		this.plugin.registerEvent(
			this.plugin.app.workspace.on('editor-menu', (menu, editor, view) => {
				const file = view.file;
				if (file) {
					menu.addItem(item => {
						item
							.setTitle('发送当前笔记')
							.setIcon('send')
							.onClick(() => {
								this.showSendNoteModal(file);
							});
					});
				}
			})
		);
	}

	/**
	 * 注册命令
	 */
	registerCommands(): void {
		// 命令：打开啾啾邮局工作台
		this.plugin.addCommand({
			id: 'open-post-office',
			name: '打开啾啾邮局工作台',
			callback: () => {
				void this.openPostOfficeView();
			}
		});

		// 命令：打开地址簿
		this.plugin.addCommand({
			id: 'open-address-book',
			name: '打开地址簿',
			callback: () => {
				this.showAddressBook();
			}
		});

		// 命令：添加好友
		this.plugin.addCommand({
			id: 'add-friend',
			name: '添加好友',
			callback: () => {
				this.showAddFriendDialog();
			}
		});

		// 命令：查看发送历史
		this.plugin.addCommand({
			id: 'view-send-history',
			name: '查看发送历史',
			callback: () => {
				this.showSendHistory();
			}
		});

		// 命令：查看发送队列
		this.plugin.addCommand({
			id: 'view-send-queue',
			name: '查看发送队列',
			callback: () => {
				this.showQueue();
			}
		});

		// 命令：立即检查新邮件
		this.plugin.addCommand({
			id: 'check-new-chirps',
			name: '立即检查新啾啾',
			callback: async () => {
				await this.plugin.pollingModule.pollNow();
				this.refreshPostOfficeView();
			}
		});

		// 命令：发送当前笔记
		this.plugin.addCommand({
			id: 'send-current-note',
			name: '发送当前笔记',
			editorCallback: async (editor, view) => {
				const file = view.file;
				if (!file) {
					new Notice('没有打开的笔记');
					return;
				}

				// 显示发送笔记模态窗口
				this.showSendNoteModal(file);
			}
		});

		// 命令：查看我的公钥
		this.plugin.addCommand({
			id: 'view-my-public-key',
			name: '查看我的公钥',
			callback: () => {
				this.showPublicKeyModal();
			}
		});
	}
}
