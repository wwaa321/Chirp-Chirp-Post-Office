/**
 * 啾啾邮局主视图
 * 文艺、卡通、手绘风格的工作台，整合总览 / 写信 / 邮册 / 邮戳 / 待寄 / 我的六个页签
 */

import { ItemView, Notice, TFile, TFolder, WorkspaceLeaf } from 'obsidian';
import ChirpChirpPlugin from '../main';
import { Friend, QueuedChirp, SendRecord } from '../types';
import { EMAIL_PROVIDERS } from '../constants';
import { AddFriendModal } from '../ui/AddFriendModal';
import { ConfirmModal } from '../ui/ConfirmModal';
import {
	ChirpIconName,
	appendChirpIcon,
	createChirpButton,
	createEmptyDoodle
} from '../ui/icons';

export const CHIRP_VIEW_TYPE = 'chirp-post-office-view';

export type ChirpViewTab = 'home' | 'send' | 'friends' | 'history' | 'queue' | 'guide' | 'profile';

/** 写一封页签的笔记分页大小 */
const NOTE_PAGE_SIZE = 5;

/** 最近接收记录（从接收记录.md 解析出的只读视图数据） */
interface ReceivedLogItem {
	sender: string;
	title: string;
	time: string;
}

/** 手绘小鸟邮差插图 */
const HERO_DOODLE_SVG = `
	<circle cx="50" cy="40" r="25" class="chirp-doodle-dash"/>
	<path d="M22 42h19M22 48h12" class="chirp-doodle-dash"/>
	<path d="M162 20l3 7 7 2.5-7 2.5-3 7-3-7-7-2.5 7-2.5z" class="chirp-doodle-spark"/>
	<path d="M182 60l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" class="chirp-doodle-spark"/>
	<path d="M58 86c-12 2-22 10-27 21 12 1 24-3 32-11" class="chirp-doodle-body"/>
	<path d="M58 82c-1-24 16-42 39-42 21 0 38 14 42 35 1 6 0 12-2 17-9 19-28 30-48 26-18-4-30-19-31-36z" class="chirp-doodle-body"/>
	<path d="M96 72c11 4 19 13 21 25-11 1-21-3-27-11-4-6-1-12 6-14z" class="chirp-doodle-wing"/>
	<circle cx="124" cy="66" r="2.7" class="chirp-doodle-eye"/>
	<ellipse cx="132" cy="81" rx="6.5" ry="3.6" class="chirp-doodle-blush"/>
	<path d="M140 72l16 6-16 8z" class="chirp-doodle-beak"/>
	<path d="M88 46c4-10 17-16 29-14 10 2 17 8 20 16-15-6-33-6-49-2z" class="chirp-doodle-cap"/>
	<path d="M88 46c-4 1-7 4-8 8 7-3 14-4 21-4z" class="chirp-doodle-cap"/>
	<path d="M150 88l5 16" class="chirp-doodle-outline"/>
	<g transform="rotate(-8 165 114)">
		<rect x="138" y="98" width="52" height="35" rx="5" class="chirp-doodle-envelope"/>
		<path d="M142 103l22 16 22-16" class="chirp-doodle-outline"/>
		<rect x="176" y="103" width="8" height="9" rx="1.2" class="chirp-doodle-stamp"/>
	</g>
`;

export class PostOfficeView extends ItemView {
	private plugin: ChirpChirpPlugin;
	private activeTab: ChirpViewTab = 'home';
	private lastRenderedTab: ChirpViewTab | null = null;
	private selectedNotePath: string | null = null;
	private selectedFriendId: string | null = null;
	// 写一封页签的挑笔记状态：当前文件夹（null 表示尚未初始化，'' 表示全部笔记）
	private selectedFolderPath: string | null = null;
	private noteQuery: string = '';
	private notePage: number = 1;
	// 记录最近一次打开的 Markdown 笔记路径（工作台自己是活动页签时 getActiveFile 不可靠）
	private lastActiveMarkdownPath: string | null = null;
	private isSending: boolean = false;
	private isChecking: boolean = false;
	private isProcessingQueue: boolean = false;
	private lastCheckedAt: number | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: ChirpChirpPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.navigation = false;
	}

	getViewType(): string {
		return CHIRP_VIEW_TYPE;
	}

	getDisplayText(): string {
		return '啾啾邮局';
	}

	getIcon(): string {
		return 'send';
	}

	async onOpen(): Promise<void> {
		// 先尝试记录当前活动笔记（若此时活动页签已是本视图则为空，不影响后续记录）
		const activeFile = this.app.workspace.getActiveFile();
		if (activeFile && activeFile.extension === 'md') {
			this.lastActiveMarkdownPath = activeFile.path;
		}

		// 监听活动页签变化，持续记住最近打开的笔记
		this.registerEvent(
			this.app.workspace.on('active-leaf-change', () => {
				const file = this.app.workspace.getActiveFile();
				if (file && file.extension === 'md' && !this.isInInboxFolder(file.path)) {
					this.lastActiveMarkdownPath = file.path;
				}
			})
		);

		await this.render();
	}

	/**
	 * 更新最近打开的笔记路径（打开工作台前由 UIModule 传入）
	 */
	updateLastActiveFile(path: string): void {
		if (path) {
			this.lastActiveMarkdownPath = path;
		}
	}

	onClose(): Promise<void> {
		this.contentEl.empty();
		return Promise.resolve();
	}

	/**
	 * 切换到指定页签（供命令 / 按钮调用）
	 */
	switchTab(tab: ChirpViewTab): void {
		this.activeTab = tab;
		void this.render();
	}

	/**
	 * 外部刷新视图（如轮询结束、发送队列变化后）
	 */
	async refresh(): Promise<void> {
		await this.render();
	}

	/**
	 * 渲染整个视图
	 */
	private async render(): Promise<void> {
		const { contentEl } = this;
		const scrollTop = contentEl.scrollTop;

		try {
			contentEl.empty();
			contentEl.addClass('chirp-view');

			const friends = this.plugin.storageModule.getFriends();
			const queue = this.plugin.queueModule.getQueue();
			const notes = this.getSortedMarkdownFiles();

			// 校正选中状态：选中项不存在时清空，具体默认值由各页签自行决定
			if (this.selectedFriendId && !friends.some(f => f.id === this.selectedFriendId)) {
				this.selectedFriendId = null;
			}
			if (!this.selectedFriendId && friends.length > 0) {
				this.selectedFriendId = friends[0].id;
			}

			if (this.selectedNotePath && !notes.some(f => f.path === this.selectedNotePath)) {
				this.selectedNotePath = null;
			}

			this.renderHero(contentEl);
			this.renderTabs(contentEl, friends.length, queue.length);

			const pageHost = contentEl.createDiv({ cls: 'chirp-pages' });
			switch (this.activeTab) {
				case 'home':
					await this.renderHome(pageHost);
					break;
				case 'send':
					this.renderSend(pageHost, friends);
					break;
				case 'friends':
					this.renderFriends(pageHost, friends);
					break;
				case 'history':
					this.renderHistory(pageHost);
					break;
				case 'queue':
					this.renderQueue(pageHost, queue);
					break;
				case 'guide':
					this.renderGuide(pageHost);
					break;
				case 'profile':
					this.renderProfile(pageHost);
					break;
			}

			// 同步状态栏入口
			this.plugin.uiModule?.updateStatusBarEntry();

			// 页签切换时回到顶部，同页刷新则保持滚动位置
			const tabChanged = this.lastRenderedTab !== this.activeTab;
			this.lastRenderedTab = this.activeTab;
			contentEl.scrollTop = tabChanged ? 0 : scrollTop;
		} catch (error: any) {
			console.error('渲染啾啾邮局视图失败:', error);
			contentEl.empty();
			contentEl.addClass('chirp-view');
			contentEl.createDiv({
				cls: 'chirp-empty-state',
				text: '视图渲染遇到一点问题，请重新打开啾啾邮局试试'
			});
		}
	}

	/**
	 * 顶部主视觉区
	 */
	private renderHero(parent: HTMLElement): void {
		const hero = parent.createDiv({ cls: 'chirp-hero' });
		hero.createSpan({ cls: 'chirp-tape chirp-tape-tl' });
		hero.createSpan({ cls: 'chirp-tape chirp-tape-tr' });

		const stamp = hero.createDiv({ cls: 'chirp-hero-stamp', attr: { 'aria-hidden': 'true' } });
		appendChirpIcon(stamp, 'mail');
		stamp.createEl('strong', { text: 'CHIRP' });
		stamp.createSpan({ text: `1.0 · ${new Date().getFullYear()}` });

		const inner = hero.createDiv({ cls: 'chirp-hero-inner' });
		const text = inner.createDiv({ cls: 'chirp-hero-text' });
		text.createSpan({ cls: 'chirp-hero-eyebrow', text: '慢递 · 端到端加密' });

		const title = text.createEl('h1');
		title.appendText('啾啾邮局');
		title.createEl('small', { text: 'CHIRP CHIRP POST OFFICE' });
		text.createEl('p', { text: '把一篇笔记折成信，交给一只小鸟，慢慢寄到朋友的邮筒里。' });

		const actions = text.createDiv({ cls: 'chirp-hero-actions' });

		const writeBtn = createChirpButton(actions, {
			text: '写一封啾啾',
			icon: 'write',
			cls: 'chirp-btn-primary'
		});
		writeBtn.onclick = () => this.switchTab('send');

		const checkBtn = createChirpButton(actions, {
			text: this.isChecking ? '正在检查...' : '立即检查新啾啾',
			icon: 'refresh',
			cls: 'chirp-btn-soft'
		});
		checkBtn.disabled = this.isChecking;
		checkBtn.onclick = () => {
			void this.handleCheckChirps();
		};

		const keyBtn = createChirpButton(actions, {
			text: '我的公钥',
			icon: 'key',
			cls: 'chirp-btn-ghost'
		});
		keyBtn.onclick = () => this.switchTab('profile');

		if (this.lastCheckedAt) {
			text.createDiv({
				cls: 'chirp-hero-status',
				text: `上次检查：${this.formatFullDateTime(this.lastCheckedAt)}`
			});
		}

		const doodle = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		doodle.setAttribute('viewBox', '0 0 200 150');
		doodle.setAttribute('aria-hidden', 'true');
		doodle.setAttribute('class', 'chirp-hero-doodle');
		doodle.innerHTML = HERO_DOODLE_SVG;
		inner.appendChild(doodle);
	}

	/**
	 * 页签导航
	 */
	private renderTabs(parent: HTMLElement, friendCount: number, queueCount: number): void {
		const tabs = parent.createDiv({ cls: 'chirp-tabs', attr: { role: 'tablist' } });

		const defs: Array<{ id: ChirpViewTab; label: string; icon: ChirpIconName; badge?: number }> = [
			{ id: 'home', label: '邮局总览', icon: 'inbox' },
			{ id: 'send', label: '写一封', icon: 'write' },
			{ id: 'friends', label: '邮册', icon: 'book', badge: friendCount },
			{ id: 'history', label: '邮戳', icon: 'stamp' },
			{ id: 'queue', label: '待寄', icon: 'send', badge: queueCount },
			{ id: 'guide', label: '使用教程', icon: 'help' },
			{ id: 'profile', label: '我的', icon: 'key' }
		];

		for (const def of defs) {
			const isActive = this.activeTab === def.id;
			const btn = tabs.createEl('button', {
				cls: isActive ? 'chirp-tab-btn active' : 'chirp-tab-btn',
				attr: {
					type: 'button',
					role: 'tab',
					'aria-selected': isActive ? 'true' : 'false'
				}
			});
			appendChirpIcon(btn, def.icon);
			btn.appendText(def.label);
			if (def.badge !== undefined && def.badge > 0) {
				btn.createSpan({ cls: 'chirp-tab-badge', text: String(def.badge) });
			}
			btn.onclick = () => this.switchTab(def.id);
		}
	}

	/**
	 * 总览页
	 */
	private async renderHome(parent: HTMLElement): Promise<void> {
		const page = this.createPage(parent);

		const friends = this.plugin.storageModule.getFriends();
		const queue = this.plugin.queueModule.getQueue();
		const history = this.plugin.storageModule.getSendHistory();
		const receivedCount = this.plugin.data.processedMessageIds.length;

		const head = page.createDiv({ cls: 'chirp-section-head' });
		head.createEl('h2', { text: '邮局大厅' });
		head.createSpan({ cls: 'chirp-sub', text: this.formatTodayLabel() });

		// 统计卡
		const statGrid = page.createDiv({ cls: 'chirp-stat-grid' });
		this.createStatCard(statGrid, 'green', 'book', friends.length, '邮册里的笔友');
		this.createStatCard(statGrid, 'gold', 'send', queue.length, '等待寄出的信');
		this.createStatCard(statGrid, 'red', 'stamp', history.length, '已盖邮戳');
		this.createStatCard(statGrid, 'blue', 'mail', receivedCount, '收到的啾啾');

		const grid = page.createDiv({ cls: 'chirp-home-grid' });

		// 快捷动作
		const actionsCard = grid.createDiv({ cls: 'chirp-paper-card' });
		const actionsHead = actionsCard.createDiv({ cls: 'chirp-section-head' });
		actionsHead.createEl('h3', { text: '书桌边的手边事' });

		const actionList = actionsCard.createDiv({ cls: 'chirp-action-list' });
		this.createActionRow(actionList, {
			color: 'green',
			icon: 'write',
			title: '写一封啾啾',
			desc: '挑一篇笔记，寄给一位笔友',
			onClick: () => this.switchTab('send')
		});
		this.createActionRow(actionList, {
			color: 'gold',
			icon: 'book',
			title: '添一位笔友',
			desc: '交换邮箱与公钥，加入邮册',
			onClick: () => this.openAddFriendModal()
		});
		this.createActionRow(actionList, {
			color: 'blue',
			icon: 'refresh',
			title: this.isChecking ? '正在去邮筒边看一眼...' : '去邮筒边看一眼',
			desc: '立即检查邮箱里的新啾啾',
			onClick: () => {
				void this.handleCheckChirps();
			}
		});
		this.createActionRow(actionList, {
			color: 'red',
			icon: 'send',
			title: '查看待寄的信',
			desc: queue.length > 0
				? `有 ${queue.length} 封信在等邮差，网络不好也不怕`
				: '邮袋空空的，暂时没有等待寄出的信',
			onClick: () => this.switchTab('queue')
		});

		// 最近收到的信
		const receivedCard = grid.createDiv({ cls: 'chirp-paper-card' });
		const receivedHead = receivedCard.createDiv({ cls: 'chirp-section-head' });
		receivedHead.createEl('h3', { text: '最近收到的信' });
		receivedHead.createSpan({ cls: 'chirp-sub', text: `自动写入「${this.getInboxFolder()}」` });

		const receivedList = receivedCard.createDiv({ cls: 'chirp-mail-list' });
		const recentReceived = await this.loadRecentReceived(3);
		if (recentReceived.length === 0) {
			receivedList.createDiv({
				cls: 'chirp-empty-inline',
				text: '邮筒里还空着，等朋友寄来第一封信吧'
			});
		} else {
			recentReceived.forEach((item, index) => {
				const mail = receivedList.createDiv({ cls: 'chirp-mail-item' });
				this.createAvatar(mail, item.sender, index);
				const main = mail.createDiv({ cls: 'chirp-mail-main' });
				main.createDiv({ cls: 'chirp-mail-title', text: item.title });
				main.createDiv({ cls: 'chirp-mail-sub', text: `来自 ${item.sender}` });
				mail.createDiv({ cls: 'chirp-mail-time', text: item.time || '' });
			});
		}
		receivedCard.createEl('p', {
			cls: 'chirp-footnote',
			text: '完整记录见收件箱中的「接收记录.md」'
		});

		// 提示条
		const tip = page.createDiv({ cls: 'chirp-tip-card' });
		const tipIcon = tip.createSpan({ cls: 'chirp-tip-icon' });
		appendChirpIcon(tipIcon, 'mail');
		const tipText = tip.createEl('p');
		tipText.createEl('strong', { text: '慢信小贴士：' });
		tipText.appendText('内容会在你的电脑上加密，经过你自己的邮箱寄出。对方打开 Obsidian 时，信会自己躺在邮筒里。');
	}

	/**
	 * 写一封页
	 */
	private renderSend(parent: HTMLElement, friends: Friend[]): void {
		const page = this.createPage(parent);

		const head = page.createDiv({ cls: 'chirp-section-head' });
		head.createEl('h2', { text: '写一封啾啾' });
		head.createSpan({ cls: 'chirp-sub', text: '选一篇笔记，再选一位收信人' });

		const layout = page.createDiv({ cls: 'chirp-send-layout' });

		// 第 1 步：选笔记
		const noteCard = layout.createDiv({ cls: 'chirp-paper-card' });
		noteCard.createSpan({ cls: 'chirp-step-tag', text: '第 1 步' });
		const noteHead = noteCard.createDiv({ cls: 'chirp-section-head' });
		noteHead.createEl('h3', { text: '挑一篇笔记' });
		const folderHint = noteHead.createSpan({ cls: 'chirp-sub', text: '' });

		// 初始化默认文件夹：优先使用最近打开笔记所在的文件夹（排除收件箱）
		if (this.selectedFolderPath === null) {
			this.selectedFolderPath = this.getInitialNoteFolder();
		}

		// 文件夹切换 + 关键词筛选
		const controls = noteCard.createDiv({ cls: 'chirp-note-controls' });

		const folderRow = controls.createDiv({ cls: 'chirp-note-folder-row' });
		const folderIcon = folderRow.createSpan({ cls: 'chirp-note-folder-icon' });
		appendChirpIcon(folderIcon, 'folder');
		const folderSelect = folderRow.createEl('select', {
			cls: 'chirp-select chirp-note-folder-select',
			attr: { 'aria-label': '选择要挑选笔记的文件夹' }
		});
		folderSelect.createEl('option', { text: '全部笔记', attr: { value: '' } });
		const folders = this.getNoteFolders();
		folders.forEach(path => {
			folderSelect.createEl('option', { text: path, attr: { value: path } });
		});
		if (this.selectedFolderPath && !folders.includes(this.selectedFolderPath)) {
			// 原文件夹已被删除或改名，回落到全部笔记
			this.selectedFolderPath = '';
		}
		folderSelect.value = this.selectedFolderPath || '';
		const countEl = folderRow.createSpan({ cls: 'chirp-note-count' });

		const searchWrap = controls.createDiv({ cls: 'chirp-note-search-wrap' });
		const searchIcon = searchWrap.createSpan({ cls: 'chirp-note-search-icon' });
		appendChirpIcon(searchIcon, 'search');
		const searchInput = searchWrap.createEl('input', {
			cls: 'chirp-input chirp-note-search',
			attr: { type: 'text', placeholder: '按标题或路径筛选笔记...', 'aria-label': '筛选笔记' }
		});
		searchInput.value = this.noteQuery;

		const noteList = noteCard.createDiv({ cls: 'chirp-note-list' });
		const pager = noteCard.createDiv({ cls: 'chirp-note-pager' });

		// 底部汇总相关元素（稍后创建，供选笔记 / 选笔友局部刷新）
		let summaryEl: HTMLElement;
		let sendBtn: HTMLButtonElement;
		let updateFooter = () => {};

		// 第 2 步：选收信人
		const friendCard = layout.createDiv({ cls: 'chirp-paper-card' });
		friendCard.createSpan({ cls: 'chirp-step-tag chirp-step-tag-green', text: '第 2 步' });
		const friendHead = friendCard.createDiv({ cls: 'chirp-section-head' });
		friendHead.createEl('h3', { text: '选一位收信人' });
		friendHead.createSpan({ cls: 'chirp-sub', text: '用好友的公钥加密' });

		const friendList = friendCard.createDiv({ cls: 'chirp-friend-select-list' });
		if (friends.length === 0) {
			const empty = friendList.createDiv({ cls: 'chirp-empty-inline' });
			empty.createDiv({ text: '还没有笔友，先去邮册添一位吧' });
			const addBtn = createChirpButton(empty, {
				text: '添一位笔友',
				icon: 'plus',
				cls: 'chirp-btn-primary chirp-btn-sm'
			});
			addBtn.style.marginTop = '8px';
			addBtn.onclick = () => this.openAddFriendModal();
		} else {
			friends.forEach((friend, index) => {
				const isSelected = friend.id === this.selectedFriendId;
				const option = friendList.createEl('button', {
					cls: isSelected ? 'chirp-send-friend active' : 'chirp-send-friend',
					attr: { type: 'button', 'data-friend-id': friend.id }
				});
				this.createAvatar(option, friend.nickname, index, true);
				const text = option.createSpan({ cls: 'chirp-send-friend-text' });
				text.createSpan({ cls: 'chirp-friend-name', text: friend.nickname });
				text.createSpan({ cls: 'chirp-friend-mail', text: friend.email });
				option.onclick = () => {
					this.selectedFriendId = friend.id;
					// 局部更新选中态与底部汇总，避免整页重绘丢失输入焦点
					friendList.querySelectorAll<HTMLElement>('.chirp-send-friend').forEach(el => {
						el.classList.toggle('active', el.dataset.friendId === friend.id);
					});
					updateFooter();
				};
			});
		}

		friendCard.createEl('p', {
			cls: 'chirp-footnote',
			text: '邮件主题只带有 [ChirpChirp] 前缀与你的邮箱昵称，笔记标题和正文都封在密文里，只有好友能用私钥打开。'
		});

		// 底部汇总与寄出
		const footer = layout.createDiv({ cls: 'chirp-send-footer' });
		summaryEl = footer.createDiv({ cls: 'chirp-send-summary' });
		sendBtn = createChirpButton(footer, {
			text: this.isSending ? '正在寄出...' : '贴上邮票，寄出去',
			icon: 'send',
			cls: 'chirp-btn-primary'
		});
		sendBtn.onclick = () => {
			void this.handleSend();
		};

		updateFooter = () => {
			const selectedFile = this.getSelectedNoteFile();
			const selectedFriend = friends.find(f => f.id === this.selectedFriendId);
			summaryEl.empty();
			if (selectedFile && selectedFriend) {
				summaryEl.appendText('将 ');
				summaryEl.createEl('strong', { text: `《${selectedFile.basename}》` });
				summaryEl.appendText(' 寄给 ');
				summaryEl.createEl('strong', { text: selectedFriend.nickname });
			} else if (!selectedFile) {
				summaryEl.setText('请选择要寄出的笔记');
			} else {
				summaryEl.setText('请选择一位收信人');
			}
			sendBtn.disabled = this.isSending || !selectedFile || !selectedFriend;
		};

		// 只更新左侧笔记列表的选中态
		const applyNoteSelectionStyles = () => {
			noteList.querySelectorAll<HTMLElement>('.chirp-note-option').forEach(el => {
				el.classList.toggle('active', el.dataset.path === this.selectedNotePath);
			});
		};

		// 根据当前文件夹 + 关键词 + 页码刷新笔记列表、分页与底部汇总
		const updateNoteArea = () => {
			const visible = this.getPickerNotes(this.selectedFolderPath || '', this.noteQuery);

			// 保证已选笔记一定在可见结果里：不在则优先最近打开的那篇，否则取第一条
			const stillVisible = !!this.selectedNotePath && visible.some(f => f.path === this.selectedNotePath);
			if (!stillVisible) {
				const preferred = this.lastActiveMarkdownPath
					&& visible.some(f => f.path === this.lastActiveMarkdownPath)
					? this.lastActiveMarkdownPath
					: null;
				this.selectedNotePath = preferred || (visible.length > 0 ? visible[0].path : null);
			}

			const totalPages = Math.max(1, Math.ceil(visible.length / NOTE_PAGE_SIZE));
			if (this.notePage > totalPages) this.notePage = totalPages;
			if (this.notePage < 1) this.notePage = 1;
			const pageItems = visible.slice((this.notePage - 1) * NOTE_PAGE_SIZE, this.notePage * NOTE_PAGE_SIZE);

			// 渲染当前页笔记
			noteList.empty();
			if (visible.length === 0) {
				noteList.createDiv({
					cls: 'chirp-empty-inline',
					text: this.noteQuery.trim()
						? '没有找到匹配的笔记，换个关键词试试'
						: '当前文件夹里还没有 Markdown 笔记'
				});
			} else {
				pageItems.forEach(file => {
					const isSelected = file.path === this.selectedNotePath;
					const option = noteList.createEl('button', {
						cls: isSelected ? 'chirp-note-option active' : 'chirp-note-option',
						attr: { type: 'button', 'data-path': file.path }
					});
					const docIcon = option.createSpan({ cls: 'chirp-note-doc-icon' });
					appendChirpIcon(docIcon, 'file');

					const text = option.createSpan({ cls: 'chirp-note-text' });
					text.createSpan({ cls: 'chirp-note-title', text: file.basename });

					// 副信息：文件夹路径与更新时间分开排版，避免长路径把时间挤掉
					const meta = text.createSpan({ cls: 'chirp-note-meta' });
					const parentPath = file.parent && file.parent.path && file.parent.path !== '/'
						? file.parent.path
						: '根目录';
					meta.createSpan({ cls: 'chirp-note-path', text: parentPath });
					if (typeof file.stat?.mtime === 'number') {
						meta.createSpan({
							cls: 'chirp-note-time',
							text: `更新于 ${this.formatFullDateTime(file.stat.mtime)}`
						});
					}

					if (this.lastActiveMarkdownPath && this.lastActiveMarkdownPath === file.path) {
						option.createSpan({ cls: 'chirp-current-flag', text: '当前笔记' });
					}

					option.onclick = () => {
						this.selectedNotePath = file.path;
						applyNoteSelectionStyles();
						updateFooter();
					};
				});
			}

			// 文件夹与数量提示
			folderHint.setText(this.selectedFolderPath ? `当前文件夹：${this.selectedFolderPath}` : '来自全部文件夹');
			countEl.setText(`共 ${visible.length} 篇`);

			// 分页控件
			pager.empty();
			if (visible.length > 0) {
				pager.createSpan({
					cls: 'chirp-pager-info',
					text: `第 ${this.notePage} / ${totalPages} 页`
				});
				if (totalPages > 1) {
					const pagerActions = pager.createDiv({ cls: 'chirp-pager-actions' });
					const prevBtn = createChirpButton(pagerActions, {
						text: '上一页',
						cls: 'chirp-btn-sm chirp-btn-ghost'
					});
					prevBtn.disabled = this.notePage <= 1;
					prevBtn.onclick = () => {
						this.notePage -= 1;
						updateNoteArea();
					};
					const nextBtn = createChirpButton(pagerActions, {
						text: '下一页',
						cls: 'chirp-btn-sm chirp-btn-ghost'
					});
					nextBtn.disabled = this.notePage >= totalPages;
					nextBtn.onclick = () => {
						this.notePage += 1;
						updateNoteArea();
					};
				}
			}

			updateFooter();
		};

		// 切换文件夹：重置搜索与页码，由 updateNoteArea 校正选中项
		folderSelect.onchange = () => {
			this.selectedFolderPath = folderSelect.value;
			this.noteQuery = '';
			searchInput.value = '';
			this.notePage = 1;
			updateNoteArea();
		};

		// 关键词筛选：只刷新列表，不重绘整个视图，保持输入焦点
		searchInput.oninput = () => {
			this.noteQuery = searchInput.value;
			this.notePage = 1;
			updateNoteArea();
		};

		updateNoteArea();
	}

	/**
	 * 邮册页
	 */
	private renderFriends(parent: HTMLElement, friends: Friend[]): void {
		const page = this.createPage(parent);

		const head = page.createDiv({ cls: 'chirp-section-head' });
		const headText = head.createDiv({ cls: 'chirp-section-title-group' });
		headText.createEl('h2', { text: '邮册' });
		headText.createSpan({ cls: 'chirp-sub', text: '一起慢慢写信的人' });

		const addBtn = createChirpButton(head, {
			text: '添一位笔友',
			icon: 'plus',
			cls: 'chirp-btn-primary'
		});
		addBtn.onclick = () => this.openAddFriendModal();

		if (friends.length === 0) {
			const empty = page.createDiv({ cls: 'chirp-empty-state' });
			empty.appendChild(createEmptyDoodle('letter'));
			empty.createEl('p', { text: '邮册还空着，添一位笔友，交换地址和公钥吧' });
			const emptyAdd = createChirpButton(empty, {
				text: '添一位笔友',
				icon: 'plus',
				cls: 'chirp-btn-primary chirp-btn-sm'
			});
			emptyAdd.style.marginTop = '8px';
			emptyAdd.onclick = () => this.openAddFriendModal();
			return;
		}

		const grid = page.createDiv({ cls: 'chirp-friend-grid' });
		friends.forEach((friend, index) => {
			const card = grid.createDiv({ cls: 'chirp-friend-card' });
			const top = card.createDiv({ cls: 'chirp-friend-card-top' });
			this.createAvatar(top, friend.nickname, index, true);
			const info = top.createDiv({ cls: 'chirp-friend-info' });
			info.createDiv({ cls: 'chirp-friend-name', text: friend.nickname });
			info.createDiv({ cls: 'chirp-friend-mail', text: friend.email });

			const compactKey = (friend.publicKey || '').replace(/\s+/g, ' ').trim();
			const preview = compactKey.length > 58 ? `${compactKey.slice(0, 58)}…` : (compactKey || '未填写公钥');
			card.createDiv({ cls: 'chirp-key-preview', text: preview });

			const actions = card.createDiv({ cls: 'chirp-friend-card-actions' });
			const editBtn = createChirpButton(actions, {
				text: '编辑',
				icon: 'edit',
				cls: 'chirp-btn-sm chirp-btn-ghost'
			});
			editBtn.onclick = () => {
				new AddFriendModal(this.app, this.plugin, () => {
					void this.render();
				}, friend).open();
			};

			const deleteBtn = createChirpButton(actions, {
				text: '删除',
				icon: 'trash',
				cls: 'chirp-btn-sm chirp-btn-danger'
			});
			deleteBtn.onclick = () => {
				new ConfirmModal(
					this.app,
					`确定要删除好友 "${friend.nickname}" 吗？`,
					async () => {
						try {
							await this.plugin.storageModule.deleteFriend(friend.id);
							new Notice(`已删除好友 ${friend.nickname}`);
							await this.render();
						} catch (error: any) {
							new Notice(`删除失败: ${error?.message || '未知错误'}`);
						}
					}
				).open();
			};
		});
	}

	/**
	 * 邮戳页（发送历史）
	 */
	private renderHistory(parent: HTMLElement): void {
		const page = this.createPage(parent);

		const head = page.createDiv({ cls: 'chirp-section-head' });
		head.createEl('h2', { text: '邮戳' });
		head.createSpan({ cls: 'chirp-sub', text: '寄出的每一封信都留了印子' });

		const history = this.plugin.storageModule.getSendHistory();
		if (history.length === 0) {
			const empty = page.createDiv({ cls: 'chirp-empty-state' });
			empty.appendChild(createEmptyDoodle('letter'));
			empty.createEl('p', { text: '还没有寄出过信，写一封啾啾留下第一枚邮戳吧' });
			return;
		}

		const list = page.createDiv({ cls: 'chirp-stamp-list' });
		history.slice(0, 60).forEach(record => {
			const item = list.createDiv({ cls: 'chirp-stamp-item' });
			const parts = this.getDateParts(record.timestamp);

			const postmark = item.createDiv({ cls: 'chirp-postmark' });
			postmark.createSpan({ text: parts.date });
			postmark.createSpan({ text: parts.time });

			const main = item.createDiv({ cls: 'chirp-stamp-main' });
			main.createDiv({ cls: 'chirp-stamp-recipient', text: `寄给 ${record.recipientNickname}` });
			main.createDiv({ cls: 'chirp-stamp-note', text: `《${record.noteTitle}》` });
			main.createDiv({
				cls: 'chirp-stamp-time',
				text: `${record.recipientEmail} · ${parts.full}`
			});

			const statusInfo = this.getStatusInfo(record);
			item.createSpan({
				cls: `chirp-status-seal ${statusInfo.cls}`,
				text: statusInfo.label
			});
		});
	}

	/**
	 * 待寄页（发送队列）
	 */
	private renderQueue(parent: HTMLElement, queue: QueuedChirp[]): void {
		const page = this.createPage(parent);

		const head = page.createDiv({ cls: 'chirp-section-head' });
		const headText = head.createDiv({ cls: 'chirp-section-title-group' });
		headText.createEl('h2', { text: '待寄' });
		headText.createSpan({ cls: 'chirp-sub', text: '网络不好时先收进邮袋，等会儿再寄' });

		const processBtn = createChirpButton(head, {
			text: this.isProcessingQueue ? '正在寄出...' : '立即寄出全部',
			icon: 'send',
			cls: 'chirp-btn-primary'
		});
		processBtn.disabled = this.isProcessingQueue || queue.length === 0;
		processBtn.onclick = () => {
			void this.handleProcessQueue();
		};

		if (queue.length === 0) {
			const empty = page.createDiv({ cls: 'chirp-empty-state' });
			empty.appendChild(createEmptyDoodle('mailbox'));
			empty.createEl('p', { text: '邮袋空了，所有信都寄出去了' });
			empty.createEl('small', { text: '下次网络不好时，信会先待在这里' });
			return;
		}

		const list = page.createDiv({ cls: 'chirp-queue-list' });
		queue.forEach((item, index) => {
			const row = list.createDiv({ cls: 'chirp-queue-item' });
			this.createAvatar(row, item.recipientNickname, index, true);

			const main = row.createDiv({ cls: 'chirp-queue-main' });
			main.createDiv({ cls: 'chirp-queue-title', text: `《${item.noteTitle}》` });
			const meta = main.createDiv({ cls: 'chirp-queue-meta' });
			const parts = this.getDateParts(item.enqueuedAt);
			meta.appendText(`寄给 ${item.recipientNickname}（${item.recipientEmail}） · 入队于 ${parts.full} · 重试`);

			// 重试次数圆点（最多显示 3 个）
			const dots = meta.createSpan({ cls: 'chirp-retry-dots' });
			for (let i = 0; i < 3; i++) {
				dots.createEl('i', { cls: i < item.retryCount ? 'on' : '' });
			}

			const actions = row.createDiv({ cls: 'chirp-queue-actions' });
			const sendBtn = createChirpButton(actions, {
				text: '寄出',
				cls: 'chirp-btn-sm chirp-btn-soft'
			});
			sendBtn.onclick = () => {
				void this.handleSendFromQueue(item);
			};

			const deleteBtn = createChirpButton(actions, {
				text: '',
				icon: 'trash',
				cls: 'chirp-btn-sm chirp-btn-danger chirp-btn-icon',
				title: '从队列删除'
			});
			deleteBtn.onclick = () => {
				new ConfirmModal(this.app, '确定要从队列中删除这个啾啾吗？', async () => {
					try {
						await this.plugin.queueModule.dequeue(item.id);
						new Notice('已从队列中删除');
						await this.render();
					} catch (error: any) {
						new Notice(`删除失败: ${error?.message || '未知错误'}`);
					}
				}).open();
			};
		});
	}

	/**
	 * 我的页（公钥与配置）
	 */
	private renderProfile(parent: HTMLElement): void {
		const page = this.createPage(parent);

		const head = page.createDiv({ cls: 'chirp-section-head' });
		head.createEl('h2', { text: '我的邮戳' });
		head.createSpan({ cls: 'chirp-sub', text: '把公钥递给朋友，他们才能给你写信' });

		const grid = page.createDiv({ cls: 'chirp-profile-grid' });

		// 公钥
		const keyCard = grid.createDiv({ cls: 'chirp-paper-card' });
		const keyHead = keyCard.createDiv({ cls: 'chirp-section-head' });
		keyHead.createEl('h3', { text: '我的公钥' });
		keyHead.createSpan({ cls: 'chirp-sub', text: 'PGP Public Key' });

		const publicKey = this.plugin.data.crypto.publicKey;
		keyCard.createEl('div', {
			cls: 'chirp-key-box',
			text: publicKey || '还没有生成密钥对，请在设置中配置邮箱并测试连接，系统会自动生成。'
		});

		const copyBtn = createChirpButton(keyCard, {
			text: '复制公钥',
			icon: 'copy',
			cls: 'chirp-btn-primary'
		});
		copyBtn.disabled = !publicKey;
		copyBtn.onclick = () => {
			void this.handleCopyKey();
		};

		// 邮箱配置
		const configCard = grid.createDiv({ cls: 'chirp-paper-card' });
		const configHead = configCard.createDiv({ cls: 'chirp-section-head' });
		configHead.createEl('h3', { text: '邮箱配置' });

		const configList = configCard.createDiv({ cls: 'chirp-config-list' });
		const provider = this.plugin.data.auth.provider;
		const providerName = provider
			? (EMAIL_PROVIDERS[provider]?.name || provider)
			: '未配置';
		this.createConfigRow(configList, '邮箱服务商', providerName);
		this.createConfigRow(configList, '邮箱地址', this.plugin.data.auth.email || '未填写');
		this.createConfigRow(configList, '检查间隔', `每 ${this.plugin.settings.pollingInterval} 分钟`);
		this.createConfigRow(configList, '收件箱文件夹', this.getInboxFolder());

		const settingsBtn = createChirpButton(configCard, {
			text: '打开设置',
			icon: 'gear',
			cls: 'chirp-btn-soft'
		});
		settingsBtn.onclick = () => this.openPluginSettings();

		// 关于
		const aboutCard = grid.createDiv({ cls: 'chirp-paper-card chirp-about-card' });
		aboutCard.createEl('h3', { text: '啾啾邮局' });
		aboutCard.createEl('p', { text: '慢一点，把想法寄给远方。' });
		aboutCard.createDiv({
			cls: 'chirp-about-version',
			text: `v${this.plugin.manifest.version} · 基于 Obsidian · 端到端加密`
		});
	}

	/**
	 * 使用教程页
	 */
	private renderGuide(parent: HTMLElement): void {
		const page = this.createPage(parent);

		const head = page.createDiv({ cls: 'chirp-section-head' });
		head.createEl('h2', { text: '使用教程' });
		head.createSpan({ cls: 'chirp-sub', text: '慢慢来，几步就能寄出第一封信' });

		// 当前准备情况
		const { provider, email, password } = this.plugin.data.auth;
		const emailConfigured = !!(provider && email && password);
		const hasKeys = !!(this.plugin.data.crypto.publicKey && this.plugin.data.crypto.privateKey);
		const friends = this.plugin.storageModule.getFriends();

		const intro = page.createDiv({ cls: 'chirp-paper-card chirp-guide-intro' });
		intro.createEl('h3', { text: '认识啾啾邮局', cls: 'chirp-guide-intro-title' });
		intro.createEl('p', {
			text: '啾啾邮局是一款为 Obsidian 设计的轻量级慢通信插件。它把一篇笔记折成信，在本地用好友的公钥加密，再通过你自己的邮箱寄出去；对方打开 Obsidian 时，信会安静地出现在他的笔记仓库里。'
		});
		intro.createEl('p', {
			text: '它不追求即时回复，也不依赖额外的社交平台或常驻账号——只需要一个常用的邮箱，和一位愿意慢慢通信的朋友。'
		});

		const statusRow = intro.createDiv({ cls: 'chirp-guide-status' });
		const providerName = provider ? (EMAIL_PROVIDERS[provider]?.name || provider) : '未配置';
		this.createGuideStatusPill(statusRow, '邮箱配置', emailConfigured ? providerName : '未配置', emailConfigured);
		this.createGuideStatusPill(statusRow, '加密密钥', hasKeys ? '已生成' : '未生成', hasKeys);
		this.createGuideStatusPill(statusRow, '邮册笔友', friends.length > 0 ? `${friends.length} 位` : '还没有', friends.length > 0);

		const openSettingsBtn = createChirpButton(intro, {
			text: '打开设置',
			icon: 'gear',
			cls: 'chirp-btn-soft chirp-btn-sm'
		});
		openSettingsBtn.style.marginTop = '10px';
		openSettingsBtn.onclick = () => this.openPluginSettings();

		// 快速开始步骤
		const stepsHead = page.createDiv({ cls: 'chirp-section-head' });
		stepsHead.createEl('h3', { text: '快速开始' });

		const steps = page.createDiv({ cls: 'chirp-guide-steps' });
		const stepDefs: Array<{
			title: string;
			lines: string[];
			buttonText: string;
			buttonIcon: ChirpIconName;
			buttonCls: string;
			onClick: () => void;
		}> = [
			{
				title: '配置邮箱与密钥',
				lines: [
					'在设置里选择邮箱服务商（163 / 126 / QQ），填写邮箱地址与授权码。',
					'点击“测试连接”，连接成功后会自动生成你的 PGP 密钥对。'
				],
				buttonText: '打开设置',
				buttonIcon: 'gear',
				buttonCls: 'chirp-btn-soft',
				onClick: () => this.openPluginSettings()
			},
			{
				title: '添一位笔友',
				lines: [
					'向朋友要他的邮箱地址和公钥，在「邮册」里添入；添加时会自动校验公钥格式。',
					'把「我的」页签里的公钥发给朋友，对方才能给你写信。'
				],
				buttonText: '去邮册',
				buttonIcon: 'book',
				buttonCls: 'chirp-btn-soft',
				onClick: () => this.switchTab('friends')
			},
			{
				title: '写一封啾啾',
				lines: [
					'在「写一封」里按文件夹挑选笔记，按标题或路径筛选，再选择一位笔友。',
					'点击“贴上邮票，寄出去”，笔记会加密后通过你的邮箱发出。'
				],
				buttonText: '写一封',
				buttonIcon: 'write',
				buttonCls: 'chirp-btn-primary',
				onClick: () => this.switchTab('send')
			},
			{
				title: '等信来',
				lines: [
					'插件会按设置的间隔自动检查邮箱（默认 5 分钟），也可以手动点“立即检查新啾啾”。',
					'收到的信会解密保存到收件箱文件夹下的「来自xx的信」，并在「接收记录.md」留下记录。'
				],
				buttonText: this.isChecking ? '正在检查...' : '立即检查',
				buttonIcon: 'refresh',
				buttonCls: 'chirp-btn-soft',
				onClick: () => {
					void this.handleCheckChirps();
				}
			}
		];

		stepDefs.forEach((step, index) => {
			const card = steps.createDiv({ cls: 'chirp-guide-step' });
			card.createDiv({ cls: 'chirp-guide-step-num', text: String(index + 1) });
			card.createEl('h3', { text: step.title });
			step.lines.forEach(line => card.createEl('p', { text: line }));

			const actions = card.createDiv({ cls: 'chirp-guide-step-actions' });
			const btn = createChirpButton(actions, {
				text: step.buttonText,
				icon: step.buttonIcon,
				cls: step.buttonCls
			});
			btn.onclick = step.onClick;
		});

		// 使用场景
		const scenarioCard = page.createDiv({ cls: 'chirp-paper-card chirp-guide-section' });
		const scenarioHead = scenarioCard.createDiv({ cls: 'chirp-section-head' });
		scenarioHead.createEl('h3', { text: '使用场景' });
		scenarioHead.createSpan({ cls: 'chirp-sub', text: '适合慢慢分享，而不是刷屏' });

		const scenarioGrid = scenarioCard.createDiv({ cls: 'chirp-scenario-grid' });
		const scenarios: Array<{
			color: 'green' | 'red' | 'gold' | 'blue';
			icon: ChirpIconName;
			title: string;
			desc: string;
		}> = [
			{
				color: 'green',
				icon: 'write',
				title: '给远方的笔友寄一封长信',
				desc: '把读书笔记、随笔或日记整理成一篇笔记寄给朋友，保留书信的仪式感，也免去即时回复的压力。'
			},
			{
				color: 'blue',
				icon: 'book',
				title: '和书友、伙伴交换资料',
				desc: '适合小范围熟人之间互传 Markdown 笔记，不必把内容上传到公开平台，也不用把朋友加进同一个云盘。'
			},
			{
				color: 'gold',
				icon: 'key',
				title: '只和交换过公钥的人通信',
				desc: '需要互相交换邮箱和公钥才能寄信，天然隔绝陌生人的打扰，适合两三人的小圈子。'
			},
			{
				color: 'red',
				icon: 'refresh',
				title: '内网或网络不稳时也能用',
				desc: '有网时寄出、收信；网络不好时信件先进入「待寄」，下次联网后自动重试，不追求实时在线。'
			}
		];
		scenarios.forEach(scenario => {
			const item = scenarioGrid.createDiv({ cls: 'chirp-scenario-item' });
			const iconEl = item.createDiv({ cls: `chirp-stat-icon chirp-tone-${scenario.color}` });
			appendChirpIcon(iconEl, scenario.icon);
			const text = item.createDiv({ cls: 'chirp-scenario-text' });
			text.createDiv({ cls: 'chirp-scenario-title', text: scenario.title });
			text.createDiv({ cls: 'chirp-scenario-desc', text: scenario.desc });
		});

		// 安全性说明
		const securityCard = page.createDiv({ cls: 'chirp-paper-card chirp-guide-section' });
		const securityHead = securityCard.createDiv({ cls: 'chirp-section-head' });
		securityHead.createEl('h3', { text: '安全性说明' });
		securityHead.createSpan({ cls: 'chirp-sub', text: '内容只属于你和收信人' });

		const securityList = securityCard.createDiv({ cls: 'chirp-security-list' });
		const securityItems: Array<[string, string]> = [
			[
				'端到端加密',
				'笔记在本地使用好友的公钥（OpenPGP，RSA 2048）加密后才发送，邮件正文只有密文，只有好友的私钥能解开。'
			],
			[
				'数据自持',
				'插件没有官方服务器，信件通过你自己的邮箱（163 / 126 / QQ）传输，内容不经过插件作者或第三方服务。'
			],
			[
				'本地保存',
				'邮箱授权码与 PGP 密钥只保存在本地插件的 data.json 中，不会随信发送，也不会上传到其他服务器。'
			],
			[
				'收发过滤',
				'只处理主题带 [ChirpChirp] 前缀的邮件；有笔友时只接收邮册中好友的来信，其余邮件会被跳过。'
			],
			[
				'需要了解的限制',
				'邮件头（收发地址、时间、主题前缀）仍会经过邮箱服务商，这是邮件协议本身的特性；笔记标题与正文都在密文里，邮箱服务商看不到内容。'
			]
		];
		securityItems.forEach(([title, desc]) => {
			const item = securityList.createDiv({ cls: 'chirp-security-item' });
			const checkEl = item.createSpan({ cls: 'chirp-security-check' });
			appendChirpIcon(checkEl, 'check');
			const text = item.createDiv({ cls: 'chirp-security-text' });
			text.createEl('strong', { text: title });
			text.createEl('p', { text: desc });
		});

		const warning = securityCard.createDiv({ cls: 'chirp-security-warning' });
		warning.createEl('strong', { text: '安全提醒：' });
		warning.appendText(
			'请妥善保管本地插件数据（data.json 中包含授权码与私钥），不要分享给他人；公钥请通过可信渠道当面交换并核对；建议为啾啾邮局使用专门的邮箱小号，并开启邮箱的二次验证。'
		);

		// 名词小抄
		const glossary = page.createDiv({ cls: 'chirp-paper-card chirp-glossary-card' });
		const glossaryHead = glossary.createDiv({ cls: 'chirp-section-head' });
		glossaryHead.createEl('h3', { text: '名词小抄' });
		glossaryHead.createSpan({ cls: 'chirp-sub', text: '邮局里的手写标签' });

		const glossaryGrid = glossary.createDiv({ cls: 'chirp-glossary-grid' });
		const glossaryItems: Array<[string, string]> = [
			['邮册', '好友地址簿：保存笔友的昵称、邮箱与公钥'],
			['邮戳', '发送历史：记录每封信的收件人、标题与结果'],
			['待寄', '发送队列：网络失败的信会先收在这里，恢复后自动重试'],
			['接收记录.md', '放在收件箱文件夹里，按时间记录收到的新啾啾']
		];
		glossaryItems.forEach(([term, desc]) => {
			const item = glossaryGrid.createDiv({ cls: 'chirp-glossary-item' });
			item.createEl('strong', { text: term });
			item.createSpan({ text: desc });
		});

		// 常见问题
		const faqCard = page.createDiv({ cls: 'chirp-paper-card chirp-faq-card' });
		const faqHead = faqCard.createDiv({ cls: 'chirp-section-head' });
		faqHead.createEl('h3', { text: '常见问题' });

		const faqList = faqCard.createDiv({ cls: 'chirp-faq-list' });
		const faqs: Array<[string, string]> = [
			[
				'收不到信怎么办？',
				'先确认邮箱已开启 POP3/IMAP 服务且授权码正确，再确认已把对方加入邮册。163 / 126 使用 POP3 收信，QQ 使用 IMAP；可以在设置里点“测试连接”检查。'
			],
			[
				'网络不好时信会丢吗？',
				'不会。发送失败的信会进入「待寄」队列，下次检查邮箱成功时会自动重试，也可以在「待寄」里手动寄出。'
			],
			[
				'笔记内容安全吗？',
				'笔记在本地用好友的公钥加密后才发送，邮箱里只有密文。授权码与私钥只保存在你本地的插件数据中，不会上传到其他服务器。'
			],
			[
				'收到的信放在哪里？',
				'默认保存在收件箱文件夹「啾啾邮局」下的「来自xx的信」里，按发件人分文件夹；首页和「接收记录.md」都能看到最近收到的记录。'
			]
		];
		faqs.forEach(([question, answer]) => {
			const item = faqList.createEl('details', { cls: 'chirp-faq-item' });
			item.createEl('summary', { text: question });
			item.createEl('p', { text: answer });
		});
	}

	/**
	 * 教程页的准备状态标签
	 */
	private createGuideStatusPill(parent: HTMLElement, label: string, value: string, done: boolean): void {
		const pill = parent.createSpan({
			cls: done ? 'chirp-guide-pill done' : 'chirp-guide-pill pending'
		});
		pill.createSpan({ cls: 'chirp-guide-pill-dot' });
		pill.appendText(`${label}：${value}`);
	}

	/**
	 * 打开插件设置页
	 */
	private openPluginSettings(): void {
		// @ts-ignore Obsidian 内部 API
		this.app.setting.open();
		// @ts-ignore Obsidian 内部 API
		this.app.setting.openTabById(this.plugin.manifest.id);
	}

	// ==================== 交互处理 ====================

	/**
	 * 立即检查新啾啾
	 */
	private async handleCheckChirps(): Promise<void> {
		if (this.isChecking) {
			return;
		}

		const { provider, email, password } = this.plugin.data.auth;
		if (!provider || !email || !password) {
			new Notice('还没有完成邮箱配置，请先在插件设置中填写邮箱与授权码');
			return;
		}

		this.isChecking = true;
		await this.render();
		try {
			await this.plugin.pollingModule.pollNow();
			this.lastCheckedAt = Date.now();
		} catch (error: any) {
			console.error('检查新啾啾失败:', error);
			new Notice('检查失败: ' + (error?.message || '未知错误'));
		} finally {
			this.isChecking = false;
			await this.render();
		}
	}

	/**
	 * 寄出一封啾啾
	 */
	private async handleSend(): Promise<void> {
		if (this.isSending) {
			return;
		}

		const file = this.getSelectedNoteFile();
		if (!file) {
			new Notice('请选择要寄出的笔记');
			return;
		}

		const friend = this.plugin.storageModule
			.getFriends()
			.find(f => f.id === this.selectedFriendId);
		if (!friend) {
			new Notice('请选择一位收信人');
			return;
		}

		this.isSending = true;
		await this.render();
		try {
			// 成功 / 失败提示由 ChirpService 统一处理
			await this.plugin.chirpService.sendChirp(file, friend);
		} catch (error) {
			console.error('发送失败:', error);
		} finally {
			this.isSending = false;
			await this.render();
		}
	}

	/**
	 * 从队列寄出单封
	 */
	private async handleSendFromQueue(item: QueuedChirp): Promise<void> {
		try {
			await this.plugin.chirpService.sendFromQueue(item);
			await this.plugin.queueModule.dequeue(item.id);
			new Notice(`《${item.noteTitle}》已寄出`);
		} catch (error: any) {
			console.error('队列啾啾发送失败:', error);
			new Notice('寄出失败: ' + (error?.message || '未知错误'));
		}
		await this.render();
	}

	/**
	 * 处理整个发送队列
	 */
	private async handleProcessQueue(): Promise<void> {
		if (this.isProcessingQueue) {
			return;
		}
		this.isProcessingQueue = true;
		await this.render();
		try {
			const result = await this.plugin.chirpService.processQueue();
			if (result.failed > 0) {
				new Notice(`队列处理完成：成功 ${result.success} 条，失败 ${result.failed} 条`);
			} else {
				new Notice(`队列处理完成：成功 ${result.success} 条`);
			}
		} catch (error: any) {
			console.error('处理发送队列失败:', error);
			new Notice('处理失败: ' + (error?.message || '未知错误'));
		} finally {
			this.isProcessingQueue = false;
			await this.render();
		}
	}

	/**
	 * 复制公钥
	 */
	private async handleCopyKey(): Promise<void> {
		const publicKey = this.plugin.data.crypto.publicKey;
		if (!publicKey) {
			new Notice('还没有生成密钥对');
			return;
		}
		try {
			await navigator.clipboard.writeText(publicKey);
			new Notice('公钥已复制到剪贴板');
		} catch (error) {
			console.error('复制失败:', error);
			new Notice('复制失败，请手动复制');
		}
	}

	/**
	 * 打开添加好友弹窗，成功后刷新当前视图
	 */
	private openAddFriendModal(): void {
		new AddFriendModal(this.app, this.plugin, () => {
			void this.render();
		}).open();
	}

	// ==================== DOM 小部件 ====================

	private createPage(parent: HTMLElement): HTMLElement {
		return parent.createDiv({ cls: 'chirp-page active' });
	}

	private createStatCard(
		parent: HTMLElement,
		color: 'green' | 'red' | 'gold' | 'blue',
		icon: ChirpIconName,
		value: number,
		label: string
	): void {
		const card = parent.createDiv({ cls: 'chirp-stat-card' });
		const iconEl = card.createDiv({ cls: `chirp-stat-icon chirp-tone-${color}` });
		appendChirpIcon(iconEl, icon);
		const meta = card.createDiv({ cls: 'chirp-stat-meta' });
		meta.createDiv({ cls: 'chirp-stat-num', text: String(value) });
		meta.createDiv({ cls: 'chirp-stat-label', text: label });
	}

	private createActionRow(
		parent: HTMLElement,
		options: {
			color: 'green' | 'red' | 'gold' | 'blue';
			icon: ChirpIconName;
			title: string;
			desc: string;
			onClick: () => void;
		}
	): void {
		const row = parent.createEl('button', {
			cls: 'chirp-action-row',
			attr: { type: 'button' }
		});
		const iconEl = row.createSpan({ cls: `chirp-stat-icon chirp-tone-${options.color}` });
		appendChirpIcon(iconEl, options.icon);

		const text = row.createSpan({ cls: 'chirp-action-text' });
		text.createSpan({ cls: 'chirp-action-title', text: options.title });
		text.createSpan({ cls: 'chirp-action-desc', text: options.desc });

		const arrow = row.createSpan({ cls: 'chirp-action-arrow' });
		appendChirpIcon(arrow, 'arrow');
		row.onclick = options.onClick;
	}

	private createAvatar(
		parent: HTMLElement,
		name: string,
		colorIndex: number,
		large: boolean = false
	): HTMLElement {
		const trimmed = (name || '').trim();
		const initial = trimmed ? Array.from(trimmed)[0] : '友';
		const color = (colorIndex % 4) + 1;
		const cls = `chirp-avatar chirp-avatar-c${color}${large ? ' chirp-avatar-lg' : ''}`;
		return parent.createSpan({ cls, text: initial });
	}

	private createConfigRow(parent: HTMLElement, label: string, value: string): void {
		const row = parent.createDiv({ cls: 'chirp-config-row' });
		row.createSpan({ cls: 'chirp-config-label', text: label });
		row.createSpan({ cls: 'chirp-config-value', text: value });
	}

	// ==================== 数据辅助 ====================

	private getSortedMarkdownFiles(): TFile[] {
		return this.app.vault
			.getMarkdownFiles()
			.slice()
			.sort((a, b) => (b.stat?.mtime ?? 0) - (a.stat?.mtime ?? 0));
	}

	/**
	 * 判断路径是否位于收件箱目录内（收到的啾啾与接收记录不应作为寄出笔记候选）
	 */
	private isInInboxFolder(path: string): boolean {
		const inbox = this.getInboxFolder();
		return path === inbox || path.startsWith(`${inbox}/`);
	}

	/**
	 * 获取可选的文件夹列表（排除收件箱目录）
	 */
	private getNoteFolders(): string[] {
		const folders: string[] = [];
		this.app.vault.getAllLoadedFiles().forEach(file => {
			if (file instanceof TFolder && file.path && file.path !== '/' && !this.isInInboxFolder(file.path)) {
				folders.push(file.path);
			}
		});
		return folders.sort((a, b) => a.localeCompare(b, 'zh-CN'));
	}

	/**
	 * 初始文件夹：优先取最近打开笔记所在的文件夹，否则回到全部笔记
	 */
	private getInitialNoteFolder(): string {
		const activePath = this.lastActiveMarkdownPath;
		if (activePath && !this.isInInboxFolder(activePath)) {
			const slash = activePath.lastIndexOf('/');
			if (slash > 0) {
				const folderPath = activePath.slice(0, slash);
				const folder = this.app.vault.getAbstractFileByPath(folderPath);
				if (folder instanceof TFolder && !this.isInInboxFolder(folderPath)) {
					return folderPath;
				}
			}
		}
		return '';
	}

	/**
	 * 按文件夹（含子文件夹）与关键词筛选候选笔记
	 * @param folderPath '' 表示全部笔记，否则只看该文件夹及其子文件夹
	 * @param query 按标题或路径匹配的关键词
	 */
	private getPickerNotes(folderPath: string, query: string): TFile[] {
		const keyword = query.trim().toLowerCase();
		return this.getSortedMarkdownFiles().filter(file => {
			if (this.isInInboxFolder(file.path)) {
				return false;
			}
			if (folderPath && !file.path.startsWith(`${folderPath}/`)) {
				return false;
			}
			if (keyword) {
				const haystack = `${file.basename} ${file.path}`.toLowerCase();
				if (!haystack.includes(keyword)) {
					return false;
				}
			}
			return true;
		});
	}

	private getSelectedNoteFile(): TFile | null {
		if (!this.selectedNotePath) {
			return null;
		}
		const file = this.app.vault.getAbstractFileByPath(this.selectedNotePath);
		return file instanceof TFile ? file : null;
	}

	private getInboxFolder(): string {
		return (this.plugin.data.settings.inboxFolder || '').trim() || '啾啾邮局';
	}

	/**
	 * 从接收记录.md 读取最近接收记录（只读解析）
	 */
	private async loadRecentReceived(limit: number): Promise<ReceivedLogItem[]> {
		try {
			const logPath = `${this.getInboxFolder()}/接收记录.md`;
			const file = this.app.vault.getAbstractFileByPath(logPath);
			if (!(file instanceof TFile)) {
				return [];
			}
			const content = await this.app.vault.read(file);
			const records: ReceivedLogItem[] = [];
			let currentTime = '';

			for (const rawLine of content.split('\n')) {
				const line = rawLine.trim();

				const timeMatch = line.match(/^##\s+(.+)$/);
				if (timeMatch) {
					currentTime = timeMatch[1];
					continue;
				}

				const itemMatch = line.match(/^-\s+\*\*(.+?)\*\*\s*→\s*《(.+)》/);
				if (itemMatch) {
					records.push({
						sender: itemMatch[1],
						title: itemMatch[2],
						time: currentTime
					});
					if (records.length >= limit) {
						break;
					}
				}
			}
			return records;
		} catch (error) {
			console.error('读取接收记录失败:', error);
			return [];
		}
	}

	private getStatusInfo(record: SendRecord): { cls: string; label: string } {
		switch (record.status) {
			case 'success':
				return { cls: 'success', label: '已寄出' };
			case 'failed':
				return { cls: 'failed', label: '未寄出' };
			case 'queued':
				return { cls: 'queued', label: '待寄中' };
			default:
				return { cls: 'queued', label: record.status };
		}
	}

	private getDateParts(timestamp: number): { date: string; time: string; full: string } {
		const d = new Date(timestamp);
		const pad = (n: number) => String(n).padStart(2, '0');
		return {
			date: `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
			time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
			full: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
		};
	}

	private formatFullDateTime(timestamp: number): string {
		return this.getDateParts(timestamp).full;
	}

	private formatTodayLabel(): string {
		const d = new Date();
		const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
		return `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${weekdays[d.getDay()]} · 宜寄信`;
	}
}
